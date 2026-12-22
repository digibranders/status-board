const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const projects = require("../../server/servers/projects");
const apps = require("../../server/servers/apps");
const matching = require("../../server/servers/matching");
const metrics = require("../../server/servers/metrics");
const { applyServerProjects, resolveIconUrl } = require("../../extra/seed/apply-server-projects");
const seedLayout = require("../../extra/seed/server-projects.json");
const seedIcons = require("../../extra/seed/icons.json");
const { createServerIngest } = require("../../server/servers/ingest");
const { serverSocketHandler } = require("../../server/socket-handlers/server-socket-handler");
const { appScope, isAppScope } = require("../../server/servers/scope");
const appsMigration = require("../../db/knex_migrations/2026-12-22-0000-server-apps");

const testDb = new TestDB("./data/test-servers-apps");

describe("apps inside server projects", () => {
    const ingest = createServerIngest();

    /**
     * Ingest one sample synchronously for a server.
     * @param {object} serverRow Server DB row
     * @param {number} ts Timestamp in seconds
     * @param {object[]} workloads Workloads list
     * @param {number} hostCpu Host CPU millicores
     * @returns {Promise<void>}
     */
    async function ingestSample(serverRow, ts, workloads, hostCpu = 1000) {
        const accepted = ingest.accept(serverRow, {
            v: 1,
            agent_version: "0.1.0",
            sent_at: ts,
            facts: { cpu_count: 4, mem_total: 16 * 1024 * 1024 * 1024 },
            samples: [
                {
                    ts,
                    host: {
                        cpu_millicores: hostCpu,
                        load1: 0.2,
                        mem_used: 2000,
                        swap_used: 0,
                        disk: [{ mount: "/", used: 1000, total: 5000 }],
                        io_read_bps: 10,
                        io_write_bps: 20,
                        net_rx_bps: 30,
                        net_tx_bps: 40,
                    },
                    workloads,
                    logs: [],
                },
            ],
            software: [],
        });
        assert.strictEqual(accepted, true);
        await ingest.drain();
    }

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

    test("assignApps puts fynix-leads in the Leads app", () => {
        assert.strictEqual(appScope(1), -3);
        assert.strictEqual(isAppScope(-3), true);
        assert.strictEqual(isAppScope(-2), false);
        assert.strictEqual(isAppScope(-1), false);
        assert.strictEqual(isAppScope(0), false);

        const mapped = matching.assignApps(
            [{ kind: "systemd", name: "fynix-leads.service", state: "running", labels: {} }],
            [
                {
                    id: 10,
                    priority: 1,
                    rules: [{ type: "unit", pattern: "fynix-*" }],
                    apps: [
                        { id: 1, priority: 1, rules: [{ type: "unit", pattern: "fynix-api.service" }] },
                        { id: 2, priority: 2, rules: [{ type: "unit", pattern: "fynix-leads.service" }] },
                    ],
                },
            ]
        );
        assert.deepStrictEqual(mapped.get("systemd:fynix-leads.service"), { projectId: 10, appId: 2 });
    });

    test("a workload matching only an app rule still belongs to that project", () => {
        const mapped = matching.assignApps(
            [{ kind: "systemd", name: "livekit.service", state: "running", labels: {} }],
            [
                {
                    id: 10,
                    priority: 1,
                    rules: [{ type: "unit", pattern: "firstfold-*" }],
                    apps: [
                        { id: 5, priority: 1, rules: [{ type: "unit", pattern: "livekit.service" }] },
                    ],
                },
            ]
        );
        assert.deepStrictEqual(mapped.get("systemd:livekit.service"), { projectId: 10, appId: 5 });
    });

    test("unmatched project workload has appId null", () => {
        const mapped = matching.assignApps(
            [{ kind: "systemd", name: "fynix-cron.service", state: "running", labels: {} }],
            [
                {
                    id: 10,
                    priority: 1,
                    rules: [{ type: "unit", pattern: "fynix-*" }],
                    apps: [
                        { id: 1, priority: 1, rules: [{ type: "unit", pattern: "fynix-api.service" }] },
                    ],
                },
            ]
        );
        assert.deepStrictEqual(mapped.get("systemd:fynix-cron.service"), { projectId: 10, appId: null });
    });

    test("project and host sums do not include app scope rows", async () => {
        const { server } = await servers.createServer("alice", { name: "sum-box" });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });
        const api = await apps.saveApp("alice", server.id, proj.id, {
            name: "Api",
            rules: [{ type: "unit", pattern: "fynix-api.service" }],
        });
        const leads = await apps.saveApp("alice", server.id, proj.id, {
            name: "Leads",
            rules: [{ type: "unit", pattern: "fynix-leads.service" }],
        });

        const nowSec = Math.floor(Date.now() / 1000) - 60;
        const freshSrv = await R.knex("server").where({ id: server.id }).first();
        await ingestSample(
            freshSrv,
            nowSec,
            [
                { kind: "systemd", name: "fynix-api.service", state: "running", cpu_millicores: 100, mem_bytes: 500 },
                { kind: "systemd", name: "fynix-leads.service", state: "running", cpu_millicores: 200, mem_bytes: 700 },
                { kind: "systemd", name: "fynix-misc.service", state: "running", cpu_millicores: 50, mem_bytes: 100 },
                { kind: "systemd", name: "sshd.service", state: "running", cpu_millicores: 30, mem_bytes: 200 },
            ],
            1000
        );

        const bucket = Math.floor(nowSec / 30) * 30;
        const hostRow = await R.knex("server_metric").where({ server_id: server.id, scope: 0, ts: bucket }).first();
        const projRow = await R.knex("server_metric").where({ server_id: server.id, scope: proj.id, ts: bucket }).first();
        const unassRow = await R.knex("server_metric").where({ server_id: server.id, scope: -1, ts: bucket }).first();
        const apiRow = await R.knex("server_metric").where({ server_id: server.id, scope: appScope(api.id), ts: bucket }).first();
        const leadsRow = await R.knex("server_metric").where({ server_id: server.id, scope: appScope(leads.id), ts: bucket }).first();

        assert.strictEqual(hostRow.cpu, 1000);
        assert.strictEqual(projRow.cpu, 350);
        assert.strictEqual(projRow.mem, 1300);
        assert.strictEqual(unassRow.cpu, 30);
        assert.strictEqual(apiRow.cpu, 100);
        assert.strictEqual(leadsRow.cpu, 200);
    });

    test("ingest writes app scope rows and project rows that equal the sum of apps plus Other", async () => {
        const { server } = await servers.createServer("alice", { name: "ingest-apps-box" });
        const proj = await projects.createProject("alice", server.id, {
            name: "Firstfold",
            rules: [{ type: "unit", pattern: "firstfold-*" }],
        });
        const app1 = await apps.saveApp("alice", server.id, proj.id, {
            name: "App",
            rules: [{ type: "unit", pattern: "firstfold-app*" }],
        });
        const nowSec = Math.floor(Date.now() / 1000) - 30;
        const srv = await R.knex("server").where({ id: server.id }).first();
        await ingestSample(srv, nowSec, [
            { kind: "systemd", name: "firstfold-app.service", state: "running", cpu_millicores: 120, mem_bytes: 300 },
            { kind: "systemd", name: "firstfold-admin.service", state: "running", cpu_millicores: 80, mem_bytes: 200 },
        ]);

        const bucket = Math.floor(nowSec / 30) * 30;
        const appRow = await R.knex("server_metric").where({ server_id: server.id, scope: appScope(app1.id), ts: bucket }).first();
        const projRow = await R.knex("server_metric").where({ server_id: server.id, scope: proj.id, ts: bucket }).first();
        assert.strictEqual(appRow.cpu, 120);
        assert.strictEqual(appRow.mem, 300);
        assert.strictEqual(projRow.cpu, 200);
        assert.strictEqual(projRow.mem, 500);
    });

    test("a down app makes the project down and the reason names the app", async () => {
        const { server } = await servers.createServer("alice", { name: "one-down-box" });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });
        await apps.saveApp("alice", server.id, proj.id, {
            name: "Api",
            rules: [{ type: "unit", pattern: "fynix-api.service" }],
        });
        await apps.saveApp("alice", server.id, proj.id, {
            name: "Leads",
            rules: [{ type: "unit", pattern: "fynix-leads.service" }],
        });

        const nowSec = Math.floor(Date.now() / 1000) - 30;
        const srv = await R.knex("server").where({ id: server.id }).first();
        await ingestSample(srv, nowSec, [
            { kind: "systemd", name: "fynix-api.service", state: "running", cpu_millicores: 50, mem_bytes: 100 },
            { kind: "systemd", name: "fynix-leads.service", state: "failed", cpu_millicores: 0, mem_bytes: 0 },
        ]);

        const fleet = await metrics.getFleet("alice", nowSec);
        const fProj = fleet.servers.find((s) => s.id === server.id).projects[0];
        assert.strictEqual(fProj.status, "down");
        assert.match(fProj.reason, /^Leads:/);
        assert.match(fProj.reason, /fynix-leads\.service/);
    });

    test("two down apps give the N apps need attention reason", async () => {
        const { server } = await servers.createServer("alice", { name: "two-down-box" });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });
        await apps.saveApp("alice", server.id, proj.id, {
            name: "Admin",
            rules: [{ type: "unit", pattern: "fynix-admin.service" }],
        });
        await apps.saveApp("alice", server.id, proj.id, {
            name: "Leads",
            rules: [{ type: "unit", pattern: "fynix-leads.service" }],
        });

        const nowSec = Math.floor(Date.now() / 1000) - 30;
        const srv = await R.knex("server").where({ id: server.id }).first();
        await ingestSample(srv, nowSec, [
            { kind: "systemd", name: "fynix-admin.service", state: "failed", cpu_millicores: 0, mem_bytes: 0 },
            { kind: "systemd", name: "fynix-leads.service", state: "stopped", cpu_millicores: 0, mem_bytes: 0 },
        ]);

        const fleet = await metrics.getFleet("alice", nowSec);
        const fProj = fleet.servers.find((s) => s.id === server.id).projects[0];
        assert.strictEqual(fProj.status, "down");
        assert.strictEqual(fProj.reason, "2 apps need attention: Admin, Leads");
    });

    test("restart events carry app_id", async () => {
        const { server } = await servers.createServer("alice", { name: "restart-app-box" });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });
        const leads = await apps.saveApp("alice", server.id, proj.id, {
            name: "Leads",
            rules: [{ type: "unit", pattern: "fynix-leads.service" }],
        });

        const ts1 = Math.floor(Date.now() / 1000) - 60;
        let srv = await R.knex("server").where({ id: server.id }).first();
        await ingestSample(srv, ts1, [
            { kind: "systemd", name: "fynix-leads.service", state: "running", restarts: 1, cpu_millicores: 10, mem_bytes: 100 },
        ]);

        srv = await R.knex("server").where({ id: server.id }).first();
        await ingestSample(srv, ts1 + 30, [
            { kind: "systemd", name: "fynix-leads.service", state: "running", restarts: 2, cpu_millicores: 10, mem_bytes: 100 },
        ]);

        const ev = await R.knex("server_event")
            .where({ server_id: server.id, kind: "restart" })
            .first();
        assert.ok(ev);
        assert.strictEqual(ev.project_id, proj.id);
        assert.strictEqual(ev.app_id, leads.id);
    });

    test("another user cannot read or save apps on someone else's server or project", async () => {
        const { server } = await servers.createServer("alice", { name: "auth-app-box" });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });
        const app = await apps.saveApp("alice", server.id, proj.id, {
            name: "Api",
            url: "https://api.fynix.digital",
            rules: [{ type: "unit", pattern: "fynix-api.service" }],
        });

        await assert.rejects(() => apps.listApps("bob", server.id, proj.id), { message: "Server not found" });
        await assert.rejects(
            () => apps.saveApp("bob", server.id, proj.id, { name: "Steal", rules: [{ type: "unit", pattern: "*" }] }),
            { message: "Server not found" }
        );
        await assert.rejects(() => apps.deleteApp("bob", server.id, proj.id, app.id), { message: "Server not found" });
        await assert.rejects(() => apps.reorderApps("bob", server.id, proj.id, [app.id]), { message: "Server not found" });
    });

    test("deleting an app removes its metric rows and a new app with the same id starts empty", async () => {
        const { server } = await servers.createServer("alice", { name: "del-app-box" });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });
        const app = await apps.saveApp("alice", server.id, proj.id, {
            name: "TempApp",
            rules: [{ type: "unit", pattern: "fynix-temp.service" }],
        });
        const oldId = app.id;
        await R.knex("server_metric").insert({
            server_id: server.id,
            scope: appScope(oldId),
            res: 0,
            ts: 1700000000,
            cpu: 500,
            mem: 1000,
            io_read: 0,
            io_write: 0,
        });

        await apps.deleteApp("alice", server.id, proj.id, oldId);
        const remaining = await R.knex("server_metric")
            .where({ server_id: server.id, scope: appScope(oldId) })
            .select();
        assert.strictEqual(remaining.length, 0);
    });

    test("deleting a project removes project and app metric rows", async () => {
        const { server } = await servers.createServer("alice", { name: "del-proj-apps-box" });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });
        const app = await apps.saveApp("alice", server.id, proj.id, {
            name: "Api",
            rules: [{ type: "unit", pattern: "fynix-api.service" }],
        });

        await R.knex("server_metric").insert([
            { server_id: server.id, scope: proj.id, res: 0, ts: 1700000000, cpu: 300, mem: 600, io_read: 0, io_write: 0 },
            { server_id: server.id, scope: appScope(app.id), res: 0, ts: 1700000000, cpu: 200, mem: 400, io_read: 0, io_write: 0 },
        ]);

        await projects.deleteProject("alice", server.id, proj.id);

        const projMetrics = await R.knex("server_metric").where({ server_id: server.id, scope: proj.id }).select();
        const appMetrics = await R.knex("server_metric").where({ server_id: server.id, scope: appScope(app.id) }).select();
        assert.strictEqual(projMetrics.length, 0);
        assert.strictEqual(appMetrics.length, 0);
    });

    test("empty project rules are rejected without apps", async () => {
        const { server } = await servers.createServer("alice", { name: "empty-rules-box" });
        await assert.rejects(
            () => projects.createProject("alice", server.id, { name: "Empty", rules: [] }),
            { message: "Rules must not be empty" }
        );

        const proj = await projects.createProject("alice", server.id, {
            name: "HasApps",
            rules: [{ type: "unit", pattern: "tmp-*" }],
        });
        const app = await apps.saveApp("alice", server.id, proj.id, {
            name: "OnlyApp",
            rules: [{ type: "unit", pattern: "only-*" }],
        });
        const saved = await projects.saveProject("alice", server.id, {
            id: proj.id,
            name: "HasApps",
            rules: [],
        });
        assert.deepStrictEqual(saved.rules, []);

        await assert.rejects(
            () => apps.deleteApp("alice", server.id, proj.id, app.id),
            { message: "Add rules to the project first" }
        );
    });

    test("migration up and down", async () => {
        await appsMigration.down(R.knex);
        assert.strictEqual(await R.knex.schema.hasTable("server_app"), false);
        assert.strictEqual(await R.knex.schema.hasColumn("server_event", "app_id"), false);

        await appsMigration.up(R.knex);
        assert.strictEqual(await R.knex.schema.hasTable("server_app"), true);
        assert.strictEqual(await R.knex.schema.hasColumn("server_event", "app_id"), true);
    });

    test("getServerProjects returns apps and other with percentages and other equals project total minus apps", async () => {
        const { server } = await servers.createServer("alice", { name: "proj-apps-box" });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });
        const api = await apps.saveApp("alice", server.id, proj.id, {
            name: "Api",
            url: "https://api.fynix.digital",
            rules: [{ type: "unit", pattern: "fynix-api.service" }],
        });
        const leads = await apps.saveApp("alice", server.id, proj.id, {
            name: "Leads",
            rules: [{ type: "unit", pattern: "fynix-leads.service" }],
        });

        const ts = Math.floor(Date.now() / 1000) - 30;
        const srv = await R.knex("server").where({ id: server.id }).first();
        // cpu_count=4 => 4000 millicores total, mem_total=16GiB, hostCpu=1000, hostMem=2000
        await ingestSample(
            srv,
            ts,
            [
                { kind: "systemd", name: "fynix-api.service", state: "running", cpu_millicores: 200, mem_bytes: 400 },
                { kind: "systemd", name: "fynix-leads.service", state: "running", cpu_millicores: 120, mem_bytes: 300 },
                { kind: "systemd", name: "fynix-misc.service", state: "running", cpu_millicores: 80, mem_bytes: 100 },
            ],
            1000
        );

        const res = await metrics.getServerProjects("alice", server.id, ts + 5);
        const fynix = res.projects.find((p) => p.id === proj.id);
        assert.strictEqual(fynix.appCount, 2);
        assert.strictEqual(fynix.apps.length, 2);

        const apiRes = fynix.apps.find((a) => a.id === api.id);
        const leadsRes = fynix.apps.find((a) => a.id === leads.id);
        assert.strictEqual(apiRes.url, "https://api.fynix.digital");
        assert.strictEqual(apiRes.cpu, 200);
        assert.strictEqual(apiRes.mem, 400);
        assert.strictEqual(apiRes.cpuServerPct, 5);
        assert.strictEqual(apiRes.cpuUsedPct, 20);
        assert.strictEqual(apiRes.workloadCount, 1);
        assert.strictEqual(apiRes.instanceCount, 1);
        assert.strictEqual(apiRes.spark.length, 48);
        assert.strictEqual(leadsRes.url, null);

        // other = project total (400 cpu, 800 mem) - apps (320 cpu, 700 mem)
        assert.ok(fynix.other);
        assert.strictEqual(fynix.other.cpu, fynix.cpu - (apiRes.cpu + leadsRes.cpu));
        assert.strictEqual(fynix.other.mem, fynix.mem - (apiRes.mem + leadsRes.mem));
        assert.strictEqual(fynix.other.cpu, 80);
        assert.strictEqual(fynix.other.mem, 100);
        assert.strictEqual(fynix.other.cpuServerPct, 2);
        assert.strictEqual(fynix.other.workloadCount, 1);

        // getServerProjectEvents also carries apps, other, appId on events and workloads
        const detail = await metrics.getServerProjectEvents("alice", server.id, proj.id, ts + 5);
        assert.strictEqual(detail.apps.length, 2);
        assert.strictEqual(detail.other.cpu, 80);
        const leadsWl = detail.workloads.find((w) => w.name === "fynix-leads.service");
        assert.strictEqual(leadsWl.appId, leads.id);
        const miscWl = detail.workloads.find((w) => w.name === "fynix-misc.service");
        assert.strictEqual(miscWl.appId, null);
    });

    test("getServerStacked by app returns apps plus Other (-2) and project total as host; by project ignores app scopes", async () => {
        const { server } = await servers.createServer("alice", { name: "stacked-apps-box" });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });
        const api = await apps.saveApp("alice", server.id, proj.id, {
            name: "Api",
            rules: [{ type: "unit", pattern: "fynix-api.service" }],
        });
        const leads = await apps.saveApp("alice", server.id, proj.id, {
            name: "Leads",
            rules: [{ type: "unit", pattern: "fynix-leads.service" }],
        });

        const ts = Math.floor(Date.now() / 1000) - 30;
        const srv = await R.knex("server").where({ id: server.id }).first();
        await ingestSample(
            srv,
            ts,
            [
                { kind: "systemd", name: "fynix-api.service", state: "running", cpu_millicores: 200, mem_bytes: 400 },
                { kind: "systemd", name: "fynix-leads.service", state: "running", cpu_millicores: 150, mem_bytes: 300 },
                { kind: "systemd", name: "fynix-misc.service", state: "running", cpu_millicores: 50, mem_bytes: 100 },
            ],
            900
        );

        const byApp = await metrics.getStacked("alice", server.id, { range: "24h", metric: "cpu", by: "app", projectId: proj.id }, ts + 5);
        assert.strictEqual(byApp.host[0].value, 400);
        const sApi = byApp.series.find((s) => s.scope === appScope(api.id));
        const sLeads = byApp.series.find((s) => s.scope === appScope(leads.id));
        const sOther = byApp.series.find((s) => s.scope === -2);
        assert.ok(sApi && sLeads && sOther);
        assert.strictEqual(sApi.points[0].value, 200);
        assert.strictEqual(sLeads.points[0].value, 150);
        assert.strictEqual(sOther.name, "Other");
        assert.strictEqual(sOther.points[0].value, 50);

        const byProj = await metrics.getStacked("alice", server.id, { range: "24h", metric: "cpu", by: "project" }, ts + 5);
        assert.strictEqual(byProj.series.some((s) => isAppScope(s.scope)), false);
        assert.strictEqual(byProj.series.find((s) => s.scope === proj.id).points[0].value, 400);
    });

    test("getServerSeries accepts an app scope of this server and rejects one from another server", async () => {
        const { server: s1 } = await servers.createServer("alice", { name: "series-srv-1" });
        const { server: s2 } = await servers.createServer("alice", { name: "series-srv-2" });
        const p1 = await projects.createProject("alice", s1.id, { name: "P1", rules: [{ type: "unit", pattern: "p1-*" }] });
        const a1 = await apps.saveApp("alice", s1.id, p1.id, { name: "A1", rules: [{ type: "unit", pattern: "p1-a.service" }] });

        const ts = Math.floor(Date.now() / 1000) - 30;
        const srv1 = await R.knex("server").where({ id: s1.id }).first();
        await ingestSample(srv1, ts, [{ kind: "systemd", name: "p1-a.service", state: "running", cpu_millicores: 77, mem_bytes: 123 }]);

        const okSeries = await metrics.getSeries("alice", s1.id, { scope: appScope(a1.id), range: "24h" }, ts + 5);
        assert.strictEqual(okSeries.points.length, 1);
        assert.strictEqual(okSeries.points[0].cpu, 77);

        await assert.rejects(() => metrics.getSeries("alice", s2.id, { scope: appScope(a1.id), range: "24h" }, ts + 5));
        await assert.rejects(() => metrics.getSeries("alice", s1.id, { scope: -2, range: "24h" }, ts + 5));
    });

    test("getFleet chips carry appCount and appsNeedingAttention", async () => {
        const { server } = await servers.createServer("alice", { name: "fleet-chips-box" });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });
        await apps.saveApp("alice", server.id, proj.id, { name: "Api", rules: [{ type: "unit", pattern: "fynix-api.service" }] });
        await apps.saveApp("alice", server.id, proj.id, { name: "Leads", rules: [{ type: "unit", pattern: "fynix-leads.service" }] });

        const ts = Math.floor(Date.now() / 1000) - 30;
        const srv = await R.knex("server").where({ id: server.id }).first();
        await ingestSample(srv, ts, [
            { kind: "systemd", name: "fynix-api.service", state: "running", cpu_millicores: 10, mem_bytes: 10 },
            { kind: "systemd", name: "fynix-leads.service", state: "failed", cpu_millicores: 0, mem_bytes: 0 },
        ]);

        const fleet = await metrics.getFleet("alice", ts + 5);
        const chip = fleet.servers.find((s) => s.id === server.id).projects[0];
        assert.strictEqual(chip.appCount, 2);
        assert.strictEqual(chip.appsNeedingAttention, 1);
    });

    test("suggest groups multi-unit projects into titled apps, merges template instances, handles single services, and fixed groups", () => {
        const workloads = [
            { kind: "systemd", name: "fynix-admin.service", state: "running", user: "fynix", labels: {} },
            { kind: "systemd", name: "fynix-api.service", state: "running", user: "fynix", labels: {} },
            { kind: "systemd", name: "fynix-app.service", state: "running", user: "fynix", labels: {} },
            { kind: "systemd", name: "fynix-cms.service", state: "running", user: "fynixcms", labels: {} },
            { kind: "systemd", name: "fynix-leads.service", state: "running", user: "fynixleads", labels: {} },
            { kind: "systemd", name: "fynix-sales.service", state: "running", user: "fynixsales", labels: {} },
            { kind: "systemd", name: "firstfold-website@3000.service", state: "running", user: "ff", labels: {} },
            { kind: "systemd", name: "firstfold-website@3004.service", state: "running", user: "ff", labels: {} },
            { kind: "systemd", name: "firstfold-app.service", state: "running", user: "ff", labels: {} },
            { kind: "systemd", name: "firstfold-app2.service", state: "running", user: "ff", labels: {} },
            { kind: "systemd", name: "alsonotify.service", state: "running", user: "also", labels: {} },
            { kind: "systemd", name: "postgresql@16-main.service", state: "running", user: "postgres", labels: {} },
            { kind: "systemd", name: "nginx.service", state: "running", user: "www-data", labels: {} },
            { kind: "docker", name: "cleanstart-portal-1", user: "root", labels: { "com.docker.compose.project": "cleanstart", "com.docker.compose.service": "portal" } },
            { kind: "docker", name: "cleanstart-postgres-1", user: "root", labels: { "com.docker.compose.project": "cleanstart", "com.docker.compose.service": "postgres" } },
            { kind: "docker", name: "solo-web-1", user: "root", labels: { "com.docker.compose.project": "solo", "com.docker.compose.service": "web" } },
        ];

        const suggestions = matching.suggest(workloads, []);
        const fynix = suggestions.find((s) => s.name === "fynix");
        assert.ok(fynix);
        assert.deepStrictEqual(
            fynix.apps.map((a) => a.name).sort(),
            ["Admin", "Api", "App", "Cms", "Leads", "Sales"]
        );

        const ff = suggestions.find((s) => s.name === "firstfold");
        assert.ok(ff);
        const website = ff.apps.find((a) => a.name === "Website");
        assert.ok(website);
        assert.strictEqual(website.instanceCount, 2);
        assert.deepStrictEqual(website.rules, [{ type: "unit", pattern: "firstfold-website@*" }]);

        const ffApp = ff.apps.find((a) => a.name === "App");
        const ffApp2 = ff.apps.find((a) => a.name === "App2");
        assert.ok(ffApp && ffApp2);
        assert.strictEqual(ffApp.instanceCount, 1);
        assert.strictEqual(ffApp2.instanceCount, 1);

        const single = suggestions.find((s) => s.name === "alsonotify");
        assert.ok(single);
        assert.deepStrictEqual(single.apps, []);
        assert.deepStrictEqual(single.rules, [{ type: "unit", pattern: "alsonotify.service" }]);

        const cleanstart = suggestions.find((s) => s.name === "cleanstart");
        assert.ok(cleanstart);
        assert.strictEqual(cleanstart.apps.length, 2);
        assert.strictEqual(cleanstart.apps[0].rules[0].type, "container");

        const soloCompose = suggestions.find((s) => s.name === "solo");
        assert.ok(soloCompose);
        assert.deepStrictEqual(soloCompose.apps, []);

        const db = suggestions.find((s) => s.name === "Shared databases");
        const sys = suggestions.find((s) => s.name === "System");
        assert.ok(db && sys);
        assert.ok(suggestions.indexOf(db) > suggestions.indexOf(fynix));
        assert.ok(suggestions.indexOf(sys) > suggestions.indexOf(fynix));
    });

    test("socket events saveServerApp deleteServerApp reorderServerApps are scoped to the user", async () => {
        const makeSock = (userID) => {
            const handlers = new Map();
            return {
                userID,
                session: userID ? { user: { id: userID } } : null,
                on(ev, fn) {
                    handlers.set(ev, fn);
                },
                call(ev, ...args) {
                    return new Promise((resolve) => handlers.get(ev)(...args, resolve));
                },
            };
        };

        const aliceSock = makeSock("alice");
        const bobSock = makeSock("bob");
        serverSocketHandler(aliceSock);
        serverSocketHandler(bobSock);

        const { server } = await servers.createServer("alice", { name: "sock-apps-box" });
        const proj = await projects.createProject("alice", server.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });

        const s1 = await aliceSock.call("saveServerApp", server.id, proj.id, {
            name: "Api",
            url: "https://api.fynix.digital",
            rules: [{ type: "unit", pattern: "fynix-api.service" }],
        });
        assert.strictEqual(s1.ok, true);
        assert.ok(s1.app.id > 0);

        const s2 = await aliceSock.call("saveServerApp", server.id, proj.id, {
            name: "Leads",
            rules: [{ type: "unit", pattern: "fynix-leads.service" }],
        });
        assert.strictEqual(s2.ok, true);

        const bobSave = await bobSock.call("saveServerApp", server.id, proj.id, {
            name: "Hijack",
            rules: [{ type: "unit", pattern: "*" }],
        });
        assert.strictEqual(bobSave.ok, false);

        const bobReorder = await bobSock.call("reorderServerApps", server.id, proj.id, [s2.app.id, s1.app.id]);
        assert.strictEqual(bobReorder.ok, false);

        const bobDel = await bobSock.call("deleteServerApp", server.id, proj.id, s1.app.id);
        assert.strictEqual(bobDel.ok, false);

        const reordered = await aliceSock.call("reorderServerApps", server.id, proj.id, [s2.app.id, s1.app.id]);
        assert.strictEqual(reordered.ok, true);
        const list = await apps.listApps("alice", server.id, proj.id);
        assert.deepStrictEqual(list.map((a) => a.id), [s2.app.id, s1.app.id]);

        const del = await aliceSock.call("deleteServerApp", server.id, proj.id, s1.app.id);
        assert.strictEqual(del.ok, true);
    });

    test("resolveIconUrl reads the array icons format case-insensitively and returns null for unknown names", () => {
        assert.strictEqual(seedIcons.length, 9);
        assert.strictEqual(resolveIconUrl(seedIcons, "Fynix"), "https://cdn.oyechats.com/status-board/icons/fynix.png");
        assert.strictEqual(resolveIconUrl(seedIcons, "fynix"), "https://cdn.oyechats.com/status-board/icons/fynix.png");
        assert.strictEqual(resolveIconUrl(seedIcons, "Unknown Project"), null);
    });

    test("applyServerProjects applies server-projects.json idempotently, fills missing icons and app URLs without overwriting", async () => {
        const { server: ff } = await servers.createServer("alice", { name: "firstfold-vps" });
        const { server: oye } = await servers.createServer("alice", { name: "oyechats-vps" });
        await projects.createProject("alice", ff.id, {
            name: "CustomExisting",
            rules: [{ type: "unit", pattern: "custom-*" }],
        });

        // Pre-seed Fynix (missing icon, one app missing url, one app with custom url) and Firstfold (with existing icon)
        const preFynix = await projects.createProject("alice", ff.id, {
            name: "Fynix",
            rules: [{ type: "unit", pattern: "fynix-*" }],
        });
        await apps.saveApp("alice", ff.id, preFynix.id, {
            name: "Api",
            url: null,
            rules: [{ type: "unit", pattern: "fynix-api.service" }],
        });
        await apps.saveApp("alice", ff.id, preFynix.id, {
            name: "App",
            url: "https://custom.fynix.example",
            rules: [{ type: "unit", pattern: "fynix-app.service" }],
        });
        const customIcon = "https://cdn.oyechats.com/status-board/icons/custom-firstfold.png";
        await projects.createProject("alice", ff.id, {
            name: "Firstfold",
            rules: [{ type: "unit", pattern: "firstfold-*" }],
            iconUrl: customIcon,
        });

        const dry = await applyServerProjects({
            userId: "alice",
            layout: seedLayout,
            icons: seedIcons,
            dryRun: true,
        });
        assert.strictEqual(dry.serversMatched, 2);
        assert.strictEqual(dry.projectsCreated, 13);
        assert.strictEqual(dry.projectsUpdated, 1);
        assert.strictEqual(dry.appsUpdated, 1);
        assert.strictEqual((await projects.listProjects("alice", ff.id)).length, 3);

        const first = await applyServerProjects({
            userId: "alice",
            layout: seedLayout,
            icons: seedIcons,
            dryRun: false,
        });
        assert.strictEqual(first.serversMatched, 2);
        assert.strictEqual(first.projectsCreated, 13);
        assert.strictEqual(first.projectsUpdated, 1);
        assert.strictEqual(first.appsUpdated, 1);
        assert.ok(first.appsCreated > 20);

        const ffProjs = await projects.listProjects("alice", ff.id);
        assert.ok(ffProjs.some((p) => p.name === "CustomExisting"));
        const fynix = ffProjs.find((p) => p.name === "Fynix");
        assert.strictEqual(fynix.iconUrl, "https://cdn.oyechats.com/status-board/icons/fynix.png");
        const firstfold = ffProjs.find((p) => p.name === "Firstfold");
        assert.strictEqual(firstfold.iconUrl, customIcon);

        const fynixApps = await apps.listApps("alice", ff.id, fynix.id);
        assert.strictEqual(fynixApps.length, 6);
        assert.strictEqual(fynixApps.find((a) => a.name === "Api").url, "https://api.fynix.digital");
        assert.strictEqual(fynixApps.find((a) => a.name === "App").url, "https://custom.fynix.example");

        const oyeProjs = await projects.listProjects("alice", oye.id);
        assert.strictEqual(oyeProjs.length, 8);

        const second = await applyServerProjects({
            userId: "alice",
            layout: seedLayout,
            icons: seedIcons,
            dryRun: false,
        });
        assert.strictEqual(second.projectsCreated, 0);
        assert.strictEqual(second.projectsUpdated, 0);
        assert.strictEqual(second.appsCreated, 0);
        assert.strictEqual(second.appsUpdated, 0);
    });
});
