const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const metrics = require("../../server/servers/metrics");
const {
    detectRunnerName,
    parseLabels,
    labelsMatch,
    getRunnerSetup,
    saveRunner,
    rotateWebhookSecret,
    markVerified,
} = require("../../server/ci/runners");

const testDb = new TestDB("./data/test-ci-runners");

describe("runner settings", () => {
    let runnerId;
    let secret;
    const nowSec = Math.floor(Date.now() / 1000);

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
        await servers.createServer("alice", { name: "plain-box" });
        runnerId = (await servers.createServer("alice", { name: "laptop", runner: true })).server.id;
    });

    after(async () => {
        await testDb.destroy();
    });

    test("createServer with runner stores an unconfirmed name and default labels", async () => {
        const row = await R.knex("server").where({ id: runnerId }).first();
        assert.strictEqual(row.runner_name, "");
        assert.strictEqual(row.runner_labels, "self-hosted,linux,x64");
    });

    test("saveRunner refuses a server that is not a runner machine and leaves it alone", async () => {
        const plain = (await R.knex("server").where({ name: "plain-box" }).first()).id;
        await assert.rejects(saveRunner("alice", plain, { runnerName: "digi-09", labels: "self-hosted" }), /not a runner machine/);
        const row = await R.knex("server").where({ id: plain }).first();
        assert.strictEqual(row.runner_name, null);
        assert.strictEqual(row.webhook_secret, null);
    });

    test("detectRunnerName reads the runner's unit", () => {
        assert.strictEqual(
            detectRunnerName([{ kind: "unit", name: "actions.runner.digibranders.digibranders-ubuntu-01.service" }]),
            "digibranders-ubuntu-01"
        );
        assert.strictEqual(detectRunnerName([{ kind: "unit", name: "nginx.service" }]), null);
    });

    test("labels are normalised and matched as a subset without case", () => {
        assert.deepStrictEqual(parseLabels(" Self-Hosted, linux ,X64,linux"), ["self-hosted", "linux", "x64"]);
        assert.throws(() => parseLabels(" , "), { message: "Add at least one label" });
        assert.strictEqual(labelsMatch(["self-hosted", "Linux"], ["self-hosted", "linux", "x64"]), true);
        assert.strictEqual(labelsMatch(["ubuntu-latest"], ["self-hosted", "linux", "x64"]), false);
        assert.strictEqual(labelsMatch([], ["self-hosted"]), false);
        assert.strictEqual(labelsMatch(null, ["self-hosted"]), false);
    });

    test("saveRunner keeps the secret encrypted and stable, rotate replaces it and clears verified", async () => {
        const first = await saveRunner("alice", runnerId, { runnerName: " digi-01 ", labels: "self-hosted,linux" });
        secret = first.webhookSecret;
        assert.match(first.webhookSecret, /^[0-9a-f]{64}$/);
        const row = await R.knex("server").where({ id: runnerId }).first();
        assert.strictEqual(row.runner_name, "digi-01");
        assert.notStrictEqual(row.webhook_secret, first.webhookSecret);
        assert.strictEqual(
            (await saveRunner("alice", runnerId, { runnerName: "digi-01", labels: "self-hosted" })).webhookSecret,
            first.webhookSecret
        );
        await assert.rejects(() => saveRunner("alice", runnerId, { runnerName: "  ", labels: "a" }), {
            message: "Enter the runner name",
        });
        await markVerified(runnerId);
        assert.strictEqual((await getRunnerSetup("alice", runnerId)).verified, true);
        const rotated = await rotateWebhookSecret("alice", runnerId);
        assert.notStrictEqual(rotated.webhookSecret, first.webhookSecret);
        assert.strictEqual((await getRunnerSetup("alice", runnerId)).verified, false);
        await assert.rejects(() => getRunnerSetup("bob", runnerId), { message: "Server not found" });
    });

    test("an unreadable stored secret reads as null so the admin can still rotate it", async () => {
        const good = await R.knex("server").where({ id: runnerId }).first("webhook_secret");
        await R.knex("server").where({ id: runnerId }).update({ webhook_secret: "not-a-valid-ciphertext" });
        const setup = await getRunnerSetup("alice", runnerId);
        assert.strictEqual(setup.webhookSecret, null);
        assert.strictEqual(setup.runnerName, "digi-01");
        const rotated = await rotateWebhookSecret("alice", runnerId);
        assert.strictEqual((await getRunnerSetup("alice", runnerId)).webhookSecret, rotated.webhookSecret);
        await R.knex("server").where({ id: runnerId }).update({ webhook_secret: good.webhook_secret });
    });

    test("getRunnerSetup reports the runner name detected from the snapshot", async () => {
        await R.knex("server")
            .where({ id: runnerId })
            .update({ snapshot: JSON.stringify([{ kind: "unit", name: "actions.runner.org.detected-01.service" }]) });
        assert.strictEqual((await getRunnerSetup("alice", runnerId)).detectedName, "detected-01");
    });

    test("the fleet can be cut to servers or runners and totals follow", async () => {
        assert.strictEqual((await metrics.getFleet("alice", nowSec)).servers.length, 2);
        assert.strictEqual((await metrics.getFleet("alice", nowSec, null)).servers.length, 2);
        assert.strictEqual((await metrics.getFleet("alice", nowSec, "runners")).servers.length, 2);
        const plain = await metrics.getFleet("alice", nowSec, { kind: "servers" });
        assert.deepStrictEqual(
            plain.servers.map((s) => s.runner),
            [false]
        );
        assert.strictEqual(plain.totals.total, 1);
        const runners = await metrics.getFleet("alice", nowSec, { kind: "runners" });
        assert.deepStrictEqual(
            runners.servers.map((s) => s.runner),
            [true]
        );
    });

    test("server detail carries the runner name and run count", async () => {
        const detail = await metrics.getServerDetail("alice", runnerId, nowSec);
        assert.strictEqual(detail.runnerName, "digi-01");
        assert.strictEqual(detail.ciRunCount, 0);
    });

    test("the secret never leaves through the fleet or the server detail", async () => {
        const current = (await getRunnerSetup("alice", runnerId)).webhookSecret;
        const out = JSON.stringify([
            await metrics.getFleet("alice", nowSec),
            await metrics.getServerDetail("alice", runnerId, nowSec),
        ]);
        assert.strictEqual(
            out.includes("webhook_secret") || out.includes("webhookSecret") || out.includes(secret) || out.includes(current),
            false
        );
    });
});
