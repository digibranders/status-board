const crypto = require("node:crypto");
const express = require("express");
const dayjs = require("dayjs");
const { R } = require("redbean-node");
const { escape: htmlEscape } = require("html-escaper");
const { Settings } = require("../settings");
const { checkPassword, getDisableAuthSession, getSession } = require("../better-auth");
const { adminOwnerOf } = require("../team/access");
const {
    hashToken,
    getRequestOrigin,
    normalizeResourceUrl,
    ensureOAuthTables,
    verifyStatusboardApiKey,
} = require("./auth");

const CODE_TTL_MINUTES = 10;
const ACCESS_TOKEN_TTL_SECONDS = 3600;
const REFRESH_TOKEN_TTL_DAYS = 30;
const DEFAULT_SCOPES = ["mcp:read", "mcp:write"];
// Granted only when the app asks for it, and the consent page then says so
const ALLOWED_SCOPES = [...DEFAULT_SCOPES, "mcp:manage"];

/**
 * Escape HTML special characters safely.
 * @param {unknown} value Text to escape
 * @returns {string} Escaped HTML
 */
function esc(value) {
    return htmlEscape(String(value ?? ""));
}

/**
 * Validate an OAuth redirect URI (HTTPS, localhost/127.0.0.1 HTTP, or desktop deep-link scheme).
 * Rejects javascript:, data:, vbscript:, and wildcard/fragment URIs.
 * @param {string} uri Redirect URI candidate
 * @returns {boolean} True when acceptable
 */
function isValidRedirectUri(uri) {
    if (typeof uri !== "string" || uri.length > 1000) {
        return false;
    }
    try {
        const parsed = new URL(uri);
        if (parsed.hash) {
            return false;
        }
        if (parsed.protocol === "https:") {
            return Boolean(parsed.hostname);
        }
        if (parsed.protocol === "http:") {
            return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]";
        }
        // Native app custom URI schemes for desktop coding agents (e.g., cursor://, vscode://, claude://)
        return /^[a-z][a-z0-9+.-]*:$/.test(parsed.protocol) && !["javascript:", "data:", "vbscript:", "file:"].includes(parsed.protocol);
    } catch (_) {
        return false;
    }
}

/**
 * Compute base64url(SHA-256(verifier)) for PKCE S256 verification.
 * @param {string} verifier Code verifier
 * @returns {string} Base64url digest
 */
function pkceS256(verifier) {
    return crypto.createHash("sha256").update(verifier).digest("base64url");
}

/**
 * Normalize requested scopes down to supported scopes.
 * @param {unknown} rawScope Space-separated scopes
 * @returns {string} Space-separated granted scopes
 */
function normalizeScopes(rawScope) {
    const requested = typeof rawScope === "string" ? rawScope.split(/\s+/).filter(Boolean) : [];
    const granted = requested.filter((s) => ALLOWED_SCOPES.includes(s));
    return (granted.length > 0 ? granted : DEFAULT_SCOPES).join(" ");
}

/**
 * Render the OAuth 2.1 authorization / consent HTML page.
 * @param {object} params Template parameters
 * @param {string} params.clientName OAuth client name
 * @param {string} params.clientId OAuth client ID
 * @param {string} params.redirectUri Redirect URI
 * @param {string} params.state OAuth state
 * @param {string} params.scope Space-separated scopes
 * @param {string} params.codeChallenge PKCE code challenge
 * @param {string} params.codeChallengeMethod PKCE method
 * @param {string} params.resource Target resource URL
 * @param {?string} params.signedInUser Signed-in username if session cookie is present
 * @param {string} params.errorMsg Error message to show
 * @returns {string} Complete HTML document
 */
