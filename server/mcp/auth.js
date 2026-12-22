const crypto = require("node:crypto");
const dayjs = require("dayjs");
const { R } = require("redbean-node");
const passwordHash = require("../password-hash");
const { Settings } = require("../settings");
const { getSession, getDisableAuthSession, auth } = require("../better-auth");
const { getSessionFromBearer } = require("../mobile/session");
const { adminOwnerOf } = require("../team/access");

let oauthTablesReady = false;

/**
 * Hash a raw OAuth or API token with SHA-256 for storage lookup.
 * @param {string} token Raw token string
 * @returns {string} Hex digest
 */
function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * Derive the canonical external origin for the incoming request, honoring `trustProxy` when enabled.
 * @param {import("express").Request} req Express request
 * @returns {Promise<string>} Origin URL without trailing slash
 */
async function getRequestOrigin(req) {
    let trustProxy = false;
    try {
        trustProxy = Boolean(await Settings.get("trustProxy"));
    } catch (_) {
        trustProxy = false;
    }

    const protoHeader = trustProxy ? req.headers["x-forwarded-proto"] : null;
    const hostHeader = trustProxy ? req.headers["x-forwarded-host"] : null;

    const proto = (typeof protoHeader === "string" ? protoHeader.split(",")[0].trim() : null) || req.protocol || "http";
    const host = (typeof hostHeader === "string" ? hostHeader.split(",")[0].trim() : null) || req.get("host") || "localhost:3000";

    return `${proto}://${host}`.replace(/\/+$/, "");
}

/**
 * Normalize a resource URL for RFC 8707 audience comparison.
 * @param {string} value Resource URL
 * @returns {string} Normalized URL without trailing slash
 */
function normalizeResourceUrl(value) {
    if (!value || typeof value !== "string") {
        return "";
    }
    try {
        const parsed = new URL(value);
        parsed.hash = "";
        const path = parsed.pathname.replace(/\/+$/, "") || "";
        return `${parsed.protocol}//${parsed.host}${path}`;
    } catch (_) {
        return String(value).replace(/\/+$/, "");
    }
}

/**
 * Ensure OAuth tables exist on SQLite/MariaDB without requiring an out-of-band migration step.
 * @returns {Promise<void>}
 */
async function ensureOAuthTables() {
    if (oauthTablesReady) {
        return;
    }
    const knex = R.knex;

    if (!(await knex.schema.hasTable("mcp_oauth_client"))) {
        await knex.schema.createTable("mcp_oauth_client", (table) => {
            table.string("client_id", 128).primary();
            table.string("client_secret_hash", 128).nullable();
            table.string("client_name", 255).notNullable().defaultTo("MCP Client");
            table.text("redirect_uris").notNullable();
            table.string("token_endpoint_auth_method", 64).notNullable().defaultTo("none");
            table.string("created_at", 40).notNullable();
        });
    }

    if (!(await knex.schema.hasTable("mcp_oauth_code"))) {
        await knex.schema.createTable("mcp_oauth_code", (table) => {
            table.string("code_hash", 128).primary();
            table.string("client_id", 128).notNullable();
            table.string("user_id", 128).notNullable();
            table.text("redirect_uri").notNullable();
            table.string("code_challenge", 255).notNullable();
            table.string("scope", 512).notNullable().defaultTo("mcp:read mcp:write");
            table.string("resource", 512).notNullable().defaultTo("");
            table.string("expires_at", 40).notNullable();
            table.boolean("used").notNullable().defaultTo(false);
        });
    }

    if (!(await knex.schema.hasTable("mcp_oauth_token"))) {
        await knex.schema.createTable("mcp_oauth_token", (table) => {
            table.string("token_hash", 128).primary();
            table.string("refresh_token_hash", 128).nullable().index();
            table.string("client_id", 128).notNullable();
            table.string("user_id", 128).notNullable();
            table.string("scope", 512).notNullable().defaultTo("mcp:read mcp:write");
            table.string("resource", 512).notNullable().defaultTo("");
            table.string("expires_at", 40).notNullable();
            table.string("refresh_expires_at", 40).nullable();
            table.boolean("revoked").notNullable().defaultTo(false);
            table.string("created_at", 40).notNullable();
        });
    }

    oauthTablesReady = true;
}

