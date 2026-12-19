const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const { generateToken, hashToken } = require("../../server/servers/token");
const servers = require("../../server/servers/servers");

const testDb = new TestDB("./data/test-servers-crud");

describe("servers module and tokens", () => {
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

    test("createServer stores only the hash", async () => {
        const { server, token } = await servers.createServer("alice", { name: "  oyechats-vps  " });
        assert.strictEqual(server.name, "oyechats-vps");
        assert.match(token, /^sbs_[A-Za-z0-9_-]{20,}$/);

        const rawRow = await R.knex("server").where({ id: server.id }).first();
        assert.strictEqual(rawRow.token_hash, hashToken(token));
        assert.notStrictEqual(rawRow.token_hash, token);
    });

    test("findByToken returns the row and null for a wrong token", async () => {
        const { server, token } = await servers.createServer("alice", { name: "firstfold-vps" });
        const found = await servers.findByToken(token);
        assert.ok(found);
        assert.strictEqual(found.id, server.id);

        assert.strictEqual(await servers.findByToken("sbs_wrong_token"), null);
        assert.strictEqual(await servers.findByToken(""), null);
        assert.strictEqual(await servers.findByToken(null), null);
    });

    test("getServer rejects another user's server", async () => {
        const { server } = await servers.createServer("alice", { name: "alice-box" });
        const own = await servers.getServer("alice", server.id);
        assert.strictEqual(own.id, server.id);

        await assert.rejects(() => servers.getServer("bob", server.id), { message: "Server not found" });
    });

    test("rotateToken invalidates the old token", async () => {
        const { server, token: oldToken } = await servers.createServer("alice", { name: "rotate-box" });
        const newToken = await servers.rotateToken("alice", server.id);
        assert.notStrictEqual(newToken, oldToken);
        assert.match(newToken, /^sbs_[A-Za-z0-9_-]{20,}$/);
        assert.strictEqual(await servers.findByToken(oldToken), null);
        const found = await servers.findByToken(newToken);
        assert.strictEqual(found.id, server.id);
    });

    test("publicServer never exposes token_hash", async () => {
        const token = generateToken();
        const pub = servers.publicServer({
            id: 1,
            user_id: "alice",
            name: "box",
            token_hash: hashToken(token),
            monitor_id: null,
            agent_version: "0.1.0",
            facts: "{\"hostname\":\"box\"}",
            software: "[]",
            snapshot: "[]",
            last_seen: null,
            last_seq: 0,
            created_date: "2026-12-19",
        });
        assert.strictEqual("token_hash" in pub, false);
        assert.strictEqual("tokenHash" in pub, false);
        assert.deepStrictEqual(pub.facts, { hostname: "box" });
        assert.deepStrictEqual(pub.software, []);
    });

    test("createServer rejects an empty name", async () => {
        await assert.rejects(() => servers.createServer("alice", { name: "   " }));
        await assert.rejects(() => servers.createServer("alice", { name: "" }));
        await assert.rejects(() => servers.createServer("alice", { name: "x".repeat(101) }));
    });

    test("createServer cleans up its monitor row when server insert fails", async () => {
        const beforeMonitors = await R.knex("monitor").where({ type: "server-agent" }).count({ c: "*" }).first();
        await R.knex.raw(`
            CREATE TRIGGER test_fail_server_insert
            BEFORE INSERT ON server
            BEGIN
                SELECT RAISE(ABORT, 'forced server insert failure');
            END;
        `);
        try {
            await assert.rejects(
                () => servers.createServer("alice", { name: "atomic-box" }),
                /forced server insert failure/
            );
        } finally {
            await R.knex.raw("DROP TRIGGER IF EXISTS test_fail_server_insert;");
        }

        const afterMonitors = await R.knex("monitor").where({ type: "server-agent" }).count({ c: "*" }).first();
        assert.strictEqual(Number(afterMonitors.c), Number(beforeMonitors.c));
    });
});
