const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const express = require("express");

const { Notification } = require("../../server/notification");
const AIAgentAutofix = require("../../server/notification-providers/ai-agent-autofix");
const { Settings } = require("../../server/settings");
const { DOWN, UP } = require("../../src/util");

describe("AIAgentAutofix cloud PR notification provider", () => {
    let server;
    let base;
    const received = [];
    const savedProxy = {
        HTTP_PROXY: process.env.HTTP_PROXY,
        HTTPS_PROXY: process.env.HTTPS_PROXY,
        http_proxy: process.env.http_proxy,
        https_proxy: process.env.https_proxy,
    };

    before(async () => {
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

    after(() => {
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

    test("dispatches GitHub repository_dispatch with <= 10 client_payload keys and enforces cooldown", async () => {
        const provider = new AIAgentAutofix();
        const notif = {
            id: 1,
            autofixMode: "github_dispatch",
            autofixGithubApiBase: base,
            autofixGithubRepo: "digibranders/status-board",
            autofixGithubToken: "ghp_test_token",
            autofixPreferredAgent: "claude",
            autofixCooldownMinutes: 60,
        };
        const meta = {
            kind: "error",
            issueId: 77,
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
        };

        const beforeCount = received.length;
        const msg1 = await provider.send(notif, "[web-api] New error", null, null, meta);
        assert.match(msg1, /Dispatched 'status-board-alert'/);
        assert.strictEqual(received.length, beforeCount + 1);

        const req1 = received.at(-1);
        assert.strictEqual(req1.path, "/repos/digibranders/status-board/dispatches");
        assert.strictEqual(req1.headers.authorization, "Bearer ghp_test_token");
        assert.strictEqual(req1.body.event_type, "status-board-alert");
        assert.ok(Object.keys(req1.body.client_payload).length <= 10);
        assert.strictEqual(req1.body.client_payload.error.issueId, 77);

        // Second alert within cooldown is deduplicated
        const msg2 = await provider.send(notif, "[web-api] New error", null, null, meta);
        assert.match(msg2, /cooldown/i);
        assert.strictEqual(received.length, beforeCount + 1);

        // Manual trigger bypasses cooldown
        await provider.send(notif, "[web-api] Manual", null, null, { ...meta, manualTrigger: true });
        assert.strictEqual(received.length, beforeCount + 2);
    });

    test("skips monitor_up recovery by default and dispatches monitor_down", async () => {
        const provider = new AIAgentAutofix();
        const notif = {
            id: 2,
            autofixMode: "claude_routine",
            autofixEndpointUrl: `${base}/claude-routine`,
            autofixBearerToken: "routine-secret",
        };
        const monitor = { id: 5, name: "Auth API", type: "http", url: "https://auth.example.com" };

        const upRes = await provider.send(notif, "Recovered", monitor, { status: UP, msg: "200 OK" }, null);
        assert.match(upRes, /Skipped recovery/);

        const beforeCount = received.length;
        const downRes = await provider.send(notif, "500 Error", monitor, { status: DOWN, msg: "500 Internal Server Error" }, null);
        assert.match(downRes, /Fired Claude session/);
        assert.strictEqual(received.length, beforeCount + 1);
        const req = received.at(-1);
        assert.strictEqual(req.headers.authorization, "Bearer routine-secret");
        assert.ok(req.body.text.includes('"monitorId": 5'));
    });

    const routineErrorMeta = {
        kind: "error",
        issueId: 42,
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
            link: "https://status.example.com/errors/42?session=zzz",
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
        await provider.send(routineNotif(), "[web] New error", null, null, routineErrorMeta);
        const req = received.at(-1);
        assert.deepStrictEqual(Object.keys(req.body), ["text"]);
        assert.strictEqual(req.headers["anthropic-version"], "2023-06-01");
        assert.strictEqual(req.headers["anthropic-beta"], "experimental-cc-routine-2026-04-01");
        assert.ok(req.body.text.includes('"issueId": 42'));
        assert.ok(req.body.text.includes("acme/web"));
        assert.ok(!req.body.text.includes("secret-breadcrumb-button"));
        assert.ok(!req.body.text.includes("victim@example.com"));
        assert.ok(!req.body.text.includes("token=abc123"));
        assert.ok(!req.body.text.includes("session=zzz"));
        assert.ok(req.body.text.includes("frame7") && !req.body.text.includes("frame8"));
    });

    test("claude_routine returns the session url from the reply", async () => {
        const provider = new AIAgentAutofix();
        const res = await provider.send(routineNotif(), "[web] New error", null, null, routineErrorMeta);
        assert.match(res, /Fired Claude session https:\/\/claude\.ai\/code\/session_x/);
    });

    test("buildFireText never exceeds 65536 characters", () => {
        const provider = new AIAgentAutofix();
        const payload = provider.buildPayload({}, "m", null, null, {
            ...routineErrorMeta,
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
        assert.strictEqual(req.body.event, "status_board_alert");
    });
});
