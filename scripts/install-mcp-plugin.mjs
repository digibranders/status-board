#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function parseArgs(argv) {
    const opts = { target: "all", url: process.env.STATUS_BOARD_URL || "http://localhost:3000", apiKey: process.env.STATUS_BOARD_API_KEY || "" };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a.startsWith("--target=")) opts.target = a.slice(9);
        else if (a === "--target" && argv[i + 1]) opts.target = argv[++i];
        else if (a.startsWith("--url=")) opts.url = a.slice(6);
        else if (a === "--url" && argv[i + 1]) opts.url = argv[++i];
        else if (a.startsWith("--api-key=")) opts.apiKey = a.slice(10);
        else if (a === "--api-key" && argv[i + 1]) opts.apiKey = argv[++i];
        else if (a === "--help" || a === "-h") opts.help = true;
    }
    return opts;
}

function mergeJsonMcpServer(filePath, serverKey, entry) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    let doc = {};
    if (fs.existsSync(filePath)) {
        try {
            doc = JSON.parse(fs.readFileSync(filePath, "utf8"));
        } catch (_) {
            doc = {};
        }
    }
    doc.mcpServers ||= {};
    doc.mcpServers[serverKey] = entry;
    fs.writeFileSync(filePath, JSON.stringify(doc, null, 2) + "\n", "utf8");
    console.log(`Configured MCP server '${serverKey}' in ${filePath}`);
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
    console.log(`Install Status Board MCP & Plugin into coding agents

Usage:
  node scripts/install-mcp-plugin.mjs --target=<target> --url=<STATUS_BOARD_URL> --api-key=<API_KEY>

Targets:
  antigravity   Install plugin to ~/.gemini/config/plugins/status-board
  cursor        Add MCP entry to ~/.cursor/mcp.json
  windsurf      Add MCP entry to ~/.codeium/windsurf/mcp_config.json
  claude-desktop Add MCP entry to Claude Desktop config
  gemini-cli    Add MCP entry to ~/.gemini/settings.json
  all           Install all supported local configs above
`);
    process.exit(0);
}

const cleanUrl = opts.url.replace(/\/+$/, "");
const bridgePath = path.join(repoRoot, "plugins", "status-board", "mcp", "stdio-bridge.mjs");
const stdioEntry = {
    command: "node",
    args: [bridgePath],
    env: {
        STATUS_BOARD_URL: cleanUrl,
        STATUS_BOARD_API_KEY: opts.apiKey,
    },
};

const home = os.homedir();
const targets = opts.target === "all" ? ["antigravity", "cursor", "windsurf", "claude-desktop", "gemini-cli"] : [opts.target];

for (const t of targets) {
    if (t === "antigravity") {
        const dest = path.join(home, ".gemini", "config", "plugins", "status-board");
        fs.cpSync(path.join(repoRoot, "plugins", "antigravity-status-board"), dest, { recursive: true });
        mergeJsonMcpServer(path.join(dest, "mcp_config.json"), "status-board", {
            command: "node",
            args: ["${PLUGIN_ROOT}/mcp/stdio-bridge.mjs"],
            env: {
                STATUS_BOARD_URL: cleanUrl,
                STATUS_BOARD_API_KEY: opts.apiKey,
            },
        });
        console.log(`Installed Antigravity plugin to ${dest}`);
    } else if (t === "cursor") {
        mergeJsonMcpServer(path.join(home, ".cursor", "mcp.json"), "status-board", stdioEntry);
    } else if (t === "windsurf") {
        mergeJsonMcpServer(path.join(home, ".codeium", "windsurf", "mcp_config.json"), "status-board", stdioEntry);
    } else if (t === "gemini-cli") {
        mergeJsonMcpServer(path.join(home, ".gemini", "settings.json"), "status-board", stdioEntry);
    } else if (t === "claude-desktop") {
        const cfgPath =
            process.platform === "darwin"
                ? path.join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json")
                : process.platform === "win32"
                  ? path.join(process.env.APPDATA || home, "Claude", "claude_desktop_config.json")
                  : path.join(home, ".config", "Claude", "claude_desktop_config.json");
        mergeJsonMcpServer(cfgPath, "status-board", stdioEntry);
    } else {
        console.error(`Unknown target: ${t}`);
        process.exitCode = 1;
    }
}
