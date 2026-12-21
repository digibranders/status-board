const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const path = require("node:path");
const express = require("express");
const { R } = require("redbean-node");
const { nanoid } = require("nanoid");

const fs = require("node:fs");
const { auth } = require("../../server/better-auth");
const passwordHash = require("../../server/password-hash");
const TestDB = require("../mock-testdb");
const { createMcpOAuthRouter } = require("../../server/mcp/oauth");
const { createMcpRouter } = require("../../server/routers/mcp-router");
const { createV1ApiRouter } = require("../../server/routers/v1-api-router");
const { resetOAuthTableCache } = require("../../server/mcp/auth");
const projects = require("../../server/errors/projects");
const errorStore = require("../../server/errors/store");
const { Notification } = require("../../server/notification");

const testDb = new TestDB("./data/test-mcp-server");
const password = "Board-Test-8f4Q2xR9p";

/**
 * Create a test user and sign in via BetterAuth, returning its bearer token.
 * @param {string} username Username
 * @returns {Promise<{id: string, username: string, token: string}>} User credentials
 */
async function signUpAndIn(username) {
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => {
        throw new Error("offline");
    };
    let user;
    try {
        user = await auth().api.createUser({
            body: { name: username, email: `${username}@noreply.status-board.internal`, password, role: "admin", data: { username } },
        });
    } finally {
        globalThis.fetch = realFetch;
    }
    const response = await auth().api.signInUsername({ body: { username, password }, asResponse: true });
    return { id: user.user.id, username, token: response.headers.get("set-auth-token") };
}

/**
 * Send a JSON-RPC request to the `/mcp` endpoint.
 * @param {string} base Base URL
 * @param {?string} token Bearer credential
 * @param {string} method JSON-RPC method
 * @param {object} params JSON-RPC params
 * @param {number} id JSON-RPC id
 * @returns {Promise<{status: number, headers: Headers, body: unknown}>} Response
 */
async function mcpRpc(base, token, method, params = {}, id = 1) {
    const res = await fetch(`${base}/mcp`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    const text = await res.text();
    let json = null;
    try {
        json = JSON.parse(text);
    } catch (_) {
        json = text;
    }
    return { status: res.status, headers: res.headers, body: json };
}

/**
 * Spawn a stdio MCP child process, write JSON-RPC lines, and parse output lines.
 * @param {string} command Executable path
 * @param {string[]} args Arguments
 * @param {object} env Environment variables
 * @param {object[]} messages JSON-RPC payloads
 * @returns {Promise<{code: number, lines: object[], stderr: string}>} Child result
 */
function runStdioChild(command, args, env, messages) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe"] });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (d) => {
            stdout += d.toString("utf8");
        });
        child.stderr.on("data", (d) => {
            stderr += d.toString("utf8");
        });
        child.on("error", reject);
        child.on("close", (code) => {
            const lines = stdout
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter(Boolean)
                .map((l) => JSON.parse(l));
            resolve({ code, lines, stderr });
        });

        for (const msg of messages) {
            child.stdin.write(JSON.stringify(msg) + "\n");
        }
        setTimeout(() => child.stdin.end(), 350);
    });
}

