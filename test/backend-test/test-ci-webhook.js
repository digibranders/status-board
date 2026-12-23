const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const express = require("express");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const { saveRunner, rotateWebhookSecret, getRunnerSetup } = require("../../server/ci/runners");
const { createGithubWebhookRouter } = require("../../server/routers/github-webhook-router");
const { jobEvent, runEvent } = require("../ci-events");

const testDb = new TestDB("./data/test-ci-webhook");

describe("github webhook endpoint", () => {
    let httpServer;
    let base;
    let serverId;
    let plainId;
    let good;
    let clock = Date.now();
    const changes = [];

    /**
     * HMAC signature header GitHub would send.
     * @param {string} secret Webhook secret
     * @param {string|Buffer} raw Raw body
     * @returns {string} Header value
     */
    function sign(secret, raw) {
        return "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
    }

    /**
     * Post a webhook delivery.
     * @param {object|string} body Payload object, or a raw string sent as is
     * @param {object} opts Request options
     * @param {string} opts.event X-GitHub-Event value
     * @param {string} opts.secret Secret used to sign
     * @param {number} opts.id Server ID in the URL
     * @param {boolean} opts.sign Whether to send a signature
     * @param {?string} opts.header Signature header override
     * @param {string} opts.contentType Content-Type header value
     * @returns {Promise<Response>} Fetch response
     */
    async function post(body, { event = "workflow_job", secret = good, id = serverId, sign: signed = true, header = null, contentType = "application/json" } = {}) {
        const raw = typeof body === "string" ? body : JSON.stringify(body);
        const headers = { "content-type": contentType, "x-github-event": event };
        if (header !== null) {
            headers["x-hub-signature-256"] = header;
        } else if (signed) {
            headers["x-hub-signature-256"] = sign(secret, raw);
        }
        return fetch(`${base}/api/github/webhook/${id}`, { method: "POST", headers, body: raw });
    }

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
        plainId = (await servers.createServer("alice", { name: "plain-box" })).server.id;
        serverId = (await servers.createServer("alice", { name: "laptop", runner: true })).server.id;
        good = (await saveRunner("alice", serverId, { runnerName: "digi-01", labels: "self-hosted,linux,x64" })).webhookSecret;

        const app = express();
        app.use(
            createGithubWebhookRouter({
                onChange: (userId, id) => changes.push({ userId, serverId: id }),
                now: () => clock,
            })
        );
        await new Promise((resolve) => (httpServer = app.listen(0, "127.0.0.1", resolve)));
        base = `http://127.0.0.1:${httpServer.address().port}`;
    });

    after(async () => {
        httpServer.close();
        await testDb.destroy();
    });

    test("a signed ping with a form content type is refused and does not connect the runner", async () => {
        const formId = (await servers.createServer("alice", { name: "form-box", runner: true })).server.id;
        const secret = (await saveRunner("alice", formId, { runnerName: "digi-02", labels: "self-hosted" })).webhookSecret;
        const form = "payload=" + encodeURIComponent(JSON.stringify({ zen: "x" }));
        const refused = await post(form, { event: "ping", id: formId, secret, contentType: "application/x-www-form-urlencoded" });
        assert.strictEqual(refused.status, 400);
        assert.strictEqual((await getRunnerSetup("alice", formId)).verified, false);
        const accepted = await post({ zen: "x" }, { event: "ping", id: formId, secret, contentType: "application/json; charset=utf-8" });
        assert.strictEqual(accepted.status, 200);
        assert.strictEqual((await getRunnerSetup("alice", formId)).verified, true);
    });

    test("a signed ping marks the runner connected", async () => {
        assert.strictEqual((await getRunnerSetup("alice", serverId)).verified, false);
        const res = await post({ zen: "Keep it logically awesome." }, { event: "ping" });
        assert.strictEqual(res.status, 200);
        assert.strictEqual((await getRunnerSetup("alice", serverId)).verified, true);
    });

    test("a signed workflow_job is stored and announced", async () => {
        const res = await post(jobEvent("queued", { labels: ["self-hosted", "linux"] }));
        assert.strictEqual(res.status, 202);
        const rows = await R.knex("ci_run").where({ server_id: serverId });
        assert.strictEqual(rows.length, 1);
        assert.deepStrictEqual(changes.at(-1), { userId: "alice", serverId });
    });

    test("a signed workflow_run is stored and announced", async () => {
        const before = changes.length;
        assert.strictEqual((await post(runEvent("requested"), { event: "workflow_run" })).status, 202);
        const rows = await R.knex("ci_workflow_run").where({ server_id: serverId });
        assert.deepStrictEqual([rows.length, rows[0].title], [1, "Fix cart totals"]);
        assert.strictEqual(changes.length, before + 1);
        assert.strictEqual((await post(runEvent("requested"), { event: "workflow_run", secret: "nope" })).status, 401);
    });

    test("a wrong, missing or malformed signature is refused", async () => {
        const body = jobEvent("queued");
        assert.strictEqual((await post(body, { secret: "nope" })).status, 401);
        assert.strictEqual((await post(body, { sign: false })).status, 401);
        assert.strictEqual((await post(body, { header: "sha256=zz" })).status, 401);
        assert.strictEqual((await post(body, { header: "sha256=" })).status, 401);
    });

    test("an unknown server and a plain server look the same as a bad signature", async () => {
        const body = jobEvent("queued");
        const unknown = await post(body, { id: 99999 });
        const plain = await post(body, { id: plainId });
        const bad = await post(body, { secret: "nope" });
        assert.strictEqual(unknown.status, 401);
        assert.strictEqual(plain.status, 401);
        assert.deepStrictEqual(await unknown.json(), await bad.json());
        assert.deepStrictEqual(await plain.json(), { ok: false });
    });

    test("after the secret is rotated the old one is refused and the runner waits again", async () => {
        const rotated = await rotateWebhookSecret("alice", serverId);
        assert.strictEqual((await post({ zen: "x" }, { event: "ping" })).status, 401);
        assert.strictEqual((await getRunnerSetup("alice", serverId)).verified, false);
        assert.strictEqual((await post({ zen: "x" }, { event: "ping", secret: rotated.webhookSecret })).status, 200);
        assert.strictEqual((await getRunnerSetup("alice", serverId)).verified, true);
        good = rotated.webhookSecret;
    });

    test("other events are accepted and ignored", async () => {
        const before = (await R.knex("ci_run").count({ c: "*" }).first()).c;
        const res = await post({ ref: "refs/heads/main" }, { event: "push" });
        assert.strictEqual(res.status, 204);
        assert.strictEqual((await R.knex("ci_run").count({ c: "*" }).first()).c, before);
    });

    test("a body over one megabyte is refused", async () => {
        const res = await post("x".repeat(1048576 + 1));
        assert.strictEqual(res.status, 413);
    });

    test("signed but invalid JSON is a bad request", async () => {
        assert.strictEqual((await post("{not json")).status, 400);
    });

    test("GET answers nothing", async () => {
        const res = await fetch(`${base}/api/github/webhook/${serverId}`);
        assert.strictEqual(res.status, 404);
    });

    test("the 61st bad signature in a minute is rate limited", async () => {
        // a fresh minute: earlier tests already counted some failed attempts
        clock = (Math.floor(Date.now() / 60000) + 1) * 60000 + 5000;
        const body = jobEvent("queued");
        let last;
        for (let i = 0; i < 60; i++) {
            last = await post(body, { secret: "nope" });
            assert.strictEqual(last.status, 401);
        }
        last = await post(body, { secret: "nope" });
        assert.strictEqual(last.status, 429);
        assert.ok(last.headers.get("retry-after"));
    });
});
