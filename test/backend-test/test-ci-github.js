const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const express = require("express");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const { getJobLog, getLiveRun, saveGithubToken } = require("../../server/ci/github");
const { getRunnerSetup } = require("../../server/ci/runners");

const testDb = new TestDB("./data/test-ci-github");
const TOKEN = "github_pat_test_1";

describe("reading from GitHub", () => {
    const listening = [];
    const storageHeaders = [];
    let serverId;
    let calls;
    let answer;
    let attempt = 0;
    let id;

    /**
     * @param {(app: object) => void} setup Adds the routes
     * @returns {Promise<string>} Address of a local server
     */
    async function listen(setup) {
        const app = express();
        setup(app);
        const http = await new Promise((resolve) => {
            const started = app.listen(0, "127.0.0.1", () => resolve(started));
        });
        listening.push(http);
        return `http://127.0.0.1:${http.address().port}`;
    }

    before(async () => {
        await testDb.create();
        await R.knex("better_auth_user").insert({
            id: "alice",
            name: "alice",
            email: "alice@example.com",
            emailVerified: false,
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        serverId = (await servers.createServer("alice", { name: "laptop", runner: true })).server.id;
        const storage = await listen((app) =>
            app.get("/log", (req, res) => {
                storageHeaders.push(req.headers);
                res.type("text/plain").send("2026-12-23T05:00:00.1000000Z hello\n2026-12-23T05:00:01.0000000Z ##[error]broken\n");
            })
        );
        process.env.STATUSBOARD_GITHUB_API = await listen((app) =>
            app.use((req, res) => {
                calls.push(req.path);
                if (req.get("authorization") !== `Bearer ${TOKEN}`) {
                    res.status(401).json({});
                } else {
                    answer(req, res, storage);
                }
            })
        );
    });

    beforeEach(async () => {
        calls = [];
        await R.knex("ci_run").del();
        await R.knex("server").where({ id: serverId }).update({ github_token: null });
        // Another attempt for each test, so none sees the answer kept from the one before
        attempt++;
        [id] = await R.knex("ci_run").insert({
            server_id: serverId,
            job_id: 5,
            run_id: 77,
            run_attempt: attempt,
            repo: "digibranders/app",
            job_name: "build",
            status: "completed",
        });
        const step = { number: 1, name: "Set up job", status: "completed", conclusion: "failure", started_at: "2026-12-23T05:00:00Z", completed_at: "2026-12-23T05:00:02Z" };
        const jobs = [
            { id: 5, name: "build", status: "completed", conclusion: "failure", steps: [step], html_url: "https://github.com/x" },
            { id: 6, name: "deploy", status: "completed", conclusion: "skipped", html_url: "javascript:alert(1)" },
        ];
        answer = (req, res, storage) => {
            if (req.path.endsWith("/jobs")) {
                res.json({ jobs });
            } else if (req.path.endsWith("/logs")) {
                res.redirect(`${storage}/log`);
            } else {
                res.json({});
            }
        };
    });

    after(async () => {
        delete process.env.STATUSBOARD_GITHUB_API;
        listening.forEach((http) => http.close());
        await testDb.destroy();
    });

    test("without a token nothing is asked", async () => {
        assert.deepStrictEqual(await getLiveRun("alice", id), { connected: false, jobs: [], steps: [] });
        await assert.rejects(() => getJobLog("alice", id), /Add a GitHub token/);
        assert.deepStrictEqual(calls, []);
    });

    test("a token is checked, stored encrypted and never sent back", async () => {
        await R.knex("ci_run").insert({ server_id: serverId, job_id: 9, repo: "digibranders/hidden", job_name: "x", status: "completed" });
        const plain = answer;
        answer = (req, res) => (req.path.includes("hidden") ? res.status(404).json({}) : plain(req, res));
        assert.deepStrictEqual(await saveGithubToken("alice", serverId, ` ${TOKEN} `), { hasToken: true, unreadable: ["digibranders/hidden"] });
        const { github_token: stored } = await R.knex("server").where({ id: serverId }).first();
        assert.ok(stored && !stored.includes(TOKEN));
        const setup = await getRunnerSetup("alice", serverId);
        assert.strictEqual(setup.hasToken, true);
        assert.ok(!JSON.stringify(setup).includes(TOKEN));
        assert.deepStrictEqual(await saveGithubToken("alice", serverId, ""), { hasToken: false, unreadable: [] });
        assert.strictEqual((await R.knex("server").where({ id: serverId }).first()).github_token, null);
    });

    test("a refused or malformed token is not saved", async () => {
        await assert.rejects(() => saveGithubToken("alice", serverId, "github_pat_wrong"), /refused the token/);
        await assert.rejects(() => saveGithubToken("alice", serverId, "two words"), /does not look like/);
        await assert.rejects(() => saveGithubToken("bob", serverId, TOKEN), /not found/);
        answer = (req, res) => res.status(500).json({});
        await assert.rejects(() => saveGithubToken("alice", serverId, TOKEN), /did not answer/);
        assert.strictEqual((await R.knex("server").where({ id: serverId }).first()).github_token, null);
    });

    test("a failed answer is not kept for the next question", async () => {
        await saveGithubToken("alice", serverId, TOKEN);
        const plain = answer;
        answer = (req, res) => res.status(502).json({});
        await assert.rejects(() => getLiveRun("alice", id), /did not answer/);
        answer = plain;
        assert.strictEqual((await getLiveRun("alice", id)).connected, true);
    });

    test("live jobs include the ones that ran elsewhere, and viewers share one request", async () => {
        await saveGithubToken("alice", serverId, TOKEN);
        calls = [];
        const [live] = await Promise.all([getLiveRun("alice", id), getLiveRun("alice", id)]);
        assert.deepStrictEqual(calls, [`/repos/digibranders/app/actions/runs/77/attempts/${attempt}/jobs`]);
        assert.deepStrictEqual(live.jobs.map((job) => [job.id, job.jobName, job.conclusion, job.htmlUrl]), [
            [id, "build", "failure", "https://github.com/x"],
            [null, "deploy", "skipped", null],
        ]);
        assert.deepStrictEqual([live.steps[0].name, live.steps[0].completedAt - live.steps[0].startedAt], ["Set up job", 2]);
    });

    test("a log comes back by step, and the token stays with GitHub when it redirects", async () => {
        await saveGithubToken("alice", serverId, TOKEN);
        assert.deepStrictEqual(await getJobLog("alice", id), {
            steps: [{ number: 1, total: 2, lines: [{ n: 1, text: "hello" }, { n: 2, text: "broken", kind: "error" }] }],
        });
        assert.strictEqual(storageHeaders.length, 1);
        assert.strictEqual(storageHeaders[0].authorization, undefined);
    });

    test("GitHub's refusals become words, without the token in them", async () => {
        await saveGithubToken("alice", serverId, TOKEN);
        const cases = [
            [404, {}, /cannot see this run/],
            [403, {}, /no access/],
            [403, { "x-ratelimit-remaining": "0" }, /request limit/],
            [502, {}, /did not answer/],
        ];
        for (const [status, headers, message] of cases) {
            answer = (req, res) => res.set(headers).status(status).json({});
            await R.knex("ci_run").where({ id }).update({ run_attempt: 100 + cases.findIndex((c) => c[2] === message) });
            await assert.rejects(
                () => getLiveRun("alice", id),
                (error) => message.test(error.message) && !JSON.stringify(error, Object.getOwnPropertyNames(error)).includes(TOKEN)
            );
        }
    });

    test("a running job has no log yet, and an odd repository name never reaches an address", async () => {
        await saveGithubToken("alice", serverId, TOKEN);
        answer = (req, res) => res.json({ jobs: [{ id: 5, status: "in_progress", steps: [] }] });
        await assert.rejects(() => getJobLog("alice", id), /only after the job ends/);
        calls = [];
        for (const repo of ["digibranders/..", "a/b/c", "a?b/c", "nope"]) {
            await R.knex("ci_run").where({ id }).update({ repo });
            assert.strictEqual((await getLiveRun("alice", id)).connected, false, repo);
        }
        assert.deepStrictEqual(calls, []);
    });
});
