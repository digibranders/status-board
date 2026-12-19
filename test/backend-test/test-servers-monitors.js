const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const { UP, PENDING } = require("../../src/util");
const { toSqlDateTime } = require("../../server/mobile/time");
const servers = require("../../server/servers/servers");
const projects = require("../../server/servers/projects");
const { ServerAgentMonitorType } = require("../../server/monitor-types/server-agent");
const { ServerProjectMonitorType } = require("../../server/monitor-types/server-project");
const { StatusBoardServer } = require("../../server/status-board-server");

const testDb = new TestDB("./data/test-servers-monitors");

describe("server and project monitors", () => {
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

    test("registers server-agent and server-project in monitorTypeList", () => {
        StatusBoardServer.getInstance();
        assert.ok(StatusBoardServer.monitorTypeList["server-agent"]);
        assert.ok(StatusBoardServer.monitorTypeList["server-project"]);
    });

    test("server-agent is UP right after a report and DOWN after 120 seconds of silence", async () => {
        const { server } = await servers.createServer("alice", { name: "agent-box" }, hooks);
        assert.ok(server.monitorId);
        assert.ok(started.some((s) => s.userId === "alice" && s.monitorId === server.monitorId));

        const now = Math.floor(Date.now() / 1000);
        await R.knex("server")
            .where({ id: server.id })
            .update({ last_seen: toSqlDateTime(new Date(now * 1000)), last_seq: now });

        const check = new ServerAgentMonitorType();
        const hb1 = { status: PENDING, msg: "" };
        await check.check({ id: server.monitorId }, hb1, null);
        assert.strictEqual(hb1.status, UP);

        await R.knex("server")
            .where({ id: server.id })
            .update({ last_seen: toSqlDateTime(new Date((now - 120) * 1000)), last_seq: now - 120 });

        const hb2 = { status: PENDING, msg: "" };
        await assert.rejects(() => check.check({ id: server.monitorId }, hb2, null), /Agent silent for 2 minutes/);
    });

    test("server-project is DOWN when a registered unit is missing", async () => {
        const { server } = await servers.createServer("alice", { name: "proj-box" }, hooks);
        const now = Math.floor(Date.now() / 1000);
        const created = await projects.createProject(
            "alice",
            server.id,
            { name: "fynix", rules: [{ type: "unit", pattern: "fynix-*" }] },
            hooks
        );

        await R.knex("server")
            .where({ id: server.id })
            .update({
                last_seen: toSqlDateTime(new Date(now * 1000)),
                last_seq: now,
                snapshot: JSON.stringify([{ kind: "systemd", name: "fynix-api.service", state: "running" }]),
            });
        await R.knex("server_workload").insert([
            {
                server_id: server.id,
                kind: "systemd",
                name: "fynix-api.service",
                first_seen: toSqlDateTime(new Date(now * 1000)),
                last_seen: toSqlDateTime(new Date(now * 1000)),
                retired: false,
            },
            {
                server_id: server.id,
                kind: "systemd",
                name: "fynix-worker.service",
                first_seen: toSqlDateTime(new Date(now * 1000)),
                last_seen: toSqlDateTime(new Date(now * 1000)),
                retired: false,
            },
        ]);

        const check = new ServerProjectMonitorType();
        const hb = { status: UP, msg: "" };
        await assert.rejects(() => check.check({ id: created.monitorId }, hb, null), /fynix-worker\.service/);
    });

    test("server-project is PENDING while the server is silent", async () => {
        const { server } = await servers.createServer("alice", { name: "silent-box" }, hooks);
        const now = Math.floor(Date.now() / 1000);
        const created = await projects.createProject(
            "alice",
            server.id,
            { name: "app", rules: [{ type: "unit", pattern: "app-*" }] },
            hooks
        );

        await R.knex("server")
            .where({ id: server.id })
            .update({
                last_seen: toSqlDateTime(new Date((now - 180) * 1000)),
                last_seq: now - 180,
                snapshot: JSON.stringify([]),
            });

        const check = new ServerProjectMonitorType();
        const hb = { status: UP, msg: "" };
        await check.check({ id: created.monitorId }, hb, null);
        assert.strictEqual(hb.status, PENDING);
        assert.strictEqual(hb.msg, "Agent is silent");
    });

    test("creating a project creates a monitor of type server-project owned by the user", async () => {
        const { server } = await servers.createServer("alice", { name: "create-proj-box" }, hooks);
        const created = await projects.createProject(
            "alice",
            server.id,
            { name: "web", rules: [{ type: "compose", pattern: "web" }] },
            hooks
        );
        const mon = await R.knex("monitor").where({ id: created.monitorId }).first();
        assert.ok(mon);
        assert.strictEqual(mon.type, "server-project");
        assert.strictEqual(mon.user_id, "alice");
        assert.strictEqual(mon.active, 1);
    });

    test("deleting a project deletes its monitor", async () => {
        const { server } = await servers.createServer("alice", { name: "del-proj-box" }, hooks);
        const created = await projects.createProject(
            "alice",
            server.id,
            { name: "api", rules: [{ type: "unit", pattern: "api-*" }] },
            hooks
        );
        await projects.deleteProject("alice", server.id, created.id);
        const mon = await R.knex("monitor").where({ id: created.monitorId }).first();
        assert.strictEqual(mon, undefined);
    });

    test("projects of another user cannot be saved", async () => {
        const { server } = await servers.createServer("alice", { name: "owner-box" }, hooks);
        const created = await projects.createProject(
            "alice",
            server.id,
            { name: "api", rules: [{ type: "unit", pattern: "api-*" }] },
            hooks
        );
        await assert.rejects(
            () =>
                projects.saveProject("bob", server.id, {
                    id: created.id,
                    name: "hijacked",
                    rules: [{ type: "unit", pattern: "*" }],
                }),
            { message: "Server not found" }
        );
    });

    test("createProject cleans up its monitor row when project insert fails", async () => {
        const { server } = await servers.createServer("alice", { name: "atomic-proj-box" }, hooks);
        const beforeMonitors = await R.knex("monitor").where({ type: "server-project" }).count({ c: "*" }).first();
        const startedBefore = started.length;
        await R.knex.raw(`
            CREATE TRIGGER test_fail_project_insert
            BEFORE INSERT ON server_project
            BEGIN
                SELECT RAISE(ABORT, 'forced project insert failure');
            END;
        `);
        try {
            await assert.rejects(
                () =>
                    projects.createProject(
                        "alice",
                        server.id,
                        { name: "broken", rules: [{ type: "unit", pattern: "broken-*" }] },
                        hooks
                    ),
                /forced project insert failure/
            );
        } finally {
            await R.knex.raw("DROP TRIGGER IF EXISTS test_fail_project_insert;");
        }

        const afterMonitors = await R.knex("monitor").where({ type: "server-project" }).count({ c: "*" }).first();
        assert.strictEqual(Number(afterMonitors.c), Number(beforeMonitors.c));
        assert.strictEqual(started.length, startedBefore);
    });
});
