const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const { foldLanes, getOverview, startEstimates } = require("../../server/ci/overview");
const { ciSocketHandler } = require("../../server/socket-handlers/ci-socket-handler");
const { mayCall } = require("../../server/team/gate");

const testDb = new TestDB("./data/test-ci-overview");
const nowSec = 1_800_000_000;

describe("startEstimates", () => {
    const queue = [
        { id: 1, usualSeconds: 400 },
        { id: 2, usualSeconds: 170 },
    ];

    test("the first job waits for the rest of the running one, later ones add the jobs ahead", () => {
        const got = startEstimates({ elapsedSeconds: 185, usualSeconds: 235 }, queue);
        assert.deepStrictEqual(got.map((e) => e.startsInSeconds), [50, 450]);
        assert.deepStrictEqual(got.map((e) => e.id), [1, 2]);
    });

    test("nothing running starts the first job now", () => {
        assert.deepStrictEqual(startEstimates(null, queue).map((e) => e.startsInSeconds), [0, 400]);
    });

    test("a job past its usual time counts as 0 remaining", () => {
        assert.strictEqual(startEstimates({ elapsedSeconds: 900, usualSeconds: 235 }, queue)[0].startsInSeconds, 0);
    });

    test("a missing usual time nulls that estimate and all later ones", () => {
        const got = startEstimates(null, [{ id: 1, usualSeconds: null }, { id: 2, usualSeconds: 100 }, { id: 3, usualSeconds: 5 }]);
        assert.deepStrictEqual(got.map((e) => e.startsInSeconds), [0, null, null]);
        assert.deepStrictEqual(startEstimates({ elapsedSeconds: 1, usualSeconds: null }, queue).map((e) => e.startsInSeconds), [null, null]);
    });
});

describe("foldLanes", () => {
    test("eight repos give six lanes and an Other lane with the last two", () => {
        const runs = [];
        for (let i = 1; i <= 8; i++) {
            runs.push({ id: i, repo: `org/r${i}`, startedAt: 100, completedAt: 100 + i * 10 });
        }
        const lanes = foldLanes(runs);
        assert.strictEqual(lanes.length, 7);
        assert.strictEqual(lanes[0].label, "org/r8");
        assert.strictEqual(lanes[6].label, "Other");
        assert.deepStrictEqual(lanes[6].runs.map((r) => r.id).sort(), [1, 2]);
    });
});

