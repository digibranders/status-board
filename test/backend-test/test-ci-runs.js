const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const { applyWorkflowJob } = require("../../server/ci/runs");
const ciEvents = require("../ci-events");

const testDb = new TestDB("./data/test-ci-runs");
const sec = (iso) => Date.parse(iso) / 1000;
// Each test has its own job, because the server remembers jobs that another runner took
let jobId = 4821;
const jobEvent = (action, job, repo) => ciEvents.jobEvent(action, { id: jobId, ...job }, repo);
const run = () => R.knex("ci_run").where({ job_id: jobId }).first();

describe("workflow_job event rules", () => {
    let server;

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
        const id = (await servers.createServer("alice", { name: "laptop", runner: true })).server.id;
        await R.knex("server").where({ id }).update({ runner_name: "digi-01", runner_labels: "self-hosted,linux,x64" });
        server = await R.knex("server").where({ id }).first();
    });

    beforeEach(async () => {
        jobId++;
        await R.knex("ci_run").del();
    });

    after(async () => {
        await testDb.destroy();
    });

    test("a queued job for these labels is stored without a start time", async () => {
        assert.strictEqual(await applyWorkflowJob(server, jobEvent("queued")), "stored");
        const row = await run();
        assert.strictEqual(row.status, "queued");
        assert.strictEqual(row.queued_at, sec("2026-12-22T08:29:00Z"));
        assert.strictEqual(row.started_at, null);
        assert.strictEqual(row.repo, "digibranders/brandbasket-platform");
    });

    test("a job for a hosted runner or with no labels leaves no row", async () => {
        assert.strictEqual(await applyWorkflowJob(server, jobEvent("queued", { labels: ["ubuntu-latest"] })), "ignored");
        assert.strictEqual(await applyWorkflowJob(server, jobEvent("queued", { labels: [] })), "ignored");
        assert.strictEqual(
            await applyWorkflowJob(server, jobEvent("completed", { runner_name: "GitHub Actions 12", conclusion: "success" })),
            "ignored"
        );
        assert.strictEqual(await run(), undefined);
    });

    test("in_progress on this runner starts the run, on another runner removes it", async () => {
        await applyWorkflowJob(server, jobEvent("queued"));
        await applyWorkflowJob(server, jobEvent("in_progress", { runner_name: "digi-01", started_at: "2026-12-22T08:32:04Z" }));
        assert.strictEqual((await run()).started_at, sec("2026-12-22T08:32:04Z"));
        assert.strictEqual(await applyWorkflowJob(server, jobEvent("in_progress", { runner_name: "other" })), "deleted");
        assert.strictEqual(await run(), undefined);
    });

    test("completed stores the result and steps, and works without earlier events", async () => {
        await applyWorkflowJob(
            server,
            jobEvent("completed", {
                runner_name: "digi-01",
                conclusion: "success",
                started_at: "2026-12-22T08:32:04Z",
                completed_at: "2026-12-22T08:41:06Z",
                steps: [
                    {
                        name: "Test",
                        number: 6,
                        conclusion: "success",
                        started_at: "2026-12-22T08:35:00Z",
                        completed_at: "2026-12-22T08:40:18Z",
                    },
                ],
            })
        );
        const row = await run();
        assert.strictEqual(row.status, "completed");
        assert.strictEqual(row.conclusion, "success");
        assert.strictEqual(row.completed_at - row.started_at, 542);
        assert.deepStrictEqual(JSON.parse(row.steps)[0], {
            name: "Test",
            number: 6,
            conclusion: "success",
            startedAt: sec("2026-12-22T08:35:00Z"),
            completedAt: sec("2026-12-22T08:40:18Z"),
        });
    });

    test("a job cancelled while queued is removed", async () => {
        await applyWorkflowJob(server, jobEvent("queued"));
        assert.strictEqual(await applyWorkflowJob(server, jobEvent("completed", { conclusion: "cancelled" })), "deleted");
    });

    test("a repeated or late event never moves a run backwards or blanks a field", async () => {
        const done = jobEvent("completed", {
            runner_name: "digi-01",
            conclusion: "failure",
            started_at: "2026-12-22T08:32:04Z",
            completed_at: "2026-12-22T08:34:52Z",
        });
        await applyWorkflowJob(server, done);
        await applyWorkflowJob(server, done);
        await applyWorkflowJob(server, jobEvent("in_progress", { runner_name: "digi-01", started_at: "2026-12-22T08:32:04Z" }));
        await applyWorkflowJob(server, jobEvent("queued", { head_branch: null }));
        const rows = await R.knex("ci_run").where({ job_id: jobId });
        assert.strictEqual(rows.length, 1);
        assert.strictEqual(rows[0].status, "completed");
        assert.strictEqual(rows[0].conclusion, "failure");
        assert.strictEqual(rows[0].head_branch, "fix/cart-totals");
    });

    test("hostile strings are capped and a link that is not GitHub is dropped", async () => {
        await applyWorkflowJob(
            server,
            jobEvent("queued", {
                name: "x".repeat(10000),
                head_branch: "<img src=x onerror=1>",
                html_url: "javascript:alert(1)",
                workflow_name: null,
                run_attempt: null,
            })
        );
        const row = await run();
        assert.strictEqual(row.job_name.length, 200);
        assert.strictEqual(row.head_branch, "<img src=x onerror=1>");
        assert.strictEqual(row.html_url, null);
        assert.strictEqual(row.workflow_name, "");
    });

    test("a late queued event does not bring back a job another runner took", async () => {
        const id = 9001;
        const row = () => R.knex("ci_run").where({ job_id: id }).first();
        await applyWorkflowJob(server, jobEvent("queued", { id }));
        assert.strictEqual(await applyWorkflowJob(server, jobEvent("in_progress", { id, runner_name: "other" })), "deleted");
        assert.strictEqual(await applyWorkflowJob(server, jobEvent("queued", { id })), "ignored");
        assert.strictEqual(await row(), undefined);

        // The queued event can also arrive after an in_progress that had nothing to delete
        const never = 9002;
        await applyWorkflowJob(server, jobEvent("in_progress", { id: never, runner_name: "other" }));
        assert.strictEqual(await applyWorkflowJob(server, jobEvent("queued", { id: never })), "ignored");
        // This runner taking the job still counts
        assert.strictEqual(await applyWorkflowJob(server, jobEvent("in_progress", { id: never, runner_name: "digi-01" })), "stored");
    });

    test("every stored text has a cap, and a cut never splits a character", async () => {
        await applyWorkflowJob(
            server,
            jobEvent(
                "completed",
                {
                    runner_name: "digi-01",
                    name: "x".repeat(199) + "\u{1F680}",
                    head_sha: "b".repeat(60),
                    conclusion: "c".repeat(60),
                    steps: Array.from({ length: 130 }, () => ({ name: "s".repeat(300) })),
                    html_url: "https://github.com/" + "u".repeat(500),
                },
                "o/" + "r".repeat(300)
            )
        );
        const row = await run();
        assert.strictEqual(row.job_name, "x".repeat(199));
        assert.strictEqual(row.repo.length, 200);
        assert.strictEqual(row.head_sha.length, 40);
        assert.strictEqual(row.conclusion.length, 20);
        assert.strictEqual(row.html_url, null);
        const steps = JSON.parse(row.steps);
        assert.strictEqual(steps.length, 100);
        assert.strictEqual(steps[0].name.length, 200);
    });

    test("a GitHub link is kept", async () => {
        const event = jobEvent("queued");
        await applyWorkflowJob(server, event);
        assert.strictEqual((await run()).html_url, event.workflow_job.html_url);
    });

    test("a server added as a runner but not named yet matches nothing", async () => {
        assert.strictEqual(
            await applyWorkflowJob({ ...server, runner_name: "" }, jobEvent("in_progress", { runner_name: "" })),
            "ignored"
        );
    });

    test("a server with no stored labels ignores queued events", async () => {
        assert.strictEqual(await applyWorkflowJob({ ...server, runner_labels: null }, jobEvent("queued")), "ignored");
        assert.strictEqual(await run(), undefined);
    });

    test("malformed payloads are ignored and never throw", async () => {
        for (const payload of [null, undefined, "x", {}, { action: "queued" }, { action: "queued", workflow_job: null },
            jobEvent("queued", { id: -1 }), jobEvent("queued", { id: "4821" }), jobEvent("queued", { id: 1.5 }),
            { ...jobEvent("queued"), repository: null }, jobEvent("bogus")]) {
            assert.strictEqual(await applyWorkflowJob(server, payload), "ignored");
        }
        assert.strictEqual(
            await applyWorkflowJob(server, jobEvent("completed", { runner_name: "digi-01", conclusion: 5, steps: "no", created_at: "junk", started_at: 7, completed_at: {} })),
            "stored"
        );
        const row = await run();
        assert.strictEqual(row.queued_at, null);
        assert.strictEqual(row.conclusion, null);
        assert.strictEqual(row.steps, null);
    });

    test("an out-of-range attempt is stored as null and an out-of-range queue time as now", async () => {
        assert.strictEqual(
            await applyWorkflowJob(server, jobEvent("queued", { created_at: "+275760-09-13T00:00:00Z", run_attempt: 9e15 })),
            "stored"
        );
        const row = await run();
        // A waiting job without a time could never go stale or be cleared, so it counts from its arrival
        assert.ok(Math.abs(row.queued_at - Date.now() / 1000) < 10);
        assert.strictEqual(row.run_attempt, null);
        assert.strictEqual(await applyWorkflowJob(server, jobEvent("queued", { created_at: "-000001-01-01T00:00:00Z" })), "stored");
    });

    test("queued and in_progress handled together leave the run in progress", async () => {
        await Promise.all([
            applyWorkflowJob(server, jobEvent("queued")),
            applyWorkflowJob(server, jobEvent("in_progress", { runner_name: "digi-01", started_at: "2026-12-22T08:32:04Z" })),
        ]);
        const row = await run();
        assert.strictEqual(row.status, "in_progress");
        assert.strictEqual(row.started_at, sec("2026-12-22T08:32:04Z"));
    });

    test("a call that throws does not block the next call for the same server", async () => {
        const boom = {
            get workflow_job() {
                throw new Error("boom");
            },
        };
        const failing = applyWorkflowJob(server, boom);
        const next = applyWorkflowJob(server, jobEvent("queued"));
        await assert.rejects(failing, /boom/);
        assert.strictEqual(await next, "stored");
    });
});