function renderAuthorizePage({
    clientName,
    clientId,
    redirectUri,
    state,
    scope,
    codeChallenge,
    codeChallengeMethod,
    resource,
    signedInUser,
    errorMsg,
}) {
    const hidden = (name, value) =>
        `<input type="hidden" name="${esc(name)}" value="${esc(value ?? "")}">`;

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Authorize ${esc(clientName)} — Statusboard MCP</title>
<style>
  :root { color-scheme: light dark; --bg: #0b1020; --card: #121a2f; --text: #eef2ff; --muted: #9aa7c7; --border: #253252; --accent: #10b981; --accent-text: #042f2e; --danger: #ef4444; }
  @media (prefers-color-scheme: light) { :root { --bg: #f4f6fb; --card: #ffffff; --text: #111827; --muted: #4b5563; --border: #d1d5db; --accent: #059669; --accent-text: #ffffff; --danger: #dc2626; } }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); min-height: 100vh; display: grid; place-items: center; padding: 20px; }
  .card { width: 100%; max-width: 440px; background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 24px; box-shadow: 0 20px 50px rgba(0,0,0,.22); }
  h1 { margin: 0 0 6px; font-size: 1.25rem; }
  p { margin: 0 0 16px; color: var(--muted); font-size: 0.92rem; line-height: 1.45; }
  .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--border); font-size: 0.78rem; color: var(--muted); margin-bottom: 14px; }
  .scopes { border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; margin-bottom: 16px; font-size: 0.88rem; }
  .scopes li { margin: 4px 0; }
  label { display: block; font-size: 0.85rem; font-weight: 600; margin: 12px 0 6px; }
  input[type="text"], input[type="password"] { width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--border); background: transparent; color: var(--text); font-size: 0.95rem; }
  .err { background: rgba(239,68,68,.12); border: 1px solid var(--danger); color: var(--danger); padding: 10px 12px; border-radius: 8px; font-size: 0.88rem; margin-bottom: 14px; }
  .actions { display: flex; gap: 10px; margin-top: 18px; }
  button { flex: 1; padding: 11px 14px; border-radius: 8px; border: 1px solid var(--border); font-weight: 600; font-size: 0.94rem; cursor: pointer; background: transparent; color: var(--text); }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: transparent; }
</style>
</head>
<body>
  <main class="card">
    <span class="badge">Statusboard MCP • OAuth 2.1</span>
    <h1>Authorize ${esc(clientName)}</h1>
    <p><strong>${esc(clientName)}</strong> wants access to your Statusboard monitors, incidents, and error tracking projects.</p>
    ${errorMsg ? `<div class="err">${esc(errorMsg)}</div>` : ""}
    <div class="scopes">
      <strong>Requested permissions:</strong>
      <ul>
        <li><code>mcp:read</code> — Read monitors, heartbeats, status pages, incidents, and error stack traces</li>
        <li><code>mcp:write</code> — Acknowledge/snooze incidents, update error issue status, and post notes</li>
        ${normalizeScopes(scope).split(" ").includes("mcp:manage") ? "<li><code>mcp:manage</code>: Create, change and delete monitors</li>" : ""}
      </ul>
    </div>
    <form method="POST" action="/oauth/authorize">
      ${hidden("client_id", clientId)}
      ${hidden("redirect_uri", redirectUri)}
      ${hidden("state", state)}
      ${hidden("scope", scope)}
      ${hidden("code_challenge", codeChallenge)}
      ${hidden("code_challenge_method", codeChallengeMethod)}
      ${hidden("resource", resource)}
      ${
          signedInUser
              ? `<p>Signed in as <strong>${esc(signedInUser)}</strong>.</p>`
              : `<label for="username">Username (or leave blank if using API key)</label>
                 <input id="username" name="username" type="text" autocomplete="username">
                 <label for="password">Password or Statusboard API Key</label>
                 <input id="password" name="password" type="password" autocomplete="current-password" required>`
      }
      <div class="actions">
        <button type="submit" name="decision" value="deny">Deny</button>
        <button type="submit" name="decision" value="allow" class="primary">Authorize</button>
      </div>
    </form>
  </main>
