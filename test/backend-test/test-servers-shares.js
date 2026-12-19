const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const projects = require("../../server/servers/projects");
const metrics = require("../../server/servers/metrics");
const { round1, serverShares } = require("../../server/servers/shares");

const testDb = new TestDB("./data/test-servers-shares");

describe("server resource percentage shares", () => {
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
    });

    after(async () => {
        await testDb.destroy();
    });

    test("16 cores and 320 millicores gives cpuServerPct 2.0", () => {
        const res = serverShares({
            cpu: 320,
            mem: 0,
            cpuCount: 16,
            memTotal: 16 * 1024 * 1024 * 1024,
            hostCpu: 800,
            hostMem: 4 * 1024 * 1024 * 1024,
        });
        assert.strictEqual(res.cpuServerPct, 2);
        assert.strictEqual(res.cpuUsedPct, 40);
    });

    test("memory 2 GB of 16 GB gives 12.5", () => {
        const gb = 1024 * 1024 * 1024;
        const res = serverShares({
            cpu: 0,
            mem: 2 * gb,
            cpuCount: 4,
            memTotal: 16 * gb,
            hostCpu: 0,
            hostMem: 4 * gb,
        });
        assert.strictEqual(res.memServerPct, 12.5);
        assert.strictEqual(res.memUsedPct, 50);
    });

    test("null when cpu_count is 0", () => {
        const res = serverShares({
            cpu: 320,
            mem: 1024,
            cpuCount: 0,
            memTotal: 0,
            hostCpu: 500,
            hostMem: 2048,
        });
        assert.strictEqual(res.cpuServerPct, null);
        assert.strictEqual(res.memServerPct, null);
        assert.strictEqual(res.cpuUsedPct, 64);
        assert.strictEqual(res.memUsedPct, 50);
    });

    test("null used share when host is 0", () => {
        const res = serverShares({
            cpu: 200,
            mem: 1024,
            cpuCount: 4,
            memTotal: 4096,
            hostCpu: 0,
            hostMem: 0,
        });
        assert.strictEqual(res.cpuServerPct, 5);
        assert.strictEqual(res.memServerPct, 25);
        assert.strictEqual(res.cpuUsedPct, null);
        assert.strictEqual(res.memUsedPct, null);
    });

    test("rounds to one decimal", () => {
        assert.strictEqual(round1(12.349), 12.3);
        assert.strictEqual(round1(12.35), 12.4);
        assert.strictEqual(round1(Number.NaN), null);
        const res = serverShares({
            cpu: 333,
            mem: 1000,
            cpuCount: 3,
            memTotal: 3000,
            hostCpu: 900,
            hostMem: 3000,
        });
        assert.strictEqual(res.cpuServerPct, 11.1);
        assert.strictEqual(res.memServerPct, 33.3);
        assert.strictEqual(res.cpuUsedPct, 37);
        assert.strictEqual(res.memUsedPct, 33.3);
    });

    test("getServerProjects returns the percentages and hostMem fields", async () => {
        const gb = 1024 * 1024 * 1024;
        const { server } = await servers.createServer("alice", { name: "pct-box" });
        await R.knex("server")
            .where({ id: server.id })
            .update({
                facts: JSON.stringify({ cpu_count: 16, mem_total: 16 * gb }),
                snapshot: JSON.stringify([
                    {
                        kind: "systemd",
                        name: "fynix-api.service",
                        state: "running",
                        cpu_millicores: 320,
                        mem_bytes: 2 * gb,
                    },
                ]),
            });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });

        const nowSec = Math.floor(Date.now() / 1000);
        await R.knex("server_metric").insert([
            { server_id: server.id, scope: 0, res: 0, ts: nowSec, cpu: 1000, mem: 4 * gb, mem_total: 16 * gb, io_read: 0, io_write: 0 },
            { server_id: server.id, scope: proj.id, res: 0, ts: nowSec, cpu: 320, mem: 2 * gb, io_read: 0, io_write: 0 },
            { server_id: server.id, scope: -1, res: 0, ts: nowSec, cpu: 160, mem: 1 * gb, io_read: 0, io_write: 0 },
        ]);

        const reply = await metrics.getServerProjects("alice", server.id, nowSec);
        assert.strictEqual(reply.hostCpu, 1000);
        assert.strictEqual(reply.hostCpuCount, 16);
        assert.strictEqual(reply.hostMem, 4 * gb);
        assert.strictEqual(reply.hostMemTotal, 16 * gb);

        const p = reply.projects[0];
        assert.strictEqual(p.cpuServerPct, 2);
        assert.strictEqual(p.memServerPct, 12.5);
        assert.strictEqual(p.cpuUsedPct, 32);
        assert.strictEqual(p.memUsedPct, 50);

        assert.strictEqual(reply.unassigned.cpuServerPct, 1);
        assert.strictEqual(reply.unassigned.memServerPct, 6.3);
        assert.strictEqual(reply.unassigned.cpuUsedPct, 16);
        assert.strictEqual(reply.unassigned.memUsedPct, 25);

        const stacked = await metrics.getStacked("alice", server.id, { range: "1h", metric: "cpu" }, nowSec);
        assert.deepStrictEqual(stacked.capacity, { cpuMillicores: 16000, memBytes: 16 * gb });
    });

    test("workload rows carry the percentages", async () => {
        const gb = 1024 * 1024 * 1024;
        const { server } = await servers.createServer("alice", { name: "pct-work-box" });
        await R.knex("server")
            .where({ id: server.id })
            .update({
                facts: JSON.stringify({ cpu_count: 16, mem_total: 16 * gb }),
                snapshot: JSON.stringify([
                    {
                        kind: "systemd",
                        name: "fynix-api.service",
                        state: "running",
                        cpu_millicores: 320,
                        mem_bytes: 2 * gb,
                    },
                ]),
            });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });

        const nowSec = Math.floor(Date.now() / 1000);
        await R.knex("server_metric").insert([
            { server_id: server.id, scope: 0, res: 0, ts: nowSec, cpu: 1000, mem: 4 * gb, mem_total: 16 * gb, io_read: 0, io_write: 0 },
            { server_id: server.id, scope: proj.id, res: 0, ts: nowSec, cpu: 320, mem: 2 * gb, io_read: 0, io_write: 0 },
        ]);

        const evReply = await metrics.getServerProjectEvents("alice", server.id, proj.id, nowSec);
        assert.strictEqual(evReply.project.cpuServerPct, 2);
        assert.strictEqual(evReply.project.memServerPct, 12.5);
        assert.strictEqual(evReply.project.cpuUsedPct, 32);
        assert.strictEqual(evReply.project.memUsedPct, 50);

        assert.strictEqual(evReply.workloads[0].cpuServerPct, 2);
        assert.strictEqual(evReply.workloads[0].memServerPct, 12.5);
    });
});