describe("Status Board MCP server, OAuth 2.1, v1 REST API, and stdio bridges", () => {
    let server;
    let base;
    let alice;
    let bob;
    let aliceApiKey;
    let aliceMonitorId;
    let aliceProjectId;
    let aliceIssueId;

    before(async () => {
        fs.rmSync("./data/test-mcp-server", { recursive: true, force: true });
        resetOAuthTableCache();
        await testDb.create();
        alice = await signUpAndIn("alice_mcp");
        bob = await signUpAndIn("bob_mcp");

        // Create a Status Board uk<id>_<clear> API key for Alice
        const clear = nanoid(32);
        const hashed = await passwordHash.generate(clear);
        const [keyId] = await R.knex("api_key").insert({
            key: hashed,
            name: "mcp-test-key",
            user_id: alice.id,
            active: 1,
            created_date: new Date().toISOString(),
        });
        aliceApiKey = `uk${keyId}_${clear}`;

        [aliceMonitorId] = await R.knex("monitor").insert({
            name: "Checkout Service",
            user_id: alice.id,
            type: "http",
            url: "https://checkout.example.com/health",
            active: 1,
            basic_auth_pass: "super-secret-password",
            bearer_token: "super-secret-bearer",
        });
        await R.knex("monitor").insert({
            name: "Bob Private Service",
            user_id: bob.id,
            type: "http",
            url: "https://bob.example.com",
            active: 1,
        });

        await R.knex("heartbeat").insert({
            monitor_id: aliceMonitorId,
            status: 0,
            time: new Date().toISOString().slice(0, 19).replace("T", " ") + ".000",
            msg: "HTTP 502 Bad Gateway",
            important: true,
            ping: 42,
        });

        const project = await projects.createProject(alice.id, {
            name: "Checkout API",
            platform: "node",
            monitorId: aliceMonitorId,
        });
        aliceProjectId = project.id;
        const recorded = await errorStore.recordEvent(aliceProjectId, {
            eventId: "evt-mcp-1",
            level: "error",
            platform: "node",
            environment: "production",
            release: "v1.4.2",
            logger: "",
            transaction: "",
            fingerprint: [],
            message: "TypeError: Cannot read properties of undefined (reading 'total')",
            exceptions: [
                {
                    type: "TypeError",
                    value: "Cannot read properties of undefined (reading 'total')",
                    handled: false,
                    frames: [
                        {
                            filename: "server/checkout.js",
                            function: "calculateTotal",
                            lineno: 42,
                            colno: 15,
                            context_line: "return cart.total * 1.1;",
                            in_app: true,
                        },
                    ],
                },
            ],
            breadcrumbs: [{ category: "http", message: "POST /api/checkout" }],
            tags: { route: "/api/checkout" },
            user: { id: "user-9" },
            request: { url: "https://checkout.example.com/api/checkout" },
            contexts: {},
            extra: {},
        });
        aliceIssueId = recorded.issueId;

        const app = express();
        app.use(express.json());
        app.use(createMcpOAuthRouter());
        app.use(createV1ApiRouter());
        app.use(createMcpRouter());
        await new Promise((resolve) => {
            server = app.listen(0, resolve);
        });
        base = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        const { StatusBoardServer } = require("../../server/status-board-server");
        const sb = StatusBoardServer.getInstance();
        for (const m of Object.values(sb?.monitorList || {})) {
            await m.stop?.();
        }
        server.closeAllConnections?.();
        server.close();
        await testDb.destroy();
    });

    test("unauthenticated /mcp and /api/v1 requests return 401 with RFC 9728 WWW-Authenticate header", async () => {
        const resMcp = await mcpRpc(base, null, "tools/list");
        assert.strictEqual(resMcp.status, 401);
        assert.match(resMcp.headers.get("www-authenticate") || "", /resource_metadata=/);

        const resRest = await fetch(`${base}/api/v1/overview`);
        assert.strictEqual(resRest.status, 401);
    });

    test("MCP initialize, tools/list, resources/list, and prompts/list work with Status Board API key", async () => {
        const initRes = await mcpRpc(base, aliceApiKey, "initialize", {
            protocolVersion: "2025-03-26",
            capabilities: {},
            clientInfo: { name: "test-client", version: "1.0.0" },
        });
        assert.strictEqual(initRes.status, 200);
        assert.strictEqual(initRes.body.result.serverInfo.name, "status-board");

        const toolsRes = await mcpRpc(base, aliceApiKey, "tools/list", {}, 2);
        assert.strictEqual(toolsRes.status, 200);
        const toolNames = toolsRes.body.result.tools.map((t) => t.name);
        assert.ok(toolNames.includes("get_status_overview"));
        assert.ok(toolNames.includes("get_error_issue_details"));
        assert.ok(toolNames.includes("get_active_alerts_triage_bundle"));
        assert.ok(toolNames.includes("trigger_autofix_dispatch"));

        const overviewTool = toolsRes.body.result.tools.find((t) => t.name === "get_status_overview");
        assert.strictEqual(overviewTool._meta.ui.resourceUri, "ui://status-board/dashboard.html");
        assert.ok(overviewTool._meta["com.google.antigravity/ui"].entrypoints.length === 2);

        const uiRes = await mcpRpc(base, aliceApiKey, "resources/read", { uri: "ui://status-board/dashboard.html" }, 3);
        assert.strictEqual(uiRes.status, 200);
        assert.strictEqual(uiRes.body.result.contents[0].mimeType, "text/html;profile=mcp-app");
        assert.ok(uiRes.body.result.contents[0].text.includes("ui/initialize"));
        assert.ok(uiRes.body.result.contents[0].text.includes("window.openai"));
    });

    test("MCP tools enforce tenant isolation and redact monitor secrets", async () => {
        const overviewRes = await mcpRpc(base, aliceApiKey, "tools/call", { name: "get_status_overview", arguments: {} }, 10);
        assert.strictEqual(overviewRes.status, 200);
        const sc = overviewRes.body.result.structuredContent;
        assert.strictEqual(sc.counts.totalMonitors, 1);
        assert.strictEqual(sc.counts.down, 1);
        assert.strictEqual(sc.counts.unresolvedErrors, 1);
        assert.strictEqual(sc.monitors[0].id, aliceMonitorId);

        const detailsRes = await mcpRpc(
            base,
            aliceApiKey,
            "tools/call",
            { name: "get_monitor_details", arguments: { monitorId: aliceMonitorId } },
            11
        );
        const monitorJson = JSON.stringify(detailsRes.body.result.structuredContent);
        assert.ok(!monitorJson.includes("super-secret-password"));
        assert.ok(!monitorJson.includes("super-secret-bearer"));

        // Bob cannot access Alice's monitor or error issue
        const bobDenied = await mcpRpc(
            base,
            bob.token,
            "tools/call",
            { name: "get_monitor_details", arguments: { monitorId: aliceMonitorId } },
            12
        );
        assert.strictEqual(bobDenied.body.result.isError, true);

        const bobErrDenied = await mcpRpc(
            base,
            bob.token,
            "tools/call",
            { name: "get_error_issue_details", arguments: { issueId: aliceIssueId } },
            13
        );
        assert.strictEqual(bobErrDenied.body.result.isError, true);
    });

    test("error triage, notes, resolution, incident ack, and pause/resume work via MCP and REST", async () => {
        const triageRes = await mcpRpc(
            base,
            aliceApiKey,
            "tools/call",
            { name: "get_active_alerts_triage_bundle", arguments: {} },
            20
        );
        const bundle = triageRes.body.result.structuredContent;
        assert.strictEqual(bundle.failingMonitorCount, 1);
        assert.strictEqual(bundle.detailedErrors.length, 1);
        assert.ok(bundle.detailedErrors[0].formattedStack[0].includes("calculateTotal"));

        const noteRes = await mcpRpc(
            base,
            aliceApiKey,
            "tools/call",
            { name: "add_error_note", arguments: { issueId: aliceIssueId, note: "Opened PR #42" } },
            21
        );
        assert.strictEqual(noteRes.body.result.structuredContent.ok, true);

        const resolveRes = await mcpRpc(
            base,
            aliceApiKey,
            "tools/call",
            { name: "update_error_issues", arguments: { issueIds: [aliceIssueId], action: "resolved" } },
            22
        );
        assert.strictEqual(resolveRes.body.result.structuredContent.ok, true);

        const restIssue = await fetch(`${base}/api/v1/errors/issues/${aliceIssueId}`, {
            headers: { Authorization: `Bearer ${aliceApiKey}` },
        }).then((r) => r.json());
        assert.strictEqual(restIssue.issue.status, "resolved");
        assert.ok(restIssue.activity.some((a) => a.note === "Opened PR #42"));

        const pauseRes = await fetch(`${base}/api/v1/monitors/${aliceMonitorId}/pause`, {
            method: "POST",
            headers: { Authorization: `Bearer ${aliceApiKey}` },
        }).then((r) => r.json());
        assert.strictEqual(pauseRes.monitor.active, false);

        const resumeRes = await fetch(`${base}/api/v1/monitors/${aliceMonitorId}/resume`, {
            method: "POST",
            headers: { Authorization: `Bearer ${aliceApiKey}` },
        }).then((r) => r.json());
        assert.strictEqual(resumeRes.monitor.active, true);

        const pauseAgain = await fetch(`${base}/api/v1/monitors/${aliceMonitorId}/pause`, {
            method: "POST",
            headers: { Authorization: `Bearer ${aliceApiKey}` },
        }).then((r) => r.json());
        assert.strictEqual(pauseAgain.monitor.active, false);
    });

    test("full OAuth 2.1 DCR + PKCE S256 + RFC 8707 audience check works end-to-end", async () => {
        const prMeta = await fetch(`${base}/.well-known/oauth-protected-resource`).then((r) => r.json());
        assert.strictEqual(prMeta.resource, `${base}/mcp`);

        const asMeta = await fetch(`${base}/.well-known/oauth-authorization-server`).then((r) => r.json());
        assert.strictEqual(asMeta.registration_endpoint, `${base}/oauth/register`);

        const reg = await fetch(asMeta.registration_endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                client_name: "ChatGPT Connector",
                redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
                token_endpoint_auth_method: "none",
            }),
        }).then((r) => r.json());
        assert.ok(reg.client_id.startsWith("sbmcp_cid_"));

        const verifier = crypto.randomBytes(32).toString("base64url");
        const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");

        const authPost = await fetch(asMeta.authorization_endpoint, {
            method: "POST",
            redirect: "manual",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                client_id: reg.client_id,
                redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
                state: "xyz123",
                scope: "mcp:read mcp:write",
                code_challenge: challenge,
                code_challenge_method: "S256",
                resource: `${base}/mcp`,
                username: alice.username,
                password,
                decision: "allow",
            }),
        });
        assert.strictEqual(authPost.status, 302);
        const location = new URL(authPost.headers.get("location"));
        assert.strictEqual(location.searchParams.get("state"), "xyz123");
        const code = location.searchParams.get("code");
        assert.ok(code);

        const tokenRes = await fetch(asMeta.token_endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                grant_type: "authorization_code",
                client_id: reg.client_id,
                redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
                code,
                code_verifier: verifier,
                resource: `${base}/mcp`,
            }),
        }).then((r) => r.json());
        assert.ok(tokenRes.access_token.startsWith("sbmcp_at_"));
        assert.ok(tokenRes.refresh_token.startsWith("sbmcp_rt_"));

        const mcpWithOauth = await mcpRpc(base, tokenRes.access_token, "tools/call", { name: "list_monitors", arguments: {} }, 99);
        assert.strictEqual(mcpWithOauth.status, 200);
        assert.strictEqual(mcpWithOauth.body.result.structuredContent.monitors.length, 1);

        // Refresh token rotation
        const refreshed = await fetch(asMeta.token_endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                grant_type: "refresh_token",
                client_id: reg.client_id,
                refresh_token: tokenRes.refresh_token,
            }),
        }).then((r) => r.json());
        assert.ok(refreshed.access_token.startsWith("sbmcp_at_"));
        assert.notStrictEqual(refreshed.access_token, tokenRes.access_token);
    });

    test("report_autofix_result validates the PR link, accepts one report per dispatch and notifies non auto-fix channels", async () => {
        Notification.init();
        const received = [];
        const hook = express();
        hook.use(express.json());
        hook.post("/", (req, res) => {
            received.push(req.body.msg);
            res.end("ok");
        });
        let hookServer;
        await new Promise((resolve) => {
            hookServer = hook.listen(0, resolve);
        });
        try {
            const url = `http://127.0.0.1:${hookServer.address().port}/`;
            const insert = (name, config) =>
                R.knex("notification").insert({ name, user_id: alice.id, active: true, config: JSON.stringify({ name, ...config }) });
            const [webhookId] = await insert("report-hook", { type: "webhook", webhookURL: url, webhookContentType: "json" });
            const [agentId] = await insert("report-agent", { type: "aiAgentAutofix", mode: "webhook", webhookURL: url, autofixGithubRepo: "acme/checkout" });
            await R.knex("error_project")
                .where({ id: aliceProjectId })
                .update({ notification_ids: JSON.stringify([webhookId, agentId]) });
            const [issueId] = await R.knex("error_issue").insert({
                project_id: aliceProjectId,
                fingerprint: "report-autofix",
                title: "Report me",
                first_seen: "2026-12-18 10:00:00",
                last_seen: "2026-12-18 10:00:00",
                event_count: 1,
            });
            await errorStore.logActivity(R.knex, issueId, "autofix");

            const call = (args, id) =>
                mcpRpc(base, aliceApiKey, "tools/call", { name: "report_autofix_result", arguments: { issueId, ...args } }, id).then(
                    (r) => r.body.result
                );
            const prUrl = "https://github.com/acme/checkout/pull/42";

            const bad = await call({ outcome: "pr_opened", prUrl: "https://evil.example/acme/checkout/pull/42", summary: "x" }, 60);
            assert.strictEqual(bad.isError, true);
            assert.match(bad.content[0].text, /prUrl must be a GitHub pull request URL/);

            const elsewhere = await call({ outcome: "pr_opened", prUrl: "https://github.com/evil/phish/pull/1", summary: "x" }, 63);
            assert.strictEqual(elsewhere.isError, true);
            assert.match(elsewhere.content[0].text, /one of your auto-fix channels/);

            const ok = await call({ outcome: "pr_opened", prUrl, summary: "Guarded the cart" }, 61);
            assert.strictEqual(ok.structuredContent.notified, true);
            assert.strictEqual(received.length, 1);
            assert.ok(received[0].startsWith("[Checkout API] Fix PR ready for review: Report me\n"));
            assert.ok(received[0].endsWith(prUrl));
            const logged = await R.knex("error_activity").where({ issue_id: issueId, kind: "autofix_pr" }).first();
            assert.strictEqual(logged.note, `${prUrl}\nGuarded the cart`);

            const again = await call({ outcome: "no_fix", summary: "again" }, 62);
            assert.strictEqual(again.isError, true);
            assert.match(again.content[0].text, /No auto-fix is waiting for a report on this issue/);
            assert.strictEqual(received.length, 1);

            const rest = await fetch(`${base}/api/v1/errors/issues/${issueId}/autofix-result`, {
                method: "POST",
                headers: { Authorization: `Bearer ${aliceApiKey}`, "Content-Type": "application/json" },
                body: JSON.stringify({ outcome: "no_fix" }),
            });
            assert.strictEqual(rest.status, 400);
        } finally {
            await new Promise((resolve) => hookServer.close(resolve));
        }
    });

    test("trigger_autofix_dispatch for an issue fires the project's repository", async () => {
        Notification.init();
        const fired = [];
        const routine = express();
        routine.use(express.json());
        routine.post("/", (req, res) => {
            fired.push(req.body.text);
            res.json({ claude_code_session_url: "https://claude.ai/code/session_repo" });
        });
        let routineServer;
        await new Promise((resolve) => {
            routineServer = routine.listen(0, resolve);
        });
        try {
            const [channelId] = await R.knex("notification").insert({
                name: "repo-routine",
                user_id: alice.id,
                active: true,
                config: JSON.stringify({
                    name: "repo-routine",
                    type: "aiAgentAutofix",
                    autofixMode: "claude_routine",
                    autofixEndpointUrl: `http://127.0.0.1:${routineServer.address().port}/`,
                    autofixBearerToken: "routine-secret",
                    autofixGithubRepo: "chan/fallback",
                }),
            });
            const [issueId] = await R.knex("error_issue").insert({
                project_id: aliceProjectId,
                fingerprint: "manual-repo",
                title: "Manual repo",
                first_seen: "2026-12-18 10:00:00",
                last_seen: "2026-12-18 10:00:00",
                event_count: 1,
            });
            const call = (id) =>
                mcpRpc(base, aliceApiKey, "tools/call", { name: "trigger_autofix_dispatch", arguments: { issueId, notificationId: channelId } }, id).then(
                    (r) => r.body.result
                );

            await R.knex("error_project").where({ id: aliceProjectId }).update({ github_repo: "proj/own" });
            const own = await call(70);
            assert.strictEqual(own.structuredContent.ok, true);
            assert.ok(fired[0].includes("proj/own") && !fired[0].includes("chan/fallback"));

            await R.knex("error_project").where({ id: aliceProjectId }).update({ github_repo: "" });
            const fallback = await call(71);
            assert.strictEqual(fallback.structuredContent.ok, true);
            assert.ok(fired[1].includes("chan/fallback"));
        } finally {
            await R.knex("error_project").where({ id: aliceProjectId }).update({ github_repo: "" });
            await new Promise((resolve) => routineServer.close(resolve));
        }
    });

    test("plugin stdio-bridge.mjs and standalone status-board-mcp CLI both work over stdio", async () => {
        const bridgeScript = path.resolve(__dirname, "../../plugins/status-board/mcp/stdio-bridge.mjs");
        const bridgeOut = await runStdioChild(
            process.execPath,
            [bridgeScript],
            { STATUS_BOARD_URL: base, STATUS_BOARD_API_KEY: aliceApiKey },
            [
                { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "stdio-test", version: "1.0.0" } } },
                { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_error_projects", arguments: {} } },
            ]
        );
        assert.strictEqual(bridgeOut.code, 0);
        assert.strictEqual(bridgeOut.lines.length, 2);
        assert.strictEqual(bridgeOut.lines[1].result.structuredContent.projects[0].name, "Checkout API");

        const cliScript = path.resolve(__dirname, "../../packages/status-board-mcp/bin/status-board-mcp.js");
        const cliOut = await runStdioChild(
            process.execPath,
            [cliScript, `--url=${base}`, `--api-key=${aliceApiKey}`],
            {},
            [
                { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "cli-test", version: "1.0.0" } } },
                { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_monitors", arguments: {} } },
            ]
        );
        assert.strictEqual(cliOut.code, 0);
        assert.strictEqual(cliOut.lines.length, 2);
        assert.strictEqual(cliOut.lines[1].result.structuredContent.monitors[0].id, aliceMonitorId);
    });
});
