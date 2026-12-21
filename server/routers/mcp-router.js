const express = require("express");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { requireMcpAuth } = require("../mcp/auth");
const { createStatusboardMcpServer } = require("../mcp/server");

/**
 * Validate `Origin` header on `/mcp` requests when present to guard against DNS rebinding / cross-site hijacking,
 * while permitting ChatGPT, Claude.ai, Gemini, and native/CLI requests without an Origin header.
 * @param {import("express").Request} req Express request
 * @returns {boolean} True if safe to allow
 */
function isAllowedOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) {
        return true;
    }
    try {
        const parsed = new URL(origin);
        if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
            return true;
        }
        // Allow HTTPS browser origins (Claude.ai, ChatGPT.com, Gemini, custom web UIs) and same host
        return parsed.protocol === "https:" || parsed.host === req.get("host");
    } catch (_) {
        return false;
    }
}

/**
 * Create the remote Streamable HTTP MCP router mounted at `/mcp`.
 * Runs in stateless per-request mode to keep memory footprint minimal on <1 GB RAM hosts
 * while maintaining full compatibility with Claude, ChatGPT, Gemini, Claude Code, and Codex.
 * @returns {express.Router} Express router
 */
function createMcpRouter() {
    const router = express.Router();

    router.use("/mcp", (req, res, next) => {
        if (!isAllowedOrigin(req)) {
            res.status(403).json({
                jsonrpc: "2.0",
                error: { code: -32001, message: "Forbidden Origin" },
                id: null,
            });
            return;
        }

        const origin = req.headers.origin;
        res.setHeader("Access-Control-Allow-Origin", origin || "*");
        if (origin) {
            res.setHeader("Vary", "Origin");
        }
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
        res.setHeader(
            "Access-Control-Allow-Headers",
            "Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, X-API-Key"
        );
        res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id, WWW-Authenticate");

        if (req.method === "OPTIONS") {
            res.status(204).end();
            return;
        }
        next();
    });

    router.all("/mcp", requireMcpAuth(), async (req, res) => {
        if (req.method === "GET") {
            // In stateless Streamable HTTP mode, standalone GET SSE streams are not held open to conserve RAM.
            res.status(405).setHeader("Allow", "POST, DELETE, OPTIONS").json({
                jsonrpc: "2.0",
                error: {
                    code: -32000,
                    message: "Method not allowed in stateless Streamable HTTP mode; use POST /mcp.",
                },
                id: null,
            });
            return;
        }

        if (req.method === "DELETE") {
            res.status(200).json({ ok: true });
            return;
        }

        if (req.method !== "POST") {
            res.status(405).setHeader("Allow", "POST, DELETE, OPTIONS").end();
            return;
        }

        const server = createStatusboardMcpServer(req.mcpAuth);
        const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: undefined,
            enableJsonResponse: true,
        });

        res.on("close", () => {
            transport.close().catch(() => {});
            server.close().catch(() => {});
        });

        try {
            await server.connect(transport);
            await transport.handleRequest(req, res, req.body);
        } catch (error) {
            if (!res.headersSent) {
                res.status(500).json({
                    jsonrpc: "2.0",
                    error: {
                        code: -32603,
                        message: "Internal MCP server error",
                        data: error instanceof Error ? error.message : String(error),
                    },
                    id: req.body?.id ?? null,
                });
            }
        }
    });

    return router;
}

module.exports = {
    createMcpRouter,
};
