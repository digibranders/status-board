const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const { ciSocketHandler } = require("../../server/socket-handlers/ci-socket-handler");
const { mayCall } = require("../../server/team/gate");

const testDb = new TestDB("./data/test-ci-socket");

/**
 * Create a minimal mock socket for testing ciSocketHandler.
 * @param {?string} userID Authenticated user ID, or null for a signed-out socket
 * @returns {object} Mock socket with call(event, ...args)
 */
function makeSocket(userID) {
    const handlers = new Map();
    return {
        userID,
        session: userID ? { user: { id: userID } } : null,
        on(event, fn) {
            handlers.set(event, fn);
        },
        async call(event, ...args) {
            const fn = handlers.get(event);
            assert.ok(fn, `Handler for ${event} not registered`);
            return await new Promise((resolve) => {
                fn(...args, resolve);
            });
        },
        fire(event, ...args) {
            return handlers.get(event)(...args);
        },
    };
}

describe("runner and CI socket events", () => {
    let serverId;
    let socket;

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
        socket = makeSocket("alice");
        ciSocketHandler(socket);
    });

    after(async () => {
        await testDb.destroy();
    });

    test("reads answer ok with their fields", async () => {
        const runs = await socket.call("getCiRuns", {});
        assert.strictEqual(runs.ok, true);
        assert.ok(Array.isArray(runs.runs));
        const summary = await socket.call("getCiSummary");
        assert.strictEqual(summary.ok, true);
        assert.strictEqual(summary.running, 0);
    });

    test("getCiRun answers with the run itself, not a run inside a run", async () => {
        const [id] = await R.knex("ci_run").insert({
            server_id: serverId,
            job_id: 1,
            repo: "digibranders/app",
            workflow_name: "CI",
            job_name: "build",
            status: "completed",
            conclusion: "success",
            started_at: 1000,
            completed_at: 1060,
        });
        const answer = await socket.call("getCiRun", Number(id));
        assert.strictEqual(answer.ok, true);
        assert.strictEqual(answer.run.id, Number(id));
        assert.ok(Array.isArray(answer.run.steps));
    });

    test("the aggregate events answer their fields, with days passed through", async () => {
        const started = Math.floor(Date.now() / 1000) - 600;
        await R.knex("ci_run").insert({
            server_id: serverId,
            job_id: 2,
            repo: "digibranders/web",
            workflow_name: "CI",
            job_name: "test",
            status: "completed",
            conclusion: "success",
            queued_at: started,
            started_at: started,
            completed_at: started + 60,
        });
        const repos = await socket.call("getCiRepos", { days: 30 });
        assert.strictEqual(repos.ok, true);
        assert.strictEqual(repos.totalRuns, 1);
        assert.strictEqual(repos.repos[0].repo, "digibranders/web");
        const workflows = await socket.call("getCiWorkflows", {});
        assert.strictEqual(workflows.ok, true);
        assert.ok(Array.isArray(workflows.jobs));
        const capacity = await socket.call("getCiCapacity", { days: 30 });
        assert.strictEqual(capacity.ok, true);
        assert.strictEqual(capacity.hours.length, 720);
        assert.strictEqual((await socket.call("getCiCapacity")).hours.length, 168);
    });

    test("getCiRepo and getCiWorkflow answer their fields from one options object", async () => {
        const repo = await socket.call("getCiRepo", { repo: "digibranders/web", days: 30 });
        assert.strictEqual(repo.ok, true);
        assert.strictEqual(repo.runs, 1);
        assert.ok([30, 31].includes(repo.days.length), `${repo.days.length} day buckets`);
        assert.strictEqual(
            repo.days.reduce((sum, [, runs]) => sum + runs, 0),
            1
        );
        const workflow = await socket.call("getCiWorkflow", { repo: "digibranders/web", workflowName: "CI", jobName: "test", days: 90 });
        assert.strictEqual(workflow.ok, true);
        assert.strictEqual(workflow.points.length, 1);
        assert.strictEqual((await socket.call("getCiRepo", { repo: "nope/nope" })).msg, "Repo not found");
        assert.strictEqual((await socket.call("getCiWorkflow", { repo: "nope/nope", workflowName: "", jobName: "x" })).msg, "Workflow not found");
    });

    test("getCiRepo and getCiWorkflow refuse a missing or malformed argument", async () => {
        for (const bad of [undefined, null, "x", 5, [], { repo: "" }, { repo: 5 }, { days: 7 }]) {
            assert.strictEqual((await socket.call("getCiRepo", bad)).ok, false, `repo ${JSON.stringify(bad)}`);
        }
        const good = { repo: "digibranders/web", workflowName: "CI", jobName: "test" };
        for (const bad of [undefined, null, "x", 5, [], { ...good, repo: "" }, { ...good, repo: 5 }, { ...good, jobName: "" }, { ...good, jobName: null }, { ...good, workflowName: 5 }, { ...good, workflowName: undefined }]) {
            assert.strictEqual((await socket.call("getCiWorkflow", bad)).ok, false, `workflow ${JSON.stringify(bad)}`);
        }
    });

    test("a signed-out socket is refused", async () => {
        const anon = makeSocket(null);
        ciSocketHandler(anon);
        assert.strictEqual((await anon.call("getCiRuns", {})).ok, false);
        assert.strictEqual((await anon.call("getRunnerSetup", serverId)).ok, false);
    });

    test("saveRunner then getRunnerSetup round-trips the name and labels", async () => {
        const saved = await socket.call("saveRunner", serverId, { runnerName: "digi-01", labels: ["Self-Hosted", "linux"] });
        assert.strictEqual(saved.ok, true);
        const setup = await socket.call("getRunnerSetup", serverId);
        assert.strictEqual(setup.runnerName, "digi-01");
        assert.deepStrictEqual(setup.labels, ["self-hosted", "linux"]);
        assert.strictEqual(setup.webhookSecret, saved.webhookSecret);
        const rotated = await socket.call("rotateRunnerSecret", serverId);
        assert.strictEqual(rotated.ok, true);
        assert.notStrictEqual(rotated.webhookSecret, saved.webhookSecret);
    });

    test("getRunnerStatus answers only whether GitHub delivered, never the secret", async () => {
        await R.knex("server").where({ id: serverId }).update({ webhook_verified_at: null });
        assert.deepStrictEqual(await socket.call("getRunnerStatus", serverId), { ok: true, verified: false });
        await R.knex("server").where({ id: serverId }).update({ webhook_verified_at: R.knex.fn.now() });
        assert.deepStrictEqual(await socket.call("getRunnerStatus", serverId), { ok: true, verified: true });
        assert.strictEqual((await socket.call("getRunnerStatus", 999999)).ok, false);
    });

    test("untrusted arguments are rejected before they reach the modules", async () => {
        for (const bad of [0, -1, 1.5, "1", null, undefined, {}]) {
            assert.strictEqual((await socket.call("getRunnerSetup", bad)).ok, false, `serverId ${String(bad)}`);
            for (const event of ["getCiRun", "getCiRunLive", "getCiJobLog"]) {
                assert.strictEqual((await socket.call(event, bad)).ok, false, `${event} ${String(bad)}`);
            }
        }
        for (const input of [null, "x", 5, [], { runnerName: 5, labels: "a" }, { runnerName: "a", labels: 5 }, { runnerName: "a", labels: [1] }, { runnerName: "a", labels: { a: 1 } }]) {
            const answer = await socket.call("saveRunner", serverId, input);
            assert.strictEqual(answer.ok, false, JSON.stringify(input));
        }
        for (const event of ["getCiRun", "getCiRunLive", "getCiJobLog"]) {
            assert.strictEqual((await socket.call(event, 999999)).msg, "Run not found");
        }
        assert.strictEqual((await socket.call("saveRunnerToken", serverId, 5)).ok, false);
    });

    test("a missing callback does not throw", async () => {
        await assert.doesNotReject(async () => socket.fire("getCiRuns", {}));
        await assert.doesNotReject(async () => socket.fire("getCiSummary"));
    });

    test("the gate lets viewers read, admins configure, and refuses brand-limited people", async () => {
        const viewer = { role: "viewer", ownerId: "alice", brands: null };
        const member = { role: "member", ownerId: "alice", brands: null };
        for (const event of ["getCiSummary", "getCiRuns", "getCiWorkflowRuns", "getCiRun", "getCiRunLive", "getCiAttention", "getCiRepos", "getCiWorkflows", "getCiCapacity", "getCiRepo", "getCiWorkflow"]) {
            assert.strictEqual(await mayCall({ ...viewer }, event, []), true, event);
            assert.strictEqual(await mayCall({ ...viewer, brands: ["Acme"] }, event, []), false, event);
        }
        for (const event of ["getRunnerSetup", "getRunnerStatus", "saveRunner", "saveRunnerToken", "rotateRunnerSecret", "getCiJobLog"]) {
            assert.strictEqual(await mayCall({ ...member }, event, []), false, event);
            assert.strictEqual(await mayCall({ role: "admin", ownerId: "alice", brands: null }, event, []), true, event);
        }
    });
});
