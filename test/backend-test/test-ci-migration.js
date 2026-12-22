const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");

const testDb = new TestDB("./data/test-ci-migration");

describe("runners and ci_run migration", () => {
    before(async () => {
        await testDb.create();
    });

    after(async () => {
        await testDb.destroy();
    });

    test("server has the runner columns and ci_run exists", async () => {
        for (const column of ["runner_name", "runner_labels", "webhook_secret", "webhook_verified_at"]) {
            assert.strictEqual(await R.knex.schema.hasColumn("server", column), true, column);
        }
        assert.strictEqual(await R.knex.schema.hasTable("ci_run"), true);
    });

    test("a job id is unique per server and runs go when the server goes", async () => {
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
            name: "laptop",
            token_hash: "b".repeat(64),
        });
        const run = { server_id: serverId, job_id: 4821, repo: "o/r", job_name: "Test", status: "queued" };
        await R.knex("ci_run").insert(run);
        await assert.rejects(() => R.knex("ci_run").insert(run));

        await R.knex("server").where({ id: serverId }).del();
        assert.strictEqual((await R.knex("ci_run").count({ n: "*" }).first()).n, 0);
    });
});