describe("getOverview", () => {
    let serverId;
    let jobSeq = 0;

    before(async () => {
        await testDb.create();
        for (const id of ["alice", "bob"]) {
            await R.knex("better_auth_user").insert({
                id,
                name: id,
                email: `${id}@example.com`,
                emailVerified: false,
                createdAt: new Date(),
                updatedAt: new Date(),
            });
        }
        serverId = (await servers.createServer("alice", { name: "laptop", runner: true })).server.id;
        await R.knex("server").where({ id: serverId }).update({ runner_name: "digi-01", facts: JSON.stringify({ cpu_count: 8 }) });
    });

    beforeEach(async () => {
        await R.knex("ci_run").del();
        await R.knex("server_metric").del();
    });

    after(async () => {
        await testDb.destroy();
    });

    /**
     * Insert one ci_run on alice's runner.
     * @param {object} o Columns to set on top of a completed 60 second build
     * @returns {Promise<number>} Row id
     */
    async function addRun(o) {
        const [id] = await R.knex("ci_run").insert({
            server_id: serverId,
            job_id: ++jobSeq,
            repo: "digibranders/app",
            workflow_name: "CI",
            job_name: "build",
            status: "completed",
            conclusion: "success",
            started_at: nowSec - 600,
            completed_at: nowSec - 540,
            ...o,
        });
        return Number(id);
    }

    /**
     * Insert one host metric row.
     * @param {number} ts Unix seconds
     * @param {object} o cpu, mem, load1
     * @returns {Promise<void>}
     */
    async function addHost(ts, o) {
        await R.knex("server_metric").insert({ server_id: serverId, scope: 0, res: 0, ts, mem_total: 16e9, ...o });
    }

    test("a running job reports elapsed time and the newest host row", async () => {
        const id = await addRun({ status: "in_progress", conclusion: null, started_at: nowSec - 185, completed_at: null });
        await addRun({ status: "queued", conclusion: null, started_at: null, completed_at: null, queued_at: nowSec - 40, job_name: "lint" });
        await addHost(nowSec - 60, { cpu: 1000, mem: 2e9, load1: 0.5 });
        await addHost(nowSec - 30, { cpu: 3500, mem: 5e9, load1: 2.5 });

        const o = await getOverview("alice", { range: "1h" }, nowSec);
        assert.strictEqual(o.running.id, id);
        assert.strictEqual(o.running.elapsedSeconds, 185);
        assert.strictEqual(o.running.cpuMillicores, 3500);
        assert.strictEqual(o.running.memBytes, 5e9);
        assert.strictEqual(o.running.cpuCount, 8);
        assert.strictEqual(o.idleSince, null);
        assert.strictEqual(o.load1, 2.5);
        assert.strictEqual(o.cpuCount, 8);
        assert.deepStrictEqual(o.range, { from: nowSec - 3600, to: nowSec });
        assert.deepStrictEqual(o.series.map((p) => p.cpu), [1000, 3500]);
        assert.strictEqual(o.queue.length, 1);
        assert.strictEqual(o.queue[0].waitedSeconds, 40);
        assert.strictEqual(o.queue[0].startsInSeconds, null);
        assert.ok(Array.isArray(o.lanes));
        assert.ok(o.lanes[0].runs.some((r) => r.id === id));
    });

    test("a host sample older than two report intervals is not shown as the live load", async () => {
        await addRun({ status: "in_progress", conclusion: null, started_at: nowSec - 185, completed_at: null });
        await addHost(nowSec - 300, { cpu: 3500, mem: 5e9, load1: 2.5 });
        const o = await getOverview("alice", { range: "1h" }, nowSec);
        assert.strictEqual(o.running.cpuMillicores, null);
        assert.strictEqual(o.running.memBytes, null);
        assert.strictEqual(o.load1, null);
        // The chart still has the sample
        assert.strictEqual(o.series.length, 1);
    });

    test("with nothing running idleSince is the last completion, and a stale run is not running", async () => {
        await addRun({ completed_at: nowSec - 300, started_at: nowSec - 360 });
        await addRun({ status: "in_progress", conclusion: null, started_at: nowSec - 30000, completed_at: null, job_name: "old" });
        await addRun({ status: "queued", conclusion: null, started_at: null, completed_at: null, queued_at: nowSec - 30000, job_name: "older" });
        const o = await getOverview("alice", {}, nowSec);
        assert.strictEqual(o.running, null);
        assert.deepStrictEqual(o.queue, []);
        assert.strictEqual(o.idleSince, nowSec - 300);
        assert.strictEqual(o.range.from, nowSec - 21600);
        assert.strictEqual((await getOverview("alice", { range: "bogus" }, nowSec)).range.from, nowSec - 21600);
    });

    test("a waiting job without a queue time goes last and has no waited time", async () => {
        const waiting = { status: "queued", conclusion: null, started_at: null, completed_at: null };
        const unknown = await addRun({ ...waiting, queued_at: null });
        const known = await addRun({ ...waiting, queued_at: nowSec - 40 });
        const { queue } = await getOverview("alice", {}, nowSec);
        assert.deepStrictEqual(
            queue.map((job) => [job.id, job.waitedSeconds]),
            [[known, 40], [unknown, null]]
        );
    });

    test("a user with no runner machine gets the empty overview", async () => {
        await addRun({});
        const o = await getOverview("bob", { range: "24h" }, nowSec);
        assert.deepStrictEqual(o, {
            running: null,
            queue: [],
            idleSince: null,
            range: { from: nowSec - 86400, to: nowSec },
            series: [],
            lanes: [],
            load1: null,
            cpuCount: null,
        });
    });

    test("the socket event returns the overview fields and the gate treats it as a read", async () => {
        await addRun({ completed_at: Math.floor(Date.now() / 1000) - 5, started_at: Math.floor(Date.now() / 1000) - 65 });
        const handlers = new Map();
        const socket = { userID: "alice", session: { user: { id: "alice" } }, on: (e, fn) => handlers.set(e, fn) };
        ciSocketHandler(socket);
        const answer = await new Promise((resolve) => handlers.get("getCiOverview")({ range: "1h" }, resolve));
        assert.strictEqual(answer.ok, true);
        assert.strictEqual(answer.range.to - answer.range.from, 3600);
        assert.ok(Array.isArray(answer.lanes));
        assert.strictEqual(answer.lanes[0].runs.length, 1);
        const viewer = { role: "viewer", ownerId: "alice", brands: null };
        assert.strictEqual(await mayCall(viewer, "getCiOverview", []), true);
    });
});
