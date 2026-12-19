const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");

const testDb = new TestDB("./data/test-servers-migration");

describe("server monitoring migration", () => {
    before(async () => {
        await testDb.create();
    });

    after(async () => {
        await testDb.destroy();
    });

    test("tables exist after patch", async () => {
        const tables = ["server", "server_project", "server_workload", "server_metric", "server_event"];
        for (const table of tables) {
            const exists = await R.knex.schema.hasTable(table);
            assert.strictEqual(exists, true, `Expected table ${table} to exist`);
        }

        await R.knex("better_auth_user").insert({
            id: "alice",
            name: "alice",
            email: "alice@example.com",
            emailVerified: false,
            createdAt: new Date(),
            updatedAt: new Date(),
        });

        const [serverId] = await R.knex("server").insert({
            user_id: "alice",
            name: "vps-1",
            token_hash: "a".repeat(64),
        });

        const row = {
            server_id: serverId,
            scope: 0,
            res: 0,
            ts: 1700000000,
            cpu: 100,
            mem: 1024,
            io_read: 0,
            io_write: 0,
        };
        await R.knex("server_metric").insert(row);
        await assert.rejects(() => R.knex("server_metric").insert(row));
    });
});