/**
 * Reset the cached schema-ready flag (used when test databases are recreated).
 * @returns {void}
 */
function resetOAuthTableCache() {
    oauthTablesReady = false;
}

/**
 * Extract a credential string from `Authorization: Bearer ...` or `X-API-Key: ...`.
 * @param {import("express").Request} req Express request
 * @returns {?string} Raw token/key string or null
 */
function extractCredential(req) {
    const xApiKey = req.headers["x-api-key"];
    if (typeof xApiKey === "string" && xApiKey.trim()) {
        return xApiKey.trim();
    }
    const authHeader = req.headers.authorization;
    if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
        const token = authHeader.slice(7).trim();
        return token || null;
    }
    return null;
}

/**
 * Verify a legacy/Statusboard `uk<id>_<secret>` API key against the `api_key` table.
 * @param {string} key Raw API key
 * @returns {Promise<?{userId: string, method: string, keyId: number, scopes: string[]}>} Auth context or null
 */
async function verifyStatusboardApiKey(key) {
    if (typeof key !== "string" || !key.startsWith("uk")) {
        return null;
    }
    const underscoreIdx = key.indexOf("_");
    if (underscoreIdx <= 2) {
        return null;
    }
    const keyIdStr = key.slice(2, underscoreIdx);
    const keyId = Number(keyIdStr);
    if (!Number.isInteger(keyId) || keyId <= 0) {
        return null;
    }
    const clear = key.slice(underscoreIdx + 1);
    if (!clear) {
        return null;
    }

    const row = await R.knex("api_key").where({ id: keyId }).first();
    if (!row || !row.active) {
        return null;
    }
    if (row.expires && dayjs(row.expires).isBefore(dayjs())) {
        return null;
    }
    if (!passwordHash.verify(clear, row.key)) {
        return null;
    }
    return {
        userId: String(row.user_id),
        method: "api_key",
        keyId: row.id,
        scopes: ["mcp:read", "mcp:write", ...(row.can_manage ? ["mcp:manage"] : [])],
    };
}

/**
 * Verify a BetterAuth API key if the plugin is enabled.
 * @param {string} key Raw key
 * @returns {Promise<?{userId: string, method: string, scopes: string[]}>} Auth context or null
 */
async function verifyBetterAuthApiKey(key) {
    try {
        const api = auth()?.api;
        if (!api || typeof api.verifyApiKey !== "function") {
            return null;
        }
        const result = await api.verifyApiKey({ body: { key } });
        if (result?.valid && result?.key?.userId) {
            return {
                userId: String(result.key.userId),
                method: "better_auth_api_key",
                scopes: ["mcp:read", "mcp:write"],
            };
        }
    } catch (_) {
        // Ignore and fall through to other credential checks
    }
    return null;
}

/**
 * Verify an OAuth 2.1 access token minted by `/oauth/token`, enforcing audience (RFC 8707).
 * @param {string} token Raw access token
 * @param {import("express").Request} req Express request
 * @returns {Promise<?{userId: string, method: string, clientId: string, scopes: string[]}>} Auth context or null
 */
async function verifyOAuthAccessToken(token, req) {
    if (typeof token !== "string" || !token.startsWith("sbmcp_at_")) {
        return null;
    }
    await ensureOAuthTables();
    const row = await R.knex("mcp_oauth_token").where({ token_hash: hashToken(token), revoked: false }).first();
    if (!row) {
        return null;
    }
    if (dayjs(row.expires_at).isBefore(dayjs())) {
        return null;
    }
    if (row.resource) {
        const origin = await getRequestOrigin(req);
        const expected = normalizeResourceUrl(row.resource);
        const candidates = new Set([
            normalizeResourceUrl(`${origin}/mcp`),
            normalizeResourceUrl(`${origin}/api/v1`),
            normalizeResourceUrl(origin),
        ]);
        if (!candidates.has(expected)) {
            return null;
        }
    }
    const scopes = String(row.scope || "mcp:read mcp:write")
        .split(/\s+/)
        .filter(Boolean);
    return {
        userId: String(row.user_id),
        method: "oauth",
        clientId: row.client_id,
        scopes,
    };
}