</body>
</html>`;
}

/**
 * Create the Express router implementing OAuth 2.1 + RFC 9728 + RFC 8414 + RFC 7591 for remote MCP clients
 * (ChatGPT, Claude.ai, Gemini, Codex, Claude Code).
 * @returns {express.Router} Express router
 */
function createMcpOAuthRouter() {
    const router = express.Router();

    router.use(["/.well-known/oauth-protected-resource", "/.well-known/oauth-authorization-server", "/oauth"], (req, res, next) => {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept");
        if (req.path === "/oauth/authorize") {
            // Allow the post-authorize 302 redirect back to external OAuth client redirect URIs
            res.setHeader("Content-Security-Policy", "base-uri 'self'; object-src 'none'");
        }
        if (req.method === "OPTIONS") {
            res.status(204).end();
            return;
        }
        next();
    });

    router.use(express.urlencoded({ extended: false }));

    const protectedResourceMetadata = async (req, res) => {
        const origin = await getRequestOrigin(req);
        res.json({
            resource: `${origin}/mcp`,
            authorization_servers: [origin],
            scopes_supported: ALLOWED_SCOPES,
            bearer_methods_supported: ["header"],
        });
    };

    // RFC 9728 Protected Resource Metadata (root and /mcp suffix forms)
    router.get("/.well-known/oauth-protected-resource", protectedResourceMetadata);
    router.get("/.well-known/oauth-protected-resource/mcp", protectedResourceMetadata);

    // RFC 8414 Authorization Server Metadata
    router.get("/.well-known/oauth-authorization-server", async (req, res) => {
        const origin = await getRequestOrigin(req);
        res.json({
            issuer: origin,
            authorization_endpoint: `${origin}/oauth/authorize`,
            token_endpoint: `${origin}/oauth/token`,
            registration_endpoint: `${origin}/oauth/register`,
            revocation_endpoint: `${origin}/oauth/revoke`,
            scopes_supported: ALLOWED_SCOPES,
            response_types_supported: ["code"],
            grant_types_supported: ["authorization_code", "refresh_token"],
            token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
            code_challenge_methods_supported: ["S256"],
        });
    });

    // RFC 7591 Dynamic Client Registration
    router.post("/oauth/register", async (req, res) => {
        try {
            await ensureOAuthTables();
            const body = req.body ?? {};
            const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris.filter(isValidRedirectUri) : [];
            if (redirectUris.length === 0) {
                res.status(400).json({
                    error: "invalid_redirect_uri",
                    error_description: "At least one valid HTTPS, localhost, or native redirect_uri is required.",
                });
                return;
            }
            const authMethod = ["none", "client_secret_post", "client_secret_basic"].includes(body.token_endpoint_auth_method)
                ? body.token_endpoint_auth_method
                : "none";
            const clientId = `sbmcp_cid_${crypto.randomBytes(16).toString("hex")}`;
            const clientSecret = authMethod === "none" ? null : `sbmcp_sec_${crypto.randomBytes(24).toString("hex")}`;
            const clientName = String(body.client_name || "MCP Client").slice(0, 200);

            await R.knex("mcp_oauth_client").insert({
                client_id: clientId,
                client_secret_hash: clientSecret ? hashToken(clientSecret) : null,
                client_name: clientName,
                redirect_uris: JSON.stringify(redirectUris),
                token_endpoint_auth_method: authMethod,
                created_at: new Date().toISOString(),
            });

            res.status(201).json({
                client_id: clientId,
                ...(clientSecret ? { client_secret: clientSecret } : {}),
                client_name: clientName,
                redirect_uris: redirectUris,
                token_endpoint_auth_method: authMethod,
                grant_types: ["authorization_code", "refresh_token"],
                response_types: ["code"],
            });
        } catch (error) {
            res.status(500).json({ error: "server_error", error_description: error.message });
        }
    });

    /**
     * Resolve a dynamically registered client and validate its redirect URI.
     * @param {unknown} clientId Client identifier
     * @param {unknown} redirectUri Redirect URI
     * @returns {Promise<?object>} Client descriptor or null
     */
    async function resolveClient(clientId, redirectUri) {
        await ensureOAuthTables();
        const row = await R.knex("mcp_oauth_client").where({ client_id: String(clientId || "") }).first();
        if (!row) {
            return null;
        }
        const allowedUris = JSON.parse(row.redirect_uris || "[]");
        if (!allowedUris.includes(redirectUri)) {
            return null;
        }
        return {
            clientId: row.client_id,
            clientName: row.client_name,
            clientSecretHash: row.client_secret_hash,
            authMethod: row.token_endpoint_auth_method,
        };
    }

    router.get("/oauth/authorize", async (req, res) => {
        try {
            const {
                client_id: clientId,
                redirect_uri: redirectUri,
                response_type: responseType,
                code_challenge: codeChallenge,
                code_challenge_method: codeChallengeMethod,
                state = "",
                scope = "",
                resource = "",
            } = req.query;

            if (responseType !== "code" || codeChallengeMethod !== "S256" || !codeChallenge) {
                res.status(400).send("Invalid OAuth request: response_type=code and PKCE S256 are required.");
                return;
            }
            const client = await resolveClient(clientId, redirectUri);
            if (!client) {
                res.status(400).send("Unknown client_id or mismatched redirect_uri.");
                return;
            }

            let signedInUser = null;
            if (await Settings.get("disableAuth")) {
                const disabled = await getDisableAuthSession();
                signedInUser = disabled?.user?.username || disabled?.user?.name || "admin";
            } else if (req.headers.cookie) {
                const sess = await getSession(req.headers.cookie).catch(() => null);
                signedInUser = sess?.user?.username || sess?.user?.name || null;
            }

            res.type("html").send(
                renderAuthorizePage({
                    clientName: client.clientName,
                    clientId: client.clientId,
                    redirectUri: String(redirectUri),
                    state: String(state),
                    scope: normalizeScopes(scope),
                    codeChallenge: String(codeChallenge),
                    codeChallengeMethod: String(codeChallengeMethod),
                    resource: normalizeResourceUrl(String(resource || "")),
                    signedInUser,
                    errorMsg: "",
                })
            );
        } catch (error) {
            res.status(500).send(error.message);
        }
    });

    router.post("/oauth/authorize", async (req, res) => {
        try {
            const {
                client_id: clientId,
                redirect_uri: redirectUri,
                state = "",
                scope = "",
                code_challenge: codeChallenge,
                code_challenge_method: codeChallengeMethod,
                resource = "",
                username = "",
                password = "",
                decision = "deny",
            } = req.body ?? {};

            const client = await resolveClient(clientId, redirectUri);
            if (!client || codeChallengeMethod !== "S256" || !codeChallenge) {
                res.status(400).send("Invalid OAuth authorization submission.");
                return;
            }

            const redirectTarget = new URL(String(redirectUri));
            if (decision !== "allow") {
                redirectTarget.searchParams.set("error", "access_denied");
                if (state) {
                    redirectTarget.searchParams.set("state", String(state));
                }
                res.redirect(302, redirectTarget.toString());
                return;
            }

            let userId = null;
            if (await Settings.get("disableAuth")) {
                const disabled = await getDisableAuthSession();
                userId = String(disabled.user.id);
            } else {
                if (req.headers.cookie) {
                    const sess = await getSession(req.headers.cookie).catch(() => null);
                    if (sess?.user?.id) {
                        userId = String(sess.user.id);
                    }
                }
                if (!userId && typeof password === "string" && password.startsWith("uk")) {
                    const keyCtx = await verifyStatusboardApiKey(password.trim());
                    if (keyCtx) {
                        userId = keyCtx.userId;
                    }
                }
                if (!userId && typeof username === "string" && username.trim() && typeof password === "string" && password) {
                    const ok = await checkPassword(username.trim(), password);
                    if (ok) {
                        const row = await R.knex("better_auth_user").where({ username: username.trim() }).first("id");
                        if (row?.id) {
                            userId = String(row.id);
                        }
                    }
                }
            }

            if (userId && !(await adminOwnerOf(userId))) {
                userId = null;
            }

            if (!userId) {
                res.status(401).type("html").send(
                    renderAuthorizePage({
                        clientName: client.clientName,
                        clientId: client.clientId,
                        redirectUri: String(redirectUri),
                        state: String(state),
                        scope: normalizeScopes(scope),
                        codeChallenge: String(codeChallenge),
                        codeChallengeMethod: String(codeChallengeMethod),
                        resource: normalizeResourceUrl(String(resource || "")),
                        signedInUser: null,
                        errorMsg: "Invalid credentials. Enter your Statusboard username/password or a valid Statusboard API key.",
                    })
                );
                return;
            }

            const code = `sbmcp_code_${crypto.randomBytes(24).toString("hex")}`;
            await R.knex("mcp_oauth_code").insert({
                code_hash: hashToken(code),
                client_id: client.clientId,
                user_id: userId,
                redirect_uri: String(redirectUri),
                code_challenge: String(codeChallenge),
                scope: normalizeScopes(scope),
                resource: normalizeResourceUrl(String(resource || "")),
                expires_at: dayjs().add(CODE_TTL_MINUTES, "minute").toISOString(),
                used: false,
            });

            redirectTarget.searchParams.set("code", code);
            if (state) {
                redirectTarget.searchParams.set("state", String(state));
            }
            res.redirect(302, redirectTarget.toString());
        } catch (error) {
            res.status(500).send(error.message);
        }
    });

    router.post("/oauth/token", async (req, res) => {
        try {
            await ensureOAuthTables();
            const body = req.body ?? {};
            const grantType = body.grant_type;

            // Support client_secret_basic as well as client_secret_post / none
            let clientId = body.client_id;
            let clientSecret = body.client_secret;
            const authHeader = req.headers.authorization;
            if (typeof authHeader === "string" && authHeader.startsWith("Basic ")) {
                const decoded = Buffer.from(authHeader.slice(6), "base64").toString("utf8");
                const colonIdx = decoded.indexOf(":");
                if (colonIdx !== -1) {
                    clientId = decodeURIComponent(decoded.slice(0, colonIdx));
                    clientSecret = decodeURIComponent(decoded.slice(colonIdx + 1));
                }
            }

            const client = await R.knex("mcp_oauth_client").where({ client_id: String(clientId || "") }).first();
            if (!client) {
                res.status(401).json({ error: "invalid_client" });
                return;
            }
            if (client.client_secret_hash && (!clientSecret || hashToken(String(clientSecret)) !== client.client_secret_hash)) {
                res.status(401).json({ error: "invalid_client" });
                return;
            }

            if (grantType === "authorization_code") {
                const code = String(body.code || "");
                const redirectUri = String(body.redirect_uri || "");
                const codeVerifier = String(body.code_verifier || "");
                if (!code || !redirectUri || !codeVerifier) {
                    res.status(400).json({ error: "invalid_request" });
                    return;
                }
                const codeRow = await R.knex("mcp_oauth_code").where({ code_hash: hashToken(code) }).first();
                if (
                    !codeRow ||
                    codeRow.used ||
                    codeRow.client_id !== client.client_id ||
                    codeRow.redirect_uri !== redirectUri ||
                    dayjs(codeRow.expires_at).isBefore(dayjs())
                ) {
                    res.status(400).json({ error: "invalid_grant" });
                    return;
                }
                if (pkceS256(codeVerifier) !== codeRow.code_challenge) {
                    res.status(400).json({ error: "invalid_grant", error_description: "PKCE verification failed" });
                    return;
                }

                await R.knex("mcp_oauth_code").where({ code_hash: codeRow.code_hash }).update({ used: true });

                const requestedResource = body.resource ? normalizeResourceUrl(String(body.resource)) : "";
                if (codeRow.resource && requestedResource && codeRow.resource !== requestedResource) {
                    res.status(400).json({ error: "invalid_target" });
                    return;
                }
                const boundResource = requestedResource || codeRow.resource || `${await getRequestOrigin(req)}/mcp`;

                const accessToken = `sbmcp_at_${crypto.randomBytes(32).toString("hex")}`;
                const refreshToken = `sbmcp_rt_${crypto.randomBytes(32).toString("hex")}`;
                await R.knex("mcp_oauth_token").insert({
                    token_hash: hashToken(accessToken),
                    refresh_token_hash: hashToken(refreshToken),
                    client_id: client.client_id,
                    user_id: codeRow.user_id,
                    scope: codeRow.scope,
                    resource: boundResource,
                    expires_at: dayjs().add(ACCESS_TOKEN_TTL_SECONDS, "second").toISOString(),
                    refresh_expires_at: dayjs().add(REFRESH_TOKEN_TTL_DAYS, "day").toISOString(),
                    revoked: false,
                    created_at: new Date().toISOString(),
                });

                res.json({
                    access_token: accessToken,
                    token_type: "Bearer",
                    expires_in: ACCESS_TOKEN_TTL_SECONDS,
                    refresh_token: refreshToken,
                    scope: codeRow.scope,
                });
                return;
            }

            if (grantType === "refresh_token") {
                const refreshToken = String(body.refresh_token || "");
                if (!refreshToken) {
                    res.status(400).json({ error: "invalid_request" });
                    return;
                }
                const oldRow = await R.knex("mcp_oauth_token")
                    .where({ refresh_token_hash: hashToken(refreshToken), revoked: false })
                    .first();
                if (
                    !oldRow ||
                    oldRow.client_id !== client.client_id ||
                    (oldRow.refresh_expires_at && dayjs(oldRow.refresh_expires_at).isBefore(dayjs()))
                ) {
                    res.status(400).json({ error: "invalid_grant" });
                    return;
                }

                await R.knex("mcp_oauth_token").where({ token_hash: oldRow.token_hash }).update({ revoked: true });

                const nextAccess = `sbmcp_at_${crypto.randomBytes(32).toString("hex")}`;
                const nextRefresh = `sbmcp_rt_${crypto.randomBytes(32).toString("hex")}`;
                await R.knex("mcp_oauth_token").insert({
                    token_hash: hashToken(nextAccess),
                    refresh_token_hash: hashToken(nextRefresh),
                    client_id: client.client_id,
                    user_id: oldRow.user_id,
                    scope: oldRow.scope,
                    resource: oldRow.resource,
                    expires_at: dayjs().add(ACCESS_TOKEN_TTL_SECONDS, "second").toISOString(),
                    refresh_expires_at: dayjs().add(REFRESH_TOKEN_TTL_DAYS, "day").toISOString(),
                    revoked: false,
                    created_at: new Date().toISOString(),
                });

                res.json({
                    access_token: nextAccess,
                    token_type: "Bearer",
                    expires_in: ACCESS_TOKEN_TTL_SECONDS,
                    refresh_token: nextRefresh,
                    scope: oldRow.scope,
                });
                return;
            }

            res.status(400).json({ error: "unsupported_grant_type" });
        } catch (error) {
            res.status(500).json({ error: "server_error", error_description: error.message });
        }
    });

    router.post("/oauth/revoke", async (req, res) => {
        try {
            await ensureOAuthTables();
            const token = String(req.body?.token || "");
            if (token) {
                const digest = hashToken(token);
                await R.knex("mcp_oauth_token")
                    .where({ token_hash: digest })
                    .orWhere({ refresh_token_hash: digest })
                    .update({ revoked: true });
            }
            res.status(200).json({ ok: true });
        } catch (error) {
            res.status(500).json({ error: "server_error", error_description: error.message });
        }
    });

    return router;
}

module.exports = {
    createMcpOAuthRouter,
};
