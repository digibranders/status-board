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
const { createServerIngest } = require("../../server/servers/ingest");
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
});
