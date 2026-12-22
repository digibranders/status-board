const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const { computeTotals, finalizeRuns, finalizeAllRunners } = require("../../server/ci/totals");

const testDb = new TestDB("./data/test-ci-totals");
const rows = [990, 1020, 1050, 1080].map((ts, i) => ({
    ts,
    cpu: [4000, 2000, 2000, 8000][i],
    mem: [3e9, 5e9, 4e9, 9e9][i],
    mem_total: 8e9,
}));

describe("computeTotals", () => {
    test("totals prorate the edge rows and ignore rows outside the run", () => {
        const totals = computeTotals({ started_at: 1000, completed_at: 1060 }, rows);
        assert.strictEqual(totals.cpuSeconds, 130); // 4 x 5 + 2 x 30 + 2 x 25
        assert.strictEqual(totals.memPeak, 5e9);
        assert.strictEqual(totals.memTotal, 8e9);
        assert.deepStrictEqual(
            totals.samples.map((s) => s[0]),
            [990, 1020, 1050]
        );
    });

    test("a run shorter than one sample rests on that sample", () => {
        assert.strictEqual(computeTotals({ started_at: 1022, completed_at: 1026 }, rows).cpuSeconds, 8);
        assert.strictEqual(computeTotals({ started_at: 1022, completed_at: 1022 }, rows), null);
    });

    test("no overlapping rows means no totals", () => {
        assert.strictEqual(computeTotals({ started_at: 5000, completed_at: 5060 }, rows), null);
    });

    test("memTotal is the last non-null value among overlapping rows", () => {
        const mixed = rows.map((row, i) => ({ ...row, mem_total: i === 2 ? null : 8e9 + i }));
        assert.strictEqual(computeTotals({ started_at: 1000, completed_at: 1060 }, mixed).memTotal, 8e9 + 1);
        const none = rows.map((row) => ({ ...row, mem_total: null }));
        assert.strictEqual(computeTotals({ started_at: 1000, completed_at: 1060 }, none).memTotal, null);
    });

    test("long runs keep at most 240 samples with both ends", () => {
        const many = Array.from({ length: 1000 }, (_, i) => ({ ts: i * 30, cpu: 1000, mem: 1e9, mem_total: 8e9 }));
        const { samples } = computeTotals({ started_at: 0, completed_at: 30000 }, many);
        assert.strictEqual(samples.length, 240);
        assert.strictEqual(samples[0][0], 0);
        assert.strictEqual(samples[239][0], 29970);
    });
});

describe("finalizeRuns", () => {
    let serverId;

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
        await R.knex("server").where({ id: serverId }).update({ runner_name: "digi-01" });
    });

    beforeEach(async () => {
        await R.knex("ci_run").del();
        await R.knex("server_metric").del();
        await R.knex("server").where({ id: serverId }).update({ last_seq: 0 });
        await R.knex("ci_run").insert({
            server_id: serverId,
            job_id: 1,
            repo: "digibranders/app",
            job_name: "build",
            status: "completed",
            started_at: 1000,
            completed_at: 1060,
        });
    });

    after(async () => {
        await testDb.destroy();
    });

    const addMetrics = () =>
        R.knex("server_metric").insert(rows.map((row) => ({ ...row, server_id: serverId, scope: 0, res: 0 })));

    test("waits for a sample past the end, then writes once", async () => {
        await addMetrics();
        await R.knex("server").where({ id: serverId }).update({ last_seq: 1050 });
        assert.strictEqual(await finalizeRuns(serverId, 1100), 0);
        await R.knex("server").where({ id: serverId }).update({ last_seq: 1080 });
        assert.strictEqual(await finalizeRuns(serverId, 1100), 1);
        const row = await R.knex("ci_run").first();
        assert.strictEqual(row.cpu_seconds, 130);
        assert.strictEqual(row.mem_peak, 5e9);
        assert.strictEqual(row.mem_total, 8e9);
        assert.strictEqual(JSON.parse(row.samples).length, 3);
        assert.strictEqual(Boolean(row.metrics_final), true);
        assert.strictEqual(await finalizeRuns(serverId, 1100), 0);
    });

    test("an agent that was offline leaves a final run with no resource data", async () => {
        assert.strictEqual(await finalizeRuns(serverId, 1060 + 7201), 1);
        const row = await R.knex("ci_run").first();
        assert.strictEqual(row.cpu_seconds, null);
        assert.strictEqual(row.mem_peak, null);
        assert.strictEqual(row.samples, null);
        assert.strictEqual(Boolean(row.metrics_final), true);
    });

    test("a completed run with no end time is finalised with null totals", async () => {
        await R.knex("ci_run").update({ completed_at: null });
        assert.strictEqual(await finalizeRuns(serverId, 1100), 1);
        const row = await R.knex("ci_run").first();
        assert.strictEqual(row.cpu_seconds, null);
        assert.strictEqual(Boolean(row.metrics_final), true);
    });

    test("two passes at once count a run once", async () => {
        await addMetrics();
        await R.knex("server").where({ id: serverId }).update({ last_seq: 1080 });
        const counts = await Promise.all([finalizeRuns(serverId, 1100), finalizeRuns(serverId, 1100)]);
        assert.strictEqual(counts[0] + counts[1], 1);
    });

    test("finalizeAllRunners covers every runner server", async () => {
        await addMetrics();
        await R.knex("server").where({ id: serverId }).update({ last_seq: 1080 });
        await finalizeAllRunners(1100);
        assert.strictEqual(Boolean((await R.knex("ci_run").first()).metrics_final), true);
    });
});
