const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const zlib = require("node:zlib");
const express = require("express");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const { createIngest } = require("../../server/errors/ingest");
const { createAlerter } = require("../../server/errors/alerts");
const { normalizeEvent } = require("../../server/errors/normalize");
const { createErrorIngestRouter } = require("../../server/routers/error-ingest-router");
const projects = require("../../server/errors/projects");
const store = require("../../server/errors/store");

const testDb = new TestDB("./data/test-errors");

describe("error tracking", () => {
    let server;
    let base;
    let project;
    const alerts = [];
    const ingest = createIngest({
        alerter: createAlerter({ send: async (_channels, message) => alerts.push(message) }),
    });

    /**
     * @param {object} event Event payload
     * @param {object} options Options
     * @param {string} options.key DSN key
     * @param {boolean} options.gzip Compress the body
     * @returns {Promise<Response>} Response
     */
    async function post(event, { key = project.publicKey, gzip = false } = {}) {
        const body = `{"event_id":"${event.event_id}"}\n{"type":"event"}\n${JSON.stringify(event)}\n`;
        const response = await fetch(`${base}/api/${project.id}/envelope/?sentry_key=${key}`, {
            method: "POST",
            headers: { "content-type": "text/plain", ...(gzip ? { "content-encoding": "gzip" } : {}) },
            body: gzip ? zlib.gzipSync(body) : body,
        });
        await ingest.drain();
        // Alerts are sent after the queue moves on
        await new Promise((resolve) => setTimeout(resolve, 20));
        return response;
    }

    const event = (n, extra) => ({
        event_id: String(n).padStart(32, "0"),
        environment: "production",
        exception: {
            values: [
                {
                    type: "TypeError",
                    value: `cannot read ${n}`,
                    stacktrace: { frames: [{ filename: "app.js", function: "pay", lineno: n }] },
                },
            ],
        },
        user: { email: "a@example.com" },
        ...extra,
    });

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
        await R.knex("notification").insert({
            name: "mail",
            user_id: "alice",
            active: true,
            is_default: true,
            config: "{}",
        });
        project = await projects.createProject("alice", { name: "Web Shop" });

        const app = express();
        app.use(createErrorIngestRouter({ ingest, eventsPerMinute: 8 }));
        await new Promise((resolve) => (server = app.listen(0, "127.0.0.1", resolve)));
        base = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        server.close();
        await testDb.destroy();
    });

    test("a new project takes the default channels", () => {
        assert.strictEqual(project.slug, "web-shop");
        assert.strictEqual(project.notificationIds.length, 1);
    });

    test("rejects a wrong key", async () => {
        assert.strictEqual((await post(event(1), { key: "nope" })).status, 403);
    });

    test("stores a gzipped event, tells the SDK what not to send, and alerts once per issue", async () => {
        const first = await post(event(1), { gzip: true });
        assert.strictEqual(first.status, 200);
        assert.match(first.headers.get("x-sentry-rate-limits"), /transaction;span/);
        assert.strictEqual(first.headers.get("access-control-allow-origin"), "*");
        await post(event(2));

        const issues = await store.listIssues("alice");
        assert.strictEqual(issues.length, 1);
        assert.strictEqual(issues[0].count, 2);
        assert.strictEqual(issues[0].users, 1);
        assert.strictEqual(alerts.length, 1);
        assert.match(alerts[0], /\[Web Shop\] New error: TypeError: cannot read 1/);
    });

    test("a resolved issue that returns is reopened and alerts again", async () => {
        const [issue] = await store.listIssues("alice");
        await store.updateIssues("alice", [issue.id], "resolved");
        await post(event(3));
        const { issue: after } = await store.getIssue("alice", issue.id);
        assert.strictEqual(after.status, "unresolved");
        assert.strictEqual(after.regressed, true);
        assert.match(alerts.at(-1), /Error is back/);
    });

    test("an ignored issue stays ignored and silent", async () => {
        const [issue] = await store.listIssues("alice");
        await store.updateIssues("alice", [issue.id], "ignored");
        const count = alerts.length;
        await post(event(4));
        assert.strictEqual((await store.listIssues("alice", { status: "ignored" }))[0].count, 4);
        assert.strictEqual(alerts.length, count);
    });

    test("steps through stored events", async () => {
        const [issue] = await store.listIssues("alice", { status: "all" });
        const latest = await store.getIssue("alice", issue.id);
        assert.strictEqual(latest.newerId, null);
        const older = await store.getIssue("alice", issue.id, latest.olderId);
        assert.strictEqual(older.newerId > older.olderId, true);
    });

    test("another user sees and changes nothing", async () => {
        const [issue] = await store.listIssues("alice", { status: "all" });
        assert.deepStrictEqual(await store.listIssues("bob", { status: "all" }), []);
        await assert.rejects(() => store.getIssue("bob", issue.id), /not found/);
        await assert.rejects(() => store.updateIssues("bob", [issue.id], "resolved"), /not found/);
        await assert.rejects(() => store.updateIssues("bob", [issue.id], "delete"), /not found/);
        await assert.rejects(() => store.addNote("bob", issue.id, "hello"), /not found/);
        await assert.rejects(() => projects.deleteProject("bob", project.id), /not found/);
    });

    test("keeps counts per hour, activity and notes", async () => {
        const [issue] = await store.listIssues("alice", { status: "all", trend: "14d" });
        assert.strictEqual(issue.type, "TypeError");
        assert.strictEqual(issue.handled, true);
        assert.strictEqual(issue.trend.length, 14);
        assert.strictEqual(issue.trend.at(-1), issue.count);
        await store.addNote("alice", issue.id, "looking into it");
        const detail = await store.getIssue("alice", issue.id);
        assert.strictEqual(detail.daily.at(-1), issue.count);
        assert.deepStrictEqual(
            detail.activity.map((entry) => entry.kind),
            ["note", "ignored", "regressed", "resolved", "first_seen"]
        );
        const environment = detail.tags.find((tag) => tag.key === "environment");
        assert.deepStrictEqual(environment.values[0].value, "production");
        const [shop] = await projects.listProjects("alice");
        assert.strictEqual(shop.events, issue.count);
        assert.strictEqual(
            shop.trend.reduce((sum, n) => sum + n, 0),
            issue.count
        );
    });

    test("a project with alerts set up later stays silent", async () => {
        const count = alerts.length;
        await projects.updateProject("alice", project.id, { ...project, alertMode: "off", platform: "python" });
        await post(event(7, { fingerprint: ["quiet-one"] }));
        assert.strictEqual(alerts.length, count);
        const saved = await projects.getProject("alice", project.id);
        assert.strictEqual(saved.platform, "python");
        await projects.updateProject("alice", project.id, { ...saved, alertMode: "new" });
    });

    test("search treats wildcards as text", async () => {
        assert.strictEqual((await store.listIssues("alice", { status: "all", search: "cannot" })).length, 2);
        assert.strictEqual((await store.listIssues("alice", { status: "all", search: "%" })).length, 0);
    });

    test("preview environments never alert", async () => {
        const count = alerts.length;
        await post(event(5, { environment: "vercel-preview", fingerprint: ["preview-only"] }));
        assert.strictEqual(alerts.length, count);
    });

    test("a reset DSN key shuts the old one out", async () => {
        const old = project.publicKey;
        await assert.rejects(() => projects.resetKey("bob", project.id), /not found/);
        await projects.resetKey("alice", project.id);
        assert.strictEqual((await post(event(6), { key: old })).status, 403);
        [project] = await projects.listProjects("alice");
        assert.strictEqual((await post(event(6))).status, 200);
        assert.deepStrictEqual(await store.listEnvironments("alice"), ["production", "vercel-preview"]);
    });

    test("answers 429 past the limit", async () => {
        let status = 200;
        for (let n = 10; n < 20 && status === 200; n++) {
            status = (await post(event(n))).status;
        }
        assert.strictEqual(status, 429);
    });

    test("quiet environments match whole words only, and alerts cannot mention people", async () => {
        const messages = [];
        const alerter = createAlerter({ send: async (_channels, message) => messages.push(message) });
        const row = await R.knex("error_project").where({ id: project.id }).first();
        const issue = { change: "new", title: "@everyone <!channel> boom", culprit: "", issueId: 1 };
        await alerter.alert(row, issue, normalizeEvent({ environment: "latest" }));
        await alerter.alert(row, issue, normalizeEvent({ environment: "vercel-preview" }));
        assert.strictEqual(messages.length, 1);
        assert.ok(!messages[0].includes("@everyone"));
        assert.ok(!messages[0].includes("<!channel"));
    });

    test("the alert meta names the issue, so a phone can open it", async () => {
        const metas = [];
        const alerter = createAlerter({ send: async (_channels, _message, meta) => metas.push(meta) });
        const row = await R.knex("error_project").where({ id: project.id }).first();
        const issue = { change: "new", title: "TypeError: cannot read 41", culprit: "app.js", issueId: 41 };
        await alerter.alert(row, issue, normalizeEvent({ environment: "production" }));
        assert.strictEqual(metas.length, 1);
        assert.strictEqual(metas[0].kind, "error");
        assert.strictEqual(metas[0].issueId, 41);
    });

    test("alert meta carries the project's GitHub repository", async () => {
        const metas = [];
        const alerter = createAlerter({ send: async (_channels, _message, meta) => metas.push(meta) });
        const row = await R.knex("error_project").where({ id: project.id }).first();
        const issue = { change: "new", title: "TypeError: repo", culprit: "app.js", issueId: 45 };
        await alerter.alert({ ...row, github_repo: "acme/web" }, issue, normalizeEvent({ environment: "production" }));
        await alerter.alert({ ...row, github_repo: "" }, { ...issue, issueId: 46 }, normalizeEvent({ environment: "production" }));
        assert.strictEqual(metas[0].repo, "acme/web");
        assert.strictEqual(metas[1].repo, "");
    });

    test("alert meta carries autofix verdict", async () => {
        const metas = [];
        const alerter = createAlerter({ send: async (_channels, _message, meta) => metas.push(meta) });
        const row = await R.knex("error_project").where({ id: project.id }).first();
        const issue = { change: "new", title: "TypeError: boom", culprit: "app.js", issueId: 43 };
        const raw = {
            environment: "production",
            exception: { values: [{ type: "TypeError", value: "boom", stacktrace: { frames: [{ filename: "app.js", function: "pay", lineno: 3, in_app: true }] } }] },
        };
        await alerter.alert(row, issue, normalizeEvent(raw));
        assert.strictEqual(metas[0].autofix.category, "code_bug");
        assert.strictEqual(metas[0].autofix.verdict, "fix");
    });

    test("an event that makes the classifier throw still sends the alert, as a skip", async () => {
        const metas = [];
        const alerter = createAlerter({ send: async (_channels, _message, meta) => metas.push(meta) });
        const row = await R.knex("error_project").where({ id: project.id }).first();
        const issue = { change: "new", title: "TypeError: boom", culprit: "app.js", issueId: 44 };
        const event = normalizeEvent({ environment: "production", exception: { values: [{ type: "TypeError", value: "boom" }] } });
        // Iterable for alertDetails but without .some, so only the classifier throws
        event.exceptions[0].frames = new Set();
        await alerter.alert(row, issue, event);
        assert.strictEqual(metas.length, 1);
        assert.deepStrictEqual(metas[0].autofix, { verdict: "skip", category: "third_party", reason: "classifier failed" });
    });

    test("with history kept forever, old events still expire and issues stay", async () => {
        const later = new Date(Date.now() + 100 * 24 * 60 * 60 * 1000);
        const before = (await store.listIssues("alice", { status: "all" })).length;
        await store.clearOldErrors(0, later);
        assert.strictEqual((await R.knex("error_event")).length, 0);
        assert.strictEqual((await store.listIssues("alice", { status: "all" })).length, before);
    });

    test("retention removes old events and then quiet issues", async () => {
        const later = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);
        await store.clearOldErrors(365, later(100));
        assert.strictEqual((await R.knex("error_event")).length, 0);
        assert.ok((await store.listIssues("alice", { status: "all" })).length > 0);
        await store.clearOldErrors(365, later(400));
        assert.strictEqual((await store.listIssues("alice", { status: "all" })).length, 0);
    });
});
