const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const express = require("express");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const projects = require("../../server/errors/projects");
const { Notification } = require("../../server/notification");
const AIAgentAutofix = require("../../server/notification-providers/ai-agent-autofix");
const { Settings } = require("../../server/settings");
const { DOWN, UP } = require("../../src/util");

const testDb = new TestDB("./data/test-ai-autofix-provider");

describe("AIAgentAutofix cloud PR notification provider", () => {
    let server;
    let projectId;
    let issueCount = 0;

    /**
     * @param {object} base Error alert meta to start from
     * @param {object} extra Fields that replace the defaults
     * @returns {Promise<object>} Meta for a fresh issue that the classifier marked as fixable
     */
    async function issueMeta(base, extra = {}) {
        issueCount += 1;
        const [issueId] = await R.knex("error_issue").insert({
            project_id: projectId,
            fingerprint: `fp-${issueCount}`,
            title: `issue ${issueCount}`,
            first_seen: "2026-12-18 10:00:00",
            last_seen: "2026-12-18 10:00:00",
            event_count: 1,
        });
        return { ...base, issueId, autofix: { verdict: "fix", category: "code_bug", reason: "test" }, ...extra };
    }

    let base;
    const received = [];
    const savedProxy = {
        HTTP_PROXY: process.env.HTTP_PROXY,
        HTTPS_PROXY: process.env.HTTPS_PROXY,
        http_proxy: process.env.http_proxy,
        https_proxy: process.env.https_proxy,
    };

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
        projectId = (await projects.createProject("alice", { name: "Web Shop" })).id;
        delete process.env.HTTP_PROXY;
        delete process.env.HTTPS_PROXY;
        delete process.env.http_proxy;
        delete process.env.https_proxy;
        Notification.init();
        const app = express();
        app.use(
            express.raw({
                type: "*/*",
            })
        );
        app.post("/repos/:owner/:repo/dispatches", (req, res) => {
            received.push({
                path: req.path,
                headers: req.headers,
                rawBody: req.body.toString("utf8"),
                body: JSON.parse(req.body.toString("utf8")),
            });
            res.status(204).end();
        });
        app.post("/claude-routine", (req, res) => {
            received.push({
                path: req.path,
                headers: req.headers,
                rawBody: req.body.toString("utf8"),
                body: JSON.parse(req.body.toString("utf8")),
            });
            res.status(200).json({ type: "routine_fire", claude_code_session_id: "session_x", claude_code_session_url: "https://claude.ai/code/session_x" });
        });
        app.post("/webhook-autofix", (req, res) => {
            received.push({
                path: req.path,
                headers: req.headers,
                rawBody: req.body.toString("utf8"),
                body: JSON.parse(req.body.toString("utf8")),
            });
            res.status(200).json({ ok: true });
        });
        await new Promise((resolve) => {
            server = app.listen(0, resolve);
        });
        base = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        await testDb.destroy();
        for (const [k, v] of Object.entries(savedProxy)) {
            if (v !== undefined) {
                process.env[k] = v;
            }
        }
        Settings.stopCacheCleaner();
        server.closeAllConnections?.();
        server.close();
    });

    test("is registered in Notification.providerList", () => {
        assert.ok(Notification.providerList.aiAgentAutofix instanceof AIAgentAutofix);
    });

    test("dispatches GitHub repository_dispatch with <= 10 client_payload keys and dispatches once per issue", async () => {
        const provider = new AIAgentAutofix();
        const notif = {
            id: 1,
            autofixMode: "github_dispatch",
            autofixGithubApiBase: base,
            autofixGithubRepo: "digibranders/statusboard",
            autofixGithubToken: "ghp_test_token",
            autofixPreferredAgent: "claude",
            autofixCooldownMinutes: 60,
        };
        const meta = await issueMeta({
            kind: "error",
            error: {
                project: "web-api",
                change: "new",
                title: "ReferenceError: foo is not defined",
                type: "ReferenceError",
                message: "foo is not defined",
                level: "error",
                environment: "production",
                release: "1.0.0",
                stack: ["handler (src/app.js:12:3)"],
                breadcrumbs: [],
                url: "https://api.example.com/v1/test",
                link: "https://status.example.com/errors/77",
            },
        });

        const beforeCount = received.length;
        const msg1 = await provider.send(notif, "[web-api] New error", null, null, meta);
        assert.match(msg1, /Dispatched 'statusboard-alert'/);
        assert.strictEqual(received.length, beforeCount + 1);

        const req1 = received.at(-1);
        assert.strictEqual(req1.path, "/repos/digibranders/statusboard/dispatches");
        assert.strictEqual(req1.headers.authorization, "Bearer ghp_test_token");
        assert.strictEqual(req1.body.event_type, "statusboard-alert");
        assert.ok(Object.keys(req1.body.client_payload).length <= 10);
        assert.strictEqual(req1.body.client_payload.error.issueId, meta.issueId);

        // A second alert for the same issue is deduplicated by the claim
        const msg2 = await provider.send(notif, "[web-api] New error", null, null, meta);
        assert.match(msg2, /Already dispatched/);
        assert.strictEqual(received.length, beforeCount + 1);

        // Manual trigger bypasses cooldown
        await provider.send(notif, "[web-api] Manual", null, null, { ...meta, manualTrigger: true });
        assert.strictEqual(received.length, beforeCount + 2);
    });

    test("skips monitor_up recovery by default and skips monitor_down in routine mode", async () => {
        const provider = new AIAgentAutofix();
        const notif = {
            id: 2,
            autofixMode: "claude_routine",
            autofixEndpointUrl: `${base}/claude-routine`,
            autofixBearerToken: "routine-secret",
            autofixGithubRepo: "acme/web",
        };
        const monitor = { id: 5, name: "Auth API", type: "http", url: "https://auth.example.com" };

        const upRes = await provider.send(notif, "Recovered", monitor, { status: UP, msg: "200 OK" }, null);
        assert.match(upRes, /Skipped recovery/);

        const beforeCount = received.length;
        const downRes = await provider.send(notif, "500 Error", monitor, { status: DOWN, msg: "500 Internal Server Error" }, null);
        assert.strictEqual(downRes, "Skipped: the Claude routine mode handles error tracking alerts only.");
        const noRepo = await provider.send({ ...notif, id: 22, autofixGithubRepo: "" }, "500 Error", monitor, { status: DOWN, msg: "x" }, null);
        assert.match(noRepo, /^Skipped: the Claude routine mode/);
        assert.strictEqual(received.length, beforeCount);
    });

    test("webhook_autofix still dispatches monitor_down alerts", async () => {
        const provider = new AIAgentAutofix();
        const notif = { id: 21, autofixMode: "webhook_autofix", autofixEndpointUrl: `${base}/webhook-autofix` };
        const monitor = { id: 6, name: "Auth API", type: "http", url: "https://auth.example.com" };
        const beforeCount = received.length;
        const res = await provider.send(notif, "500 Error", monitor, { status: DOWN, msg: "500" }, null);
        assert.match(res, /Dispatched alert to AI Auto-Fix webhook/);
        assert.strictEqual(received.length, beforeCount + 1);
    });

    const routineErrorMeta = {
        kind: "error",
        error: {
            project: "web",
            change: "new",
            title: "TypeError: x is undefined",
            type: "TypeError",
            message: "x is undefined",
            level: "error",
            environment: "production",
            release: "2.0.0",
            stack: Array.from({ length: 12 }, (_, i) => `frame${i} (src/a.js:${i}:1)`),
            breadcrumbs: [{ message: "clicked secret-breadcrumb-button" }],
            user: { email: "victim@example.com" },
            url: "https://app.example.com/page?token=abc123",
            link: "https://status.example.com/errors/42?session=zzz#frag",
        },
    };
    const routineNotif = () => ({
        id: 9,
        autofixMode: "claude_routine",
        autofixEndpointUrl: `${base}/claude-routine`,
        autofixBearerToken: "routine-secret",
        autofixGithubRepo: "acme/web",
    });

    test("claude_routine posts {text} with anthropic-version and beta headers", async () => {
        const provider = new AIAgentAutofix();
        const meta = await issueMeta(routineErrorMeta);
        await provider.send(routineNotif(), "[web] New error", null, null, meta);
        const req = received.at(-1);
        assert.deepStrictEqual(Object.keys(req.body), ["text"]);
        assert.strictEqual(req.headers["anthropic-version"], "2023-06-01");
        assert.strictEqual(req.headers["anthropic-beta"], "experimental-cc-routine-2026-04-01");
        assert.ok(req.body.text.includes(`"issueId": ${meta.issueId}`));
        assert.ok(req.body.text.includes("acme/web"));
        assert.ok(!req.body.text.includes("secret-breadcrumb-button"));
        assert.ok(!req.body.text.includes("victim@example.com"));
        assert.ok(!req.body.text.includes("token=abc123"));
        assert.ok(!req.body.text.includes("session=zzz"));
        assert.ok(!req.body.text.includes("frag"));
        assert.ok(req.body.text.includes("frame7") && !req.body.text.includes("frame8"));
    });

    test("claude_routine returns the session url from the reply", async () => {
        const provider = new AIAgentAutofix();
        const meta = await issueMeta(routineErrorMeta);
        const res = await provider.send(routineNotif(), "[web] New error", null, null, meta);
        assert.match(res, /Fired Claude session https:\/\/claude\.ai\/code\/session_x/);
        const note = await R.knex("error_activity").where({ issue_id: meta.issueId, kind: "autofix" }).first();
        assert.strictEqual(note.note, "https://claude.ai/code/session_x");
    });

    test("claude_routine without a repository throws and releases the claim", async () => {
        const provider = new AIAgentAutofix();
        const meta = await issueMeta(routineErrorMeta);
        const before = received.length;
        await assert.rejects(
            provider.send({ ...routineNotif(), autofixGithubRepo: "" }, "m", null, null, meta),
            /owner\/repo/
        );
        assert.strictEqual(received.length, before);
        assert.ok(await R.knex("error_activity").where({ issue_id: meta.issueId, kind: "autofix_failed" }).first());
        assert.match(await provider.send(routineNotif(), "m", null, null, meta), /Fired Claude session/);
    });

    test("the project's repository beats the channel's in the routine fire text, and the channel's is the fallback", async () => {
        const provider = new AIAgentAutofix();
        await provider.send(routineNotif(), "m", null, null, await issueMeta(routineErrorMeta, { repo: "proj/own" }));
        assert.ok(received.at(-1).body.text.includes("proj/own"));
        assert.ok(!received.at(-1).body.text.includes("acme/web"));
        await provider.send(routineNotif(), "m", null, null, await issueMeta(routineErrorMeta, { repo: "" }));
        assert.ok(received.at(-1).body.text.includes("acme/web"));
    });

    test("the project's repository is the github_dispatch target, and the channel's is the fallback", async () => {
        const provider = new AIAgentAutofix();
        const notif = {
            id: 12,
            autofixMode: "github_dispatch",
            autofixGithubApiBase: base,
            autofixGithubRepo: "chan/repo",
            autofixGithubToken: "ghp_test_token",
        };
        await provider.send(notif, "m", null, null, await issueMeta(routineErrorMeta, { repo: "proj/own" }));
        assert.strictEqual(received.at(-1).path, "/repos/proj/own/dispatches");
        await provider.send(notif, "m", null, null, await issueMeta(routineErrorMeta, { repo: "" }));
        assert.strictEqual(received.at(-1).path, "/repos/chan/repo/dispatches");
    });

    test("with no repository on the project or the channel, both modes still throw", async () => {
        const provider = new AIAgentAutofix();
        await assert.rejects(
            provider.send({ ...routineNotif(), autofixGithubRepo: "" }, "m", null, null, await issueMeta(routineErrorMeta, { repo: "" })),
            /Repository must be in 'owner\/repo' format\./
        );
        await assert.rejects(
            provider.send(
                { id: 13, autofixMode: "github_dispatch", autofixGithubApiBase: base, autofixGithubToken: "t" },
                "m",
                null,
                null,
                await issueMeta(routineErrorMeta, { repo: "" })
            ),
            /GitHub repository must be in 'owner\/repo' format\./
        );
    });

    test("claude_routine without a bearer token throws before any request and releases the claim", async () => {
        const provider = new AIAgentAutofix();
        const meta = await issueMeta(routineErrorMeta);
        const before = received.length;
        await assert.rejects(
            provider.send({ ...routineNotif(), autofixBearerToken: "  " }, "m", null, null, meta),
            /Bearer token is required for the Claude routine mode\./
        );
        assert.strictEqual(received.length, before);
        assert.ok(await R.knex("error_activity").where({ issue_id: meta.issueId, kind: "autofix_failed" }).first());
    });

    test("skips error alert without error details", async () => {
        const provider = new AIAgentAutofix();
        const before = received.length;
        const res = await provider.send(routineNotif(), "[web] Many new errors", null, null, { kind: "error", issueId: 1, error: null });
        assert.match(res, /Skipped/);
        assert.strictEqual(received.length, before);
    });

    test("skips error alert whose verdict is skip", async () => {
        const provider = new AIAgentAutofix();
        const meta = await issueMeta(routineErrorMeta, { autofix: { verdict: "skip", category: "infra", reason: "x" } });
        const before = received.length;
        assert.strictEqual(await provider.send(routineNotif(), "m", null, null, meta), "Skipped: infra");
        assert.strictEqual(received.length, before);
        assert.strictEqual(await R.knex("error_activity").where({ issue_id: meta.issueId }).first(), undefined);
    });

    test("manual dispatch force-claims: a second forced dispatch writes a second autofix row", async () => {
        const provider = new AIAgentAutofix();
        const meta = await issueMeta(routineErrorMeta, { autofix: undefined, manualTrigger: true, monitorName: "Manual Rows" });
        const before = received.length;
        await provider.send(routineNotif(), "m", null, null, meta);
        await provider.send(routineNotif(), "m", null, null, meta);
        assert.strictEqual(received.length, before + 2);
        assert.strictEqual((await R.knex("error_activity").where({ issue_id: meta.issueId, kind: "autofix" })).length, 2);
    });

    test("manual dispatch is capped at 10 per project per hour in the same window as automatic ones", async () => {
        const provider = new AIAgentAutofix();
        const before = received.length;
        const name = "Manual Cap Project";
        for (let i = 0; i < 5; i++) {
            await provider.send(routineNotif(), "m", null, null, await issueMeta(routineErrorMeta, { monitorName: name }));
        }
        const auto = await provider.send(routineNotif(), "m", null, null, await issueMeta(routineErrorMeta, { monitorName: name }));
        assert.match(auto, /^Skipped: too many auto-fixes/);
        const results = [];
        for (let i = 0; i < 6; i++) {
            const meta = await issueMeta(routineErrorMeta, { monitorName: name, autofix: undefined, manualTrigger: true });
            results.push(await provider.send(routineNotif(), "m", null, null, meta));
        }
        assert.ok(results.slice(0, 5).every((r) => /Fired Claude session/.test(r)));
        assert.strictEqual(results[5], "Skipped: hourly auto-fix limit reached for this project.");
        assert.strictEqual(received.length, before + 10);
    });

    test("a manual dispatch past the cap writes no activity", async () => {
        const provider = new AIAgentAutofix();
        const name = "Manual Cap Rows";
        for (let i = 0; i < 10; i++) {
            await provider.send(routineNotif(), "m", null, null, await issueMeta(routineErrorMeta, { monitorName: name, manualTrigger: true, autofix: undefined }));
        }
        const meta = await issueMeta(routineErrorMeta, { monitorName: name, manualTrigger: true, autofix: undefined });
        assert.match(await provider.send(routineNotif(), "m", null, null, meta), /^Skipped: hourly auto-fix limit/);
        assert.strictEqual(await R.knex("error_activity").where({ issue_id: meta.issueId }).first(), undefined);
    });

    test("a claim that throws releases the cap slot and rethrows", async () => {
        const provider = new AIAgentAutofix();
        const name = "Claim Throws Project";
        const meta = await issueMeta(routineErrorMeta, { monitorName: name });
        await R.knex.schema.renameTable("error_activity", "error_activity_off");
        try {
            await assert.rejects(provider.send(routineNotif(), "m", null, null, meta));
        } finally {
            await R.knex.schema.renameTable("error_activity_off", "error_activity");
        }
        assert.strictEqual(provider.firesByProject.get(name).length, 0);
    });

    test("sixth fire within an hour for one project is skipped", async () => {
        const provider = new AIAgentAutofix();
        const before = received.length;
        const results = [];
        for (let i = 0; i < 6; i++) {
            const meta = await issueMeta(routineErrorMeta, { monitorName: "Burst Project" });
            results.push(await provider.send(routineNotif(), "m", null, null, meta));
        }
        assert.strictEqual(received.length, before + 5);
        assert.match(results[5], /^Skipped/);
        const other = await issueMeta(routineErrorMeta, { monitorName: "Other Project" });
        assert.match(await provider.send(routineNotif(), "m", null, null, other), /Fired Claude session/);
    });

    test("concurrent alerts for one project fire at most 5 times", async () => {
        const provider = new AIAgentAutofix();
        const before = received.length;
        const metas = [];
        for (let i = 0; i < 8; i++) {
            metas.push(await issueMeta(routineErrorMeta, { monitorName: "Concurrent Project" }));
        }
        await Promise.all(metas.map((meta) => provider.send(routineNotif(), "m", null, null, meta)));
        assert.strictEqual(received.length, before + 5);
    });

    test("a request for an incident summary needs no repository, and starts no fix workflow", async () => {
        const request = { incidentKey: "7@2026-12-22 10:00:00", title: "Shop", statusboardUrl: "", report: "x".repeat(50000) };
        const provider = new AIAgentAutofix();
        const routine = { autofixMode: "claude_routine", autofixEndpointUrl: `${base}/claude-routine`, autofixBearerToken: "t" };
        const { sessionUrl } = await provider.askForSummary(routine, request);
        assert.strictEqual(sessionUrl, "https://claude.ai/code/session_x");
        assert.match(received.at(-1).body.text, /^Statusboard request \(incident_summary\)[^]*7@2026-12-22 10:00:00/);
        assert.strictEqual(received.at(-1).body.text.length, 40000);
        await provider.askForSummary({ autofixGithubRepo: "acme/shop", autofixGithubToken: "t", autofixGithubApiBase: base }, request);
        assert.strictEqual(received.at(-1).body.event_type, "statusboard-incident-summary");
    });

    test("buildFireText never exceeds 65536 characters", () => {
        const provider = new AIAgentAutofix();
        const payload = provider.buildPayload({}, "m", null, null, {
            ...routineErrorMeta,
            issueId: 1,
            error: { ...routineErrorMeta.error, message: "x".repeat(100000) },
        }, "");
        assert.ok(provider.buildFireText(payload, "acme/web").length <= 65536);
    });

    test("signs webhook_autofix payloads with HMAC-SHA256", async () => {
        const provider = new AIAgentAutofix();
        const secret = "hmac-secret-123";
        const notif = {
            id: 3,
            autofixMode: "webhook_autofix",
            autofixEndpointUrl: `${base}/webhook-autofix`,
            autofixWebhookSecret: secret,
        };

        await provider.send(notif, "Test webhook", null, null, null);
        const req = received.at(-1);
        const expectedSig = "sha256=" + crypto.createHmac("sha256", secret).update(req.rawBody).digest("hex");
        assert.strictEqual(req.headers["x-statusboard-signature-256"], expectedSig);
        assert.strictEqual(req.body.event, "statusboard_alert");
    });
});