/**
 * Resolve the workspace an HTTP request may work on. API and MCP can change everything, so an account that is not an
 * admin of the team gets nothing, also when its key or token was made while it still was one.
 * @param {import("express").Request} req Express request
 * @returns {Promise<?object>} Auth context whose userId is the owner of the data, or null
 */
async function resolveRequestAuth(req) {
    const ctx = await authenticate(req);
    const userId = ctx && (await adminOwnerOf(ctx.userId));
    return userId ? { ...ctx, userId } : null;
}

/**
 * Find the account that sent an HTTP request.
 * Supports: disableAuth, Statusboard API keys (`uk...`), BetterAuth API keys, OAuth 2.1 tokens,
 * BetterAuth Bearer session tokens, and BetterAuth HTTP-only session cookies.
 * @param {import("express").Request} req Express request
 * @returns {Promise<?{userId: string, method: string, scopes: string[], clientId?: string, keyId?: number}>} Auth context or null
 */
async function authenticate(req) {
    let disableAuth = false;
    try {
        disableAuth = Boolean(await Settings.get("disableAuth"));
    } catch (_) {
        disableAuth = false;
    }

    if (disableAuth) {
        const session = await getDisableAuthSession();
        return {
            userId: String(session.user.id),
            method: "disable_auth",
            scopes: ["mcp:read", "mcp:write"],
        };
    }

    const credential = extractCredential(req);
    if (credential) {
        const oauthAuth = await verifyOAuthAccessToken(credential, req);
        if (oauthAuth) {
            return oauthAuth;
        }

        const apiKeyAuth = await verifyStatusboardApiKey(credential);
        if (apiKeyAuth) {
            return apiKeyAuth;
        }

        const betterAuthKey = await verifyBetterAuthApiKey(credential);
        if (betterAuthKey) {
            return betterAuthKey;
        }

        const bearerSession = await getSessionFromBearer(`Bearer ${credential}`);
        if (bearerSession?.user?.id) {
            return {
                userId: String(bearerSession.user.id),
                method: "bearer_session",
                scopes: ["mcp:read", "mcp:write"],
            };
        }
    }

    if (typeof req.headers.cookie === "string" && req.headers.cookie.trim()) {
        try {
            const cookieSession = await getSession(req.headers.cookie);
            if (cookieSession?.user?.id) {
                return {
                    userId: String(cookieSession.user.id),
                    method: "cookie_session",
                    scopes: ["mcp:read", "mcp:write"],
                };
            }
        } catch (_) {
            // Invalid or missing cookie session
        }
    }

    return null;
}

/**
 * Express middleware requiring an authenticated Statusboard context and emitting RFC 9728 challenges on 401.
 * @param {object} options Options
 * @param {string} options.requiredScope Optional scope required for OAuth tokens
 * @returns {import("express").RequestHandler} Express middleware
 */
function requireMcpAuth({ requiredScope } = {}) {
    return async (req, res, next) => {
        try {
            const ctx = await resolveRequestAuth(req);
            if (!ctx) {
                const origin = await getRequestOrigin(req);
                res.setHeader(
                    "WWW-Authenticate",
                    `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource", scope="mcp:read mcp:write"`
                );
                res.status(401).json({
                    error: "unauthorized",
                    error_description: "Valid API key, Bearer session token, or OAuth access token required.",
                });
                return;
            }
            if (requiredScope && !ctx.scopes.includes(requiredScope)) {
                res.status(403).json({
                    error: "insufficient_scope",
                    error_description: `Missing required scope: ${requiredScope}`,
                });
                return;
            }
            req.mcpAuth = ctx;
            next();
        } catch (error) {
            res.status(500).json({
                error: "auth_error",
                error_description: error instanceof Error ? error.message : String(error),
            });
        }
    };
}

module.exports = {
    hashToken,
    getRequestOrigin,
    normalizeResourceUrl,
    ensureOAuthTables,
    resetOAuthTableCache,
    extractCredential,
    verifyStatusboardApiKey,
    verifyOAuthAccessToken,
    resolveRequestAuth,
    requireMcpAuth,
};
