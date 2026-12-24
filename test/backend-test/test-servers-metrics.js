const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const projects = require("../../server/servers/projects");
const { createServerIngest } = require("../../server/servers/ingest");
const { parsePayload } = require("../../server/servers/payload");
const { LATEST_AGENT_VERSION } = require("../../server/servers/agent-version");
const metrics = require("../../server/servers/metrics");
const { serverSocketHandler } = require("../../server/socket-handlers/server-socket-handler");

const testDb = new TestDB("./data/test-servers-metrics");

/**
 * Create a minimal mock socket for testing serverSocketHandler.
 * @param {string} userID Authenticated user ID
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
    };
}

describe("server metrics queries and socket contract", () => {
    const started = [];
    const hooks = {
        startMonitor: async (userId, monitorId) => {
            started.push({ userId, monitorId });
        },
    };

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
    });

    after(async () => {
        await testDb.destroy();
    });

    test("pickResolution maps 24h to raw and 7d to five-minute", () => {
        assert.strictEqual(metrics.pickResolution("1h"), 0);
        assert.strictEqual(metrics.pickResolution("6h"), 0);
        assert.strictEqual(metrics.pickResolution("24h"), 0);
        assert.strictEqual(metrics.pickResolution("7d"), 1);
        assert.strictEqual(metrics.pickResolution("30d"), 1);
        assert.strictEqual(metrics.pickResolution("1y"), 2);
        assert.throws(() => metrics.pickResolution("2w"));
    });

    test("getSeries returns points ascending and only for the owner", async () => {
        const { server } = await servers.createServer("alice", { name: "series-box" }, hooks);
        const nowSec = Math.floor(Date.now() / 1000);
        const base = Math.floor(nowSec / 30) * 30 - 120;
        await R.knex("server_metric").insert([
            { server_id: server.id, scope: 0, res: 0, ts: base + 60, cpu: 300, mem: 3000, io_read: 1, io_write: 2 },
            {
                server_id: server.id,
                scope: 0,
                res: 0,
                ts: base,
                cpu: 100,
                mem: 1000,
                io_read: 1,
                io_write: 2,
                net_rx: null,
                net_tx: null,
                load1: 0.5,
                mem_total: 8000,
                swap_used: 0,
                disk_used: 500,
                disk_total: 1000,
            },
        ]);

        const res = await metrics.getSeries("alice", server.id, { scope: 0, range: "1h" }, nowSec);
        assert.strictEqual(res.resolution, 0);
        assert.strictEqual(res.points.length, 2);
        assert.strictEqual(res.points[0].ts, base);
        assert.strictEqual(res.points[1].ts, base + 60);
        assert.deepStrictEqual(Object.keys(res.points[0]).sort(), [
            "cpu",
            "diskTotal",
            "diskUsed",
            "ioRead",
            "ioWrite",
            "load1",
            "mem",
            "memTotal",
            "netRx",
            "netTx",
            "ts",
        ]);
        assert.strictEqual(res.points[0].netRx, null);
        assert.strictEqual(res.points[0].diskUsed, 500);
        assert.strictEqual(res.points[1].load1, null);

        await assert.rejects(() => metrics.getSeries("bob", server.id, { scope: 0, range: "1h" }, nowSec), {
            message: "Server not found",
        });
    });

    test("getStacked puts the 8th and later projects into Other", async () => {
        const { server } = await servers.createServer("alice", { name: "stacked-box" }, hooks);
        const nowSec = Math.floor(Date.now() / 1000);
        const ts = Math.floor(nowSec / 30) * 30 - 60;

        const projIds = [];
        for (let i = 1; i <= 9; i++) {
            const p = await projects.createProject(
                "alice",
                server.id,
                { name: `proj-${i}`, rules: [{ type: "unit", pattern: `p${i}-*` }] },
                hooks
            );
            projIds.push(p.id);
            await R.knex("server_metric").insert({
                server_id: server.id,
                scope: p.id,
                res: 0,
                ts,
                cpu: i * 100,
                mem: i * 1000,
                io_read: 0,
                io_write: 0,
            });
        }
        await R.knex("server_metric").insert([
            { server_id: server.id, scope: 0, res: 0, ts, cpu: 5000, mem: 50000, io_read: 0, io_write: 0 },
            { server_id: server.id, scope: -1, res: 0, ts, cpu: 500, mem: 5000, io_read: 0, io_write: 0 },
        ]);

        const stacked = await metrics.getStacked("alice", server.id, { range: "1h", metric: "cpu" }, nowSec);
        assert.strictEqual(stacked.resolution, 0);
        // 7 top projects + Other + Unassigned = 9 series
        assert.strictEqual(stacked.series.length, 9);
        assert.strictEqual(stacked.series[0].name, "proj-9");
        assert.strictEqual(stacked.series[6].name, "proj-3");
        const other = stacked.series.find((s) => s.name === "Other");
        assert.ok(other);
        assert.strictEqual(other.points[0].value, 100 + 200);
        const unassigned = stacked.series.find((s) => s.scope === -1);
        assert.ok(unassigned);
        assert.strictEqual(unassigned.name, "Unassigned");
        assert.strictEqual(unassigned.points[0].value, 500);
        assert.deepStrictEqual(stacked.host, [{ ts, value: 5000 }]);
    });

    test("getStacked series plus unassigned sums to host cpu within one millicore per point", async () => {
        const { server } = await servers.createServer("alice", { name: "sum-box" }, hooks);
        await projects.createProject(
            "alice",
            server.id,
            { name: "alpha", rules: [{ type: "unit", pattern: "alpha-*" }] },
            hooks
        );
        await projects.createProject(
            "alice",
            server.id,
            { name: "beta", rules: [{ type: "unit", pattern: "beta-*" }] },
            hooks
        );

        const nowSec = Math.floor(Date.now() / 1000);
        const ts1 = Math.floor(nowSec / 30) * 30 - 60;
        const ts2 = ts1 + 30;

        const ingest = createServerIngest();
        const serverRow = await R.knex("server").where({ id: server.id }).first();
        const parsed = parsePayload(
            {
                v: 1,
                agent_version: "0.1.0",
                sent_at: nowSec,
                facts: { hostname: "sum-box", os: "Ubuntu", kernel: "6.8", arch: "amd64", cpu_count: 4, mem_total: 8000 },
                samples: [
                    {
                        ts: ts1,
                        host: { cpu_millicores: 350, mem_used: 3500 },
                        workloads: [
                            { kind: "systemd", name: "alpha-1.service", state: "running", cpu_millicores: 100, mem_bytes: 1000 },
                            { kind: "systemd", name: "beta-1.service", state: "running", cpu_millicores: 200, mem_bytes: 2000 },
                            { kind: "systemd", name: "misc.service", state: "running", cpu_millicores: 50, mem_bytes: 500 },
                        ],
                    },
                    {
                        ts: ts2,
                        host: { cpu_millicores: 420, mem_used: 4200 },
                        workloads: [
                            { kind: "systemd", name: "alpha-1.service", state: "running", cpu_millicores: 120, mem_bytes: 1200 },
                            { kind: "systemd", name: "beta-1.service", state: "running", cpu_millicores: 250, mem_bytes: 2500 },
                            { kind: "systemd", name: "misc.service", state: "running", cpu_millicores: 50, mem_bytes: 500 },
                        ],
                    },
                ],
            },
            nowSec
        );
        ingest.accept(serverRow, parsed);
        await ingest.drain();

        const stacked = await metrics.getStacked("alice", server.id, { range: "1h", metric: "cpu" }, nowSec);
        assert.strictEqual(stacked.host.length, 2);
        for (let i = 0; i < stacked.host.length; i++) {
            const sum = stacked.series.reduce((acc, s) => acc + s.points[i].value, 0);
            assert.ok(Math.abs(sum - stacked.host[i].value) <= 1, `point ${i}: sum ${sum} vs host ${stacked.host[i].value}`);
        }
    });

    test("getFleet names the hottest project by its average over the last hour, or reports quiet", async () => {
        await R.knex("better_auth_user").insert({
            id: "carol",
            name: "carol",
            email: "carol@example.com",
            emailVerified: false,
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        const { server } = await servers.createServer("carol", { name: "carol-box" }, hooks);
        await R.knex("server")
            .where({ id: server.id })
            .update({ facts: JSON.stringify({ cpu_count: 1 }) });
        const steady = await projects.createProject(
            "carol",
            server.id,
            { name: "steady", rules: [{ type: "unit", pattern: "steady-*" }] },
            hooks
        );
        const spiky = await projects.createProject(
            "carol",
            server.id,
            { name: "spiky", rules: [{ type: "unit", pattern: "spiky-*" }] },
            hooks
        );
        const nowSec = Math.floor(Date.now() / 1000);
        const addCpu = (scope, secondsAgo, cpu) =>
            R.knex("server_metric").insert({ server_id: server.id, scope, res: 0, ts: nowSec - secondsAgo, cpu, mem: 0 });

        let { totals } = await metrics.getFleet("carol", nowSec);
        assert.strictEqual(totals.hottest, null);
        assert.strictEqual(totals.quiet, false, "no readings is not the same as quiet");

        await addCpu(steady.id, 7200, 900);
        ({ totals } = await metrics.getFleet("carol", nowSec));
        assert.strictEqual(totals.hottest, null);
        assert.strictEqual(totals.quiet, false, "readings older than an hour do not count");

        await addCpu(steady.id, 1800, 90);
        await addCpu(steady.id, 60, 90);
        ({ totals } = await metrics.getFleet("carol", nowSec));
        assert.strictEqual(totals.hottest, null);
        assert.strictEqual(totals.quiet, true);

        await addCpu(steady.id, 30, 420);
        await addCpu(spiky.id, 1800, 0);
        await addCpu(spiky.id, 1700, 0);
        await addCpu(spiky.id, 30, 450);
        ({ totals } = await metrics.getFleet("carol", nowSec));
        assert.strictEqual(totals.hottest.projectId, steady.id, "the latest reading alone would pick spiky");
        assert.strictEqual(totals.hottest.cpuPercent, 20);
        assert.strictEqual(totals.quiet, false);
    });

    test("getFleet marks a server down when silent and handles never-reported servers", async () => {
        const { server: neverReported } = await servers.createServer("alice", { name: "never-box" }, hooks);
        const { server: silentSrv } = await servers.createServer("alice", { name: "silent-box" }, hooks);
        const { server: liveSrv } = await servers.createServer("alice", { name: "live-box" }, hooks);

        const pDown = await projects.createProject(
            "alice",
            liveSrv.id,
            { name: "down-proj", rules: [{ type: "unit", pattern: "down-*" }] },
            hooks
        );
        const pUp = await projects.createProject(
            "alice",
            liveSrv.id,
            { name: "hot-proj", rules: [{ type: "unit", pattern: "hot-*" }] },
            hooks
        );

        const nowSec = Math.floor(Date.now() / 1000);
        const ingest = createServerIngest();
        await ingest.accept(
            await R.knex("server").where({ id: silentSrv.id }).first(),
            parsePayload(
                {
                    v: 1,
                    agent_version: "0.1.0",
                    sent_at: nowSec - 180,
                    facts: { hostname: "silent", cpu_count: 2, mem_total: 4000 },
                    samples: [
                        {
                            ts: nowSec - 180,
                            host: { cpu_millicores: 1000, mem_used: 2000, disk: [{ mount: "/", used: 500, total: 1000 }] },
                            workloads: [],
                        },
                    ],
                },
                nowSec
            )
        );
        await ingest.drain();

        await ingest.accept(
            await R.knex("server").where({ id: liveSrv.id }).first(),
            parsePayload(
                {
                    v: 1,
                    agent_version: "0.1.0",
                    sent_at: nowSec - 10,
                    facts: { hostname: "live", cpu_count: 4, mem_total: 10000 },
                    samples: [
                        {
                            ts: nowSec - 10,
                            host: { cpu_millicores: 2000, load1: 6, mem_used: 5000, disk: [{ mount: "/", used: 250, total: 1000 }] },
                            workloads: [
                                { kind: "systemd", name: "hot-api.service", state: "running", cpu_millicores: 1600, mem_bytes: 3000 },
                                { kind: "systemd", name: "down-api.service", state: "failed", cpu_millicores: 0, mem_bytes: 0 },
                            ],
                        },
                    ],
                    software: [{ name: "nginx", version: "1.24.0", source: "binary" }],
                },
                nowSec
            )
        );
        await ingest.drain();

        const fleet = await metrics.getFleet("alice", nowSec);
        const neverItem = fleet.servers.find((s) => s.id === neverReported.id);
        assert.strictEqual(neverItem.status, "unknown");
        assert.strictEqual(neverItem.lastSeen, null);
        assert.strictEqual(neverItem.cpuPercent, null);
        assert.strictEqual(neverItem.memPercent, null);
        assert.strictEqual(neverItem.diskPercent, null);
        assert.strictEqual(neverItem.loadPercent, null);
        assert.strictEqual(neverItem.cpuSpark.length, 48);
        assert.strictEqual(neverItem.memSpark.length, 48);

        const silentItem = fleet.servers.find((s) => s.id === silentSrv.id);
        assert.strictEqual(silentItem.status, "down");
        assert.strictEqual(typeof silentItem.lastSeen, "number");
        // A silent agent leaves an old sample, which is not the load now
        assert.strictEqual(silentItem.loadPercent, null);

        const liveItem = fleet.servers.find((s) => s.id === liveSrv.id);
        assert.strictEqual(liveItem.status, "up");
        assert.strictEqual(liveItem.cpuPercent, 50);
        // 6 on 4 cores: over 100 means work is waiting
        assert.strictEqual(liveItem.loadPercent, 150);
        assert.strictEqual(liveItem.memPercent, 50);
        assert.strictEqual(liveItem.diskPercent, 25);
        assert.strictEqual(liveItem.projects.find((p) => p.id === pDown.id).status, "down");
        assert.strictEqual(liveItem.projects.find((p) => p.id === pUp.id).status, "up");

        assert.ok(fleet.totals.projectsDown >= 1);
        assert.strictEqual(fleet.totals.hottest.projectId, pUp.id);
        assert.strictEqual(fleet.totals.hottest.cpuPercent, 40);

        // Verify getServer shape
        const detail = await metrics.getServerDetail("alice", liveSrv.id, nowSec);
        assert.strictEqual(detail.latestAgentVersion, LATEST_AGENT_VERSION);
        assert.strictEqual(detail.facts.cpu_count, 4);
        assert.deepStrictEqual(detail.software, [{ name: "nginx", version: "1.24.0", source: "binary" }]);
        assert.strictEqual(typeof detail.lastSeen, "number");

        // Verify getServerProjects shape
        const projsReply = await metrics.getServerProjects("alice", liveSrv.id, nowSec);
        assert.strictEqual(projsReply.hostCpu, 2000);
        assert.strictEqual(projsReply.hostCpuCount, 4);
        assert.strictEqual(projsReply.unassigned.workloadCount, 0);
        assert.strictEqual(projsReply.unassigned.spark.length, 48);
        const hotRow = projsReply.projects.find((p) => p.id === pUp.id);
        assert.strictEqual(hotRow.cpu, 1600);
        assert.strictEqual(hotRow.mem, 3000);
        assert.strictEqual(hotRow.spark.length, 48);
        assert.strictEqual(hotRow.errorProjectName, null);

        // Verify getServerProjectEvents shape
        const evReply = await metrics.getServerProjectEvents("alice", liveSrv.id, pUp.id, nowSec);
        assert.strictEqual(evReply.project.id, pUp.id);
        assert.strictEqual(typeof evReply.project.since, "number");
        assert.ok(evReply.events.length >= 1);
        assert.strictEqual(evReply.workloads[0].key, "systemd:hot-api.service");
        assert.strictEqual(evReply.workloads[0].required, true);
    });

    test("previewServerRules returns the matched workload names and count without saving", async () => {
        const { server } = await servers.createServer("alice", { name: "preview-box" }, hooks);
        await R.knex("server")
            .where({ id: server.id })
            .update({
                snapshot: JSON.stringify([
                    { kind: "systemd", name: "fynix-api.service", state: "running", labels: {} },
                    { kind: "systemd", name: "fynix-web.service", state: "running", labels: {} },
                    { kind: "systemd", name: "cron.service", state: "running", labels: {} },
                ]),
            });

        const preview = await metrics.previewServerRules("alice", server.id, [{ type: "unit", pattern: "fynix-*" }]);
        assert.strictEqual(preview.count, 2);
        assert.deepStrictEqual(preview.names, ["fynix-api.service", "fynix-web.service"]);

        const saved = await projects.listProjects("alice", server.id);
        assert.strictEqual(saved.length, 0);
    });

    test("socket handler enforces auth, owner scoping, and exact reply shapes for reads and writes", async () => {
        const aliceSocket = makeSocket("alice");
        const bobSocket = makeSocket("bob");
        serverSocketHandler(aliceSocket, { startMonitor: hooks.startMonitor });
        serverSocketHandler(bobSocket, { startMonitor: hooks.startMonitor });

        // Unauthenticated socket rejected
        const anonSocket = makeSocket(undefined);
        serverSocketHandler(anonSocket, { startMonitor: hooks.startMonitor });
        const unauthRes = await anonSocket.call("getFleet");
        assert.strictEqual(unauthRes.ok, false);

        // addServer -> { ok: true, server: { id, name }, token }
        const added = await aliceSocket.call("addServer", { name: "sock-box" });
        assert.strictEqual(added.ok, true);
        assert.deepStrictEqual(Object.keys(added.server).sort(), ["id", "name"]);
        assert.match(added.token, /^sbs_/);

        // saveServerProject (create) -> { ok: true, project: { id } }
        const savedProj = await aliceSocket.call("saveServerProject", added.server.id, {
            name: "app",
            rules: [{ type: "unit", pattern: "app-*" }],
        });
        assert.strictEqual(savedProj.ok, true);
        assert.deepStrictEqual(Object.keys(savedProj.project), ["id"]);

        // bob cannot access alice's server via socket
        const bobGet = await bobSocket.call("getServer", added.server.id);
        assert.strictEqual(bobGet.ok, false);
        assert.strictEqual(bobGet.msg, "Server not found");

        // suggestServerProjects, reorderServerProjects, retireServerWorkload, renameServer, rotateServerToken, deleteServerProject, deleteServer
        const sugg = await aliceSocket.call("suggestServerProjects", added.server.id);
        assert.strictEqual(sugg.ok, true);
        assert.ok(Array.isArray(sugg.suggestions));

        const reordered = await aliceSocket.call("reorderServerProjects", added.server.id, [savedProj.project.id]);
        assert.strictEqual(reordered.ok, true);

        const retired = await aliceSocket.call("retireServerWorkload", added.server.id, "systemd:app-1.service");
        assert.strictEqual(retired.ok, true);

        const renamed = await aliceSocket.call("renameServer", added.server.id, "sock-box-2");
        assert.strictEqual(renamed.ok, true);

        const rotated = await aliceSocket.call("rotateServerToken", added.server.id);
        assert.strictEqual(rotated.ok, true);
        assert.match(rotated.token, /^sbs_/);

        const delProj = await aliceSocket.call("deleteServerProject", added.server.id, savedProj.project.id);
        assert.strictEqual(delProj.ok, true);

        const delSrv = await aliceSocket.call("deleteServer", added.server.id);
        assert.strictEqual(delSrv.ok, true);
    });

    test("verifies memory stacked, project/unassigned series, linked error project, and retired workloads", async () => {
        const { server } = await servers.createServer("alice", { name: "edge-box" }, hooks);
        const [errProjId] = await R.knex("error_project").insert({
            user_id: "alice",
            name: "Edge Errors",
            slug: "edge-errors",
            public_key: "pubkey12345678901234567890123456",
        });

        const proj = await projects.createProject(
            "alice",
            server.id,
            { name: "edge", rules: [{ type: "unit", pattern: "edge-*" }], errorProjectId: errProjId },
            hooks
        );

        const nowSec = Math.floor(Date.now() / 1000);
        const ts1 = Math.floor(nowSec / 30) * 30 - 60;
        const ts2 = ts1 + 30;
        const ingest = createServerIngest();

        await ingest.accept(
            await R.knex("server").where({ id: server.id }).first(),
            parsePayload(
                {
                    v: 1,
                    agent_version: "0.1.0",
                    sent_at: ts1,
                    facts: { hostname: "edge-box", cpu_count: 2, mem_total: 4000 },
                    samples: [
                        {
                            ts: ts1,
                            host: { cpu_millicores: 300, mem_used: 3000 },
                            workloads: [
                                { kind: "systemd", name: "edge-api.service", state: "running", cpu_millicores: 200, mem_bytes: 2000 },
                                { kind: "systemd", name: "edge-worker.service", state: "running", cpu_millicores: 50, mem_bytes: 500 },
                                { kind: "systemd", name: "cron.service", state: "running", cpu_millicores: 50, mem_bytes: 500 },
                            ],
                        },
                    ],
                },
                nowSec
            )
        );
        await ingest.drain();

        // Second sample omits edge-worker.service (missing)
        await ingest.accept(
            await R.knex("server").where({ id: server.id }).first(),
            parsePayload(
                {
                    v: 1,
                    agent_version: "0.1.0",
                    sent_at: ts2,
                    samples: [
                        {
                            ts: ts2,
                            host: { cpu_millicores: 250, mem_used: 2500 },
                            workloads: [
                                { kind: "systemd", name: "edge-api.service", state: "running", cpu_millicores: 200, mem_bytes: 2000 },
                                { kind: "systemd", name: "cron.service", state: "running", cpu_millicores: 50, mem_bytes: 500 },
                            ],
                        },
                    ],
                },
                nowSec
            )
        );
        await ingest.drain();

        // Stacked mem
        const memStacked = await metrics.getStacked("alice", server.id, { range: "1h", metric: "mem" }, nowSec);
        assert.strictEqual(memStacked.host[1].value, 2500);
        const edgeSeries = memStacked.series.find((s) => s.scope === proj.id);
        assert.strictEqual(edgeSeries.points[0].value, 2500);
        assert.strictEqual(edgeSeries.points[1].value, 2000);

        // Series for unassigned (-1) and project scope
        const unassSeries = await metrics.getSeries("alice", server.id, { scope: -1, range: "1h" }, nowSec);
        assert.strictEqual(unassSeries.points.length, 2);
        assert.strictEqual(unassSeries.points[0].mem, 500);

        const projSeries = await metrics.getSeries("alice", server.id, { scope: proj.id, range: "1h" }, nowSec);
        assert.strictEqual(projSeries.points[0].cpu, 250);

        // Before retiring, project is down and missing edge-worker appears in workloads with required: true
        const evBefore = await metrics.getServerProjectEvents("alice", server.id, proj.id, nowSec);
        assert.strictEqual(evBefore.project.status, "down");
        assert.strictEqual(evBefore.project.errorProjectId, errProjId);
        assert.strictEqual(evBefore.project.errorProjectName, "Edge Errors");
        const missingWorker = evBefore.workloads.find((w) => w.key === "systemd:edge-worker.service");
        assert.ok(missingWorker);
        assert.strictEqual(missingWorker.required, true);
        assert.strictEqual(missingWorker.state, "stopped");

        // Retire edge-worker and verify project becomes up
        await projects.retireWorkload("alice", server.id, "systemd:edge-worker.service");
        const evAfter = await metrics.getServerProjectEvents("alice", server.id, proj.id, nowSec);
        assert.strictEqual(evAfter.project.status, "up");

        // Socket read endpoints return expected shapes
        const aliceSocket = makeSocket("alice");
        serverSocketHandler(aliceSocket, { startMonitor: hooks.startMonitor });

        const sFleet = await aliceSocket.call("getFleet");
        assert.strictEqual(sFleet.ok, true);
        assert.ok(Array.isArray(sFleet.servers));
        assert.ok("totals" in sFleet);

        const sDetail = await aliceSocket.call("getServer", server.id);
        assert.strictEqual(sDetail.ok, true);
        assert.strictEqual(sDetail.server.id, server.id);

        const sSeries = await aliceSocket.call("getServerSeries", server.id, { scope: 0, range: "1h" });
        assert.strictEqual(sSeries.ok, true);
        assert.strictEqual(sSeries.resolution, 0);

        const sStacked = await aliceSocket.call("getServerStacked", server.id, { range: "1h", metric: "mem" });
        assert.strictEqual(sStacked.ok, true);
        assert.ok(Array.isArray(sStacked.series));

        const sProjects = await aliceSocket.call("getServerProjects", server.id);
        assert.strictEqual(sProjects.ok, true);
        assert.strictEqual(sProjects.projects[0].errorProjectName, "Edge Errors");

        const sEvents = await aliceSocket.call("getServerProjectEvents", server.id, proj.id);
        assert.strictEqual(sEvents.ok, true);
        assert.strictEqual(sEvents.project.id, proj.id);

        const sPreview = await aliceSocket.call("previewServerRules", server.id, [{ type: "unit", pattern: "edge-*" }]);
        assert.strictEqual(sPreview.ok, true);
        assert.strictEqual(sPreview.count, 1);

        const sUpdated = await aliceSocket.call("saveServerProject", server.id, {
            id: proj.id,
            name: "edge-renamed",
            rules: [{ type: "unit", pattern: "edge-*" }],
            errorProjectId: errProjId,
        });
        assert.strictEqual(sUpdated.ok, true);
        assert.strictEqual(sUpdated.project.id, proj.id);
    });
});
