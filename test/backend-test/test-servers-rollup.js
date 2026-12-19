const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const { rollupServerMetrics } = require("../../server/jobs/rollup-server-metrics");

const testDb = new TestDB("./data/test-servers-rollup");

describe("server metric rollups", () => {
    let serverId;
    const base = 1700000100; // Multiple of 300: 1700000100 % 300 === 0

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
        const { server } = await servers.createServer("alice", { name: "rollup-box" });
        serverId = server.id;
    });

    after(async () => {
        await testDb.destroy();
    });

    test("averages ten raw rows into two five-minute rows", async () => {
        await R.knex("server_metric").where({ server_id: serverId }).del();
        const rows = [];
        for (let i = 0; i < 10; i++) {
            rows.push({
                server_id: serverId,
                scope: 0,
                res: 0,
                ts: base + i * 60,
                cpu: i < 5 ? 100 : 300,
                mem: i < 5 ? 1000 : 2000,
                io_read: 10,
                io_write: 20,
                net_rx: null,
                net_tx: null,
            });
        }
        await R.knex("server_metric").insert(rows);

        // Run rollup 1 hour after base
        const res = await rollupServerMetrics((base + 3600) * 1000);
        assert.strictEqual(res.rolled5m, 2);

        const rolled = await R.knex("server_metric")
            .where({ server_id: serverId, scope: 0, res: 1 })
            .orderBy("ts", "asc");
        assert.strictEqual(rolled.length, 2);
        assert.strictEqual(rolled[0].ts, base);
        assert.strictEqual(rolled[0].cpu, 100);
        assert.strictEqual(rolled[0].mem, 1000);
        assert.strictEqual(rolled[0].net_rx, null);
        assert.strictEqual(rolled[1].ts, base + 300);
        assert.strictEqual(rolled[1].cpu, 300);
        assert.strictEqual(rolled[1].mem, 2000);
    });

    test("running twice is a no-op", async () => {
        const res = await rollupServerMetrics((base + 3600) * 1000);
        assert.strictEqual(res.rolled5m, 0);
        assert.strictEqual(res.rolled1h, 0);
        assert.strictEqual(res.deleted, 0);
    });

    test("deletes raw rows older than 48 hours but keeps their rollups", async () => {
        await R.knex("server_metric").where({ server_id: serverId }).del();
        const oldRawTs = base;
        const freshRawTs = base + 49 * 3600;
        await R.knex("server_metric").insert([
            { server_id: serverId, scope: 0, res: 0, ts: oldRawTs, cpu: 200, mem: 4000, io_read: 0, io_write: 0 },
            { server_id: serverId, scope: 0, res: 0, ts: freshRawTs, cpu: 400, mem: 8000, io_read: 0, io_write: 0 },
        ]);

        // Roll up oldRawTs while it is still inside the 6-hour lookback window
        const initialRoll = await rollupServerMetrics((base + 3600) * 1000);
        assert.strictEqual(initialRoll.rolled5m, 1);

        const nowMs = (base + 50 * 3600) * 1000;
        const res = await rollupServerMetrics(nowMs);
        assert.ok(res.rolled5m >= 1);
        assert.strictEqual(res.deleted, 1);

        const rawRemaining = await R.knex("server_metric").where({ server_id: serverId, res: 0 });
        assert.strictEqual(rawRemaining.length, 1);
        assert.strictEqual(rawRemaining[0].ts, freshRawTs);

        const rolledKept = await R.knex("server_metric").where({ server_id: serverId, res: 1, ts: oldRawTs }).first();
        assert.ok(rolledKept);
        assert.strictEqual(rolledKept.cpu, 200);
    });

    test("keeps hourly rows for a year", async () => {
        await R.knex("server_metric").where({ server_id: serverId }).del();
        const nowSec = base + 400 * 86400;
        const hourTs = Math.floor((nowSec - 300 * 86400) / 3600) * 3600;
        const expiredHourTs = Math.floor((nowSec - 370 * 86400) / 3600) * 3600;

        await R.knex("server_metric").insert([
            { server_id: serverId, scope: 0, res: 1, ts: hourTs, cpu: 500, mem: 1000, io_read: 0, io_write: 0 },
            { server_id: serverId, scope: 0, res: 2, ts: expiredHourTs, cpu: 100, mem: 1000, io_read: 0, io_write: 0 },
        ]);

        // Roll up hourTs into hourly while it is within the 3-day lookback window
        const earlyRes = await rollupServerMetrics((hourTs + 3 * 3600) * 1000);
        assert.strictEqual(earlyRes.rolled1h, 1);

        const res = await rollupServerMetrics(nowSec * 1000);
        // Both the 300d-old 5m row (older than 30d) and 370d-old hourly row (older than 365d) are deleted
        assert.strictEqual(res.deleted, 2);

        const hourlyKept = await R.knex("server_metric").where({ server_id: serverId, res: 2 }).select();
        assert.strictEqual(hourlyKept.length, 1);
        assert.strictEqual(hourlyKept[0].ts, hourTs);
    });

    test("does not roll the current incomplete bucket", async () => {
        await R.knex("server_metric").where({ server_id: serverId }).del();
        const nowSec = base + 3600;
        const currentBucket = Math.floor(nowSec / 300) * 300;
        await R.knex("server_metric").insert([
            { server_id: serverId, scope: 0, res: 0, ts: currentBucket, cpu: 250, mem: 1024, io_read: 0, io_write: 0 },
            {
                server_id: serverId,
                scope: 0,
                res: 0,
                ts: currentBucket - 300,
                cpu: 150,
                mem: 1024,
                io_read: 0,
                io_write: 0,
            },
        ]);

        const res = await rollupServerMetrics(nowSec * 1000);
        assert.strictEqual(res.rolled5m, 0);
        const rolled = await R.knex("server_metric").where({ server_id: serverId, res: 1 });
        assert.strictEqual(rolled.length, 0);
    });

    test("prunes server_event rows older than 90 days and returns deletedEvents count", async () => {
        await R.knex("server_event").where({ server_id: serverId }).del();
        const nowSec = base + 120 * 86400;
        await R.knex("server_event").insert([
            { server_id: serverId, project_id: null, ts: nowSec - 91 * 86400, kind: "status", detail: "old" },
            { server_id: serverId, project_id: null, ts: nowSec - 89 * 86400, kind: "status", detail: "recent" },
        ]);

        const res = await rollupServerMetrics(nowSec * 1000);
        assert.strictEqual(res.deletedEvents, 1);

        const remaining = await R.knex("server_event").where({ server_id: serverId }).select();
        assert.strictEqual(remaining.length, 1);
        assert.strictEqual(remaining[0].detail, "recent");
    });

    test("skips source rows older than lookback windows and stays idempotent", async () => {
        await R.knex("server_metric").where({ server_id: serverId }).del();
        const nowSec = base + 10 * 86400;
        const old5mBucket = Math.floor((nowSec - 8 * 3600) / 300) * 300;
        const fresh5mBucket = Math.floor((nowSec - 2 * 3600) / 300) * 300;
        const old1hBucket = Math.floor((nowSec - 5 * 86400) / 3600) * 3600;
        const missingOldRawTs = Math.floor((nowSec - 7 * 3600) / 300) * 300;

        await R.knex("server_metric").insert([
            // Old existing 5m bucket + conflicting raw sample older than 6h before cutoff
            { server_id: serverId, scope: 0, res: 1, ts: old5mBucket, cpu: 999, mem: 5000, io_read: 0, io_write: 0 },
            { server_id: serverId, scope: 0, res: 0, ts: old5mBucket, cpu: 111, mem: 1000, io_read: 0, io_write: 0 },
            // Raw sample older than 6h with no existing 5m row should not be scanned or rolled
            { server_id: serverId, scope: 0, res: 0, ts: missingOldRawTs, cpu: 222, mem: 2000, io_read: 0, io_write: 0 },
            // Fresh raw sample inside 6h lookback window
            { server_id: serverId, scope: 0, res: 0, ts: fresh5mBucket, cpu: 333, mem: 3000, io_read: 0, io_write: 0 },
            // Old existing 1h bucket + conflicting 5m row older than 3d before cutoff
            { server_id: serverId, scope: 0, res: 2, ts: old1hBucket, cpu: 888, mem: 8000, io_read: 0, io_write: 0 },
            { server_id: serverId, scope: 0, res: 1, ts: old1hBucket, cpu: 444, mem: 4000, io_read: 0, io_write: 0 },
        ]);

        const first = await rollupServerMetrics(nowSec * 1000);
        assert.strictEqual(first.rolled5m, 1);

        const untouched5m = await R.knex("server_metric").where({ server_id: serverId, res: 1, ts: old5mBucket }).first();
        assert.strictEqual(untouched5m.cpu, 999);

        const skippedOld5m = await R.knex("server_metric").where({ server_id: serverId, res: 1, ts: missingOldRawTs }).first();
        assert.strictEqual(skippedOld5m, undefined);

        const untouched1h = await R.knex("server_metric").where({ server_id: serverId, res: 2, ts: old1hBucket }).first();
        assert.strictEqual(untouched1h.cpu, 888);

        const second = await rollupServerMetrics(nowSec * 1000);
        assert.strictEqual(second.rolled5m, 0);
        assert.strictEqual(second.rolled1h, 0);
        assert.strictEqual(second.deleted, 0);
    });

    test("recomputes an already rolled bucket when a late raw sample arrives within lookback", async () => {
        await R.knex("server_metric").where({ server_id: serverId }).del();
        const nowMs = (base + 3600) * 1000;
        await R.knex("server_metric").insert({
            server_id: serverId,
            scope: 0,
            res: 0,
            ts: base,
            cpu: 100,
            mem: 1000,
            io_read: 10,
            io_write: 20,
            net_rx: null,
            net_tx: null,
            load1: 0.2,
        });

        await rollupServerMetrics(nowMs);
        let rolled = await R.knex("server_metric")
            .where({ server_id: serverId, scope: 0, res: 1, ts: base })
            .first();
        assert.strictEqual(rolled.cpu, 100);
        assert.strictEqual(rolled.mem, 1000);
        assert.strictEqual(rolled.net_rx, null);

        // A late raw sample arrives inside the same 5-minute bucket [base, base + 300)
        await R.knex("server_metric").insert({
            server_id: serverId,
            scope: 0,
            res: 0,
            ts: base + 120,
            cpu: 300,
            mem: 3000,
            io_read: 30,
            io_write: 40,
            net_rx: 500,
            net_tx: 600,
            load1: 0.6,
        });

        await rollupServerMetrics(nowMs);
        rolled = await R.knex("server_metric")
            .where({ server_id: serverId, scope: 0, res: 1, ts: base })
            .first();
        assert.strictEqual(rolled.cpu, 200);
        assert.strictEqual(rolled.mem, 2000);
        assert.strictEqual(rolled.net_rx, 500);
        assert.strictEqual(rolled.net_tx, 600);
        assert.ok(Math.abs(rolled.load1 - 0.4) < 1e-6);
    });
});
