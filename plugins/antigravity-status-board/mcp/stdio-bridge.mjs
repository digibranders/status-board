#!/usr/bin/env node

import readline from "node:readline";

const baseUrl = (process.env.STATUS_BOARD_URL || "http://localhost:3000").replace(/\/+$/, "");
const mcpUrl = process.env.STATUS_BOARD_MCP_URL || `${baseUrl}/mcp`;
const apiKey = (process.env.STATUS_BOARD_API_KEY || process.env.STATUS_BOARD_TOKEN || "").trim();

function writeMessage(msg) {
    process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function writeError(id, code, message) {
    if (id === undefined || id === null) {
        return;
    }
    writeMessage({
        jsonrpc: "2.0",
        id,
        error: { code, message },
    });
}

async function forwardJsonRpc(line) {
    let payload;
    try {
        payload = JSON.parse(line);
    } catch (err) {
        writeError(null, -32700, `Invalid JSON: ${err.message}`);
        return;
    }

    const headers = {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
    };
    if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
    }

    try {
        const res = await fetch(mcpUrl, {
            method: "POST",
            headers,
            body: JSON.stringify(payload),
        });

        const contentType = res.headers.get("content-type") || "";
        const text = await res.text();

        if (!res.ok) {
            let detail = text;
            try {
                const parsed = JSON.parse(text);
                detail = parsed.error_description || parsed.error?.message || parsed.msg || text;
            } catch (_) {
                // keep raw text
            }
            writeError(
                payload.id,
                -32000,
                `Status Board MCP (${mcpUrl}) returned HTTP ${res.status}: ${detail}. Verify STATUS_BOARD_URL and STATUS_BOARD_API_KEY.`
            );
            return;
        }

        if (!text.trim()) {
            return;
        }

        if (contentType.includes("text/event-stream")) {
            for (const block of text.split(/\r?\n\r?\n/)) {
                const dataLines = block
                    .split(/\r?\n/)
                    .filter((l) => l.startsWith("data:"))
                    .map((l) => l.slice(5).trimStart());
                if (dataLines.length > 0) {
                    const data = dataLines.join("\n").trim();
                    if (data && data !== "[DONE]") {
                        writeMessage(JSON.parse(data));
                    }
                }
            }
            return;
        }

        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
            for (const item of parsed) {
                writeMessage(item);
            }
        } else {
            writeMessage(parsed);
        }
    } catch (err) {
        writeError(payload?.id, -32000, `Failed to reach Status Board MCP at ${mcpUrl}: ${err.message}`);
    }
}

const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
});

const inflight = new Set();
rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) {
        return;
    }
    const p = forwardJsonRpc(trimmed).finally(() => inflight.delete(p));
    inflight.add(p);
});

rl.on("close", async () => {
    await Promise.allSettled([...inflight]);
    process.exit(0);
});
