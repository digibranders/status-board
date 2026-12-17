#!/usr/bin/env node

const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { z } = require("zod");

/**
 * Parse CLI arguments (`--url=...`, `--api-key=...`, `--help`).
 * @param {string[]} argv Process argv slice
 * @returns {{url?: string, apiKey?: string, help?: boolean}} Parsed flags
 */
function parseArgs(argv) {
    const out = {};
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === "--help" || arg === "-h") {
            out.help = true;
        } else if (arg.startsWith("--url=")) {
            out.url = arg.slice(6);
        } else if (arg === "--url" && argv[i + 1]) {
            out.url = argv[++i];
        } else if (arg.startsWith("--api-key=")) {
            out.apiKey = arg.slice(10);
        } else if (arg === "--api-key" && argv[i + 1]) {
            out.apiKey = argv[++i];
        }
    }
    return out;
}

const flags = parseArgs(process.argv.slice(2));
if (flags.help) {
    console.log(`status-board-mcp - Portable MCP Server for Status Board

Usage:
  STATUS_BOARD_URL=https://status.example.com STATUS_BOARD_API_KEY=uk1_... status-board-mcp
  status-board-mcp --url https://status.example.com --api-key uk1_...
`);
    process.exit(0);
}

const baseUrl = (flags.url || process.env.STATUS_BOARD_URL || "http://localhost:3000").replace(/\/+$/, "");
const apiKey = (flags.apiKey || process.env.STATUS_BOARD_API_KEY || process.env.STATUS_BOARD_TOKEN || "").trim();

/**
 * Call the Status Board `/api/v1/*` REST endpoint with authentication headers.
 * @param {string} method HTTP method
 * @param {string} path API path starting with `/api/v1`
 * @param {object} body Optional JSON body
 * @returns {Promise<object>} Parsed JSON response
 */
async function apiCall(method, path, body) {
    const headers = {
        Accept: "application/json",
    };
    if (body !== undefined) {
        headers["Content-Type"] = "application/json";
    }
    if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try {
        json = text ? JSON.parse(text) : {};
    } catch (_) {
        throw new Error(`Unexpected response from ${baseUrl}${path} (HTTP ${res.status}): ${text.slice(0, 200)}`);
    }
    if (!res.ok) {
        throw new Error(json.error_description || json.msg || json.error || `HTTP ${res.status}`);
    }
    return json;
}

/**
 * Build a URL query string from defined non-empty properties.
 * @param {object} params Query key-value pairs
 * @returns {string} Query string starting with `?` or empty string
 */
function buildQuery(params) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params || {})) {
        if (v !== undefined && v !== null && v !== "") {
            qs.set(k, String(v));
        }
    }
    const s = qs.toString();
    return s ? `?${s}` : "";
}

/**
 * Wrap a payload into a standard MCP CallToolResult.
 * @param {string} summary Human-readable summary text
 * @param {object} data Structured JSON payload
 * @returns {object} MCP tool result
 */
function okResult(summary, data) {
    return {
        content: [{ type: "text", text: `${summary}\n\n${JSON.stringify(data, null, 2)}` }],
        structuredContent: data,
    };
}

/**
 * Create the standalone stdio MCP server backed by a remote Status Board instance.
 * @returns {McpServer} Configured MCP server
 */
function createCliMcpServer() {
    const server = new McpServer(
        { name: "status-board", version: "1.0.0" },
        { capabilities: { tools: {}, resources: {}, prompts: {} } }
    );

    server.registerResource(
        "status-board-overview",
        "statusboard://overview",
        {
            title: "Status Board Overview",
            description: "Live JSON snapshot of all monitors, open incidents, and unresolved errors.",
            mimeType: "application/json",
        },
        async () => ({
            contents: [
                {
                    uri: "statusboard://overview",
                    mimeType: "application/json",
                    text: JSON.stringify(await apiCall("GET", "/api/v1/overview"), null, 2),
                },
            ],
        })
    );

    server.registerResource(
        "status-board-active-alerts",
        "statusboard://alerts/active",
        {
            title: "Active Status Board Alerts",
            description: "Failing monitors, open outages, and unresolved errors with stack traces.",
            mimeType: "application/json",
        },
        async () => ({
            contents: [
                {
                    uri: "statusboard://alerts/active",
                    mimeType: "application/json",
                    text: JSON.stringify(await apiCall("GET", "/api/v1/alerts/triage"), null, 2),
                },
            ],
        })
    );

    server.registerTool(
        "get_status_overview",
        {
            title: "Status Board Overview",
            description: "Fetch live Status Board overview: monitors, open outages, error projects, unresolved errors, and status pages.",
            inputSchema: {},
            annotations: { readOnlyHint: true },
        },
        async () => {
            const data = await apiCall("GET", "/api/v1/overview");
            const c = data.counts || {};
            return okResult(
                `Status Board health: ${String(data.overallHealth || "unknown").toUpperCase()} (${c.up ?? 0}/${c.totalMonitors ?? 0} up, ${c.down ?? 0} down, ${c.unresolvedErrors ?? 0} unresolved errors).`,
                data
            );
        }
    );

    server.registerTool(
        "list_monitors",
        {
            title: "List Monitors",
            description: "List uptime monitors with status, 24h/7d/30d uptime, ping latency, tags, and linked error projects.",
            inputSchema: {
                status: z.enum(["all", "up", "down", "pending", "maintenance", "paused", "unknown"]).optional(),
                type: z.string().optional(),
                search: z.string().optional(),
                tag: z.string().optional(),
                activeOnly: z.boolean().optional(),
                limit: z.number().int().min(1).max(500).optional(),
            },
            annotations: { readOnlyHint: true },
        },
        async (args) => {
            const data = await apiCall("GET", `/api/v1/monitors${buildQuery(args)}`);
            return okResult(`Found ${(data.monitors || []).length} monitor(s).`, { monitors: data.monitors || [] });
        }
    );

    server.registerTool(
        "get_monitor_details",
        {
            title: "Get Monitor Details",
            description: "Inspect a monitor's configuration, TLS certificate info, recent heartbeats, and linked errors.",
            inputSchema: {
                monitorId: z.number().int().positive(),
                heartbeatLimit: z.number().int().min(1).max(200).optional(),
            },
            annotations: { readOnlyHint: true },
        },
        async ({ monitorId, heartbeatLimit }) => {
            const data = await apiCall("GET", `/api/v1/monitors/${monitorId}${buildQuery({ heartbeatLimit })}`);
            return okResult(`Monitor #${monitorId} (${data.monitor?.name}) is ${data.monitor?.status}.`, data);
        }
    );

    server.registerTool(
        "list_incidents",
        {
            title: "List Outage Incidents",
            description: "List open, resolved, or all monitor outage incidents.",
            inputSchema: {
                state: z.enum(["all", "open", "resolved"]).optional(),
                before: z.string().optional(),
                limit: z.number().int().min(1).max(100).optional(),
            },
            annotations: { readOnlyHint: true },
        },
        async (args) => {
            const data = await apiCall("GET", `/api/v1/incidents${buildQuery(args)}`);
            return okResult(`Returned ${(data.incidents || []).length} incident(s).`, data);
        }
    );

    server.registerTool(
        "list_error_projects",
        {
            title: "List Error Projects",
            description: "List Sentry-compatible error tracking projects.",
            inputSchema: {},
            annotations: { readOnlyHint: true },
        },
        async () => {
            const data = await apiCall("GET", "/api/v1/errors/projects");
            return okResult(`Found ${(data.projects || []).length} error project(s).`, { projects: data.projects || [] });
        }
    );

    server.registerTool(
        "list_error_issues",
        {
            title: "List Error Issues",
            description: "List tracked error issues filtered by status, project, monitor, environment, or search text.",
            inputSchema: {
                status: z.enum(["unresolved", "resolved", "ignored", "all"]).optional(),
                projectId: z.number().int().positive().optional(),
                monitorId: z.number().int().positive().optional(),
                environment: z.string().optional(),
                search: z.string().optional(),
                hours: z.number().positive().optional(),
                sort: z.enum(["lastSeen", "firstSeen", "events", "users"]).optional(),
            },
            annotations: { readOnlyHint: true },
        },
        async (args) => {
            const data = await apiCall("GET", `/api/v1/errors/issues${buildQuery(args)}`);
            return okResult(`Found ${(data.issues || []).length} error issue(s).`, data);
        }
    );

    server.registerTool(
        "get_error_issue_details",
        {
            title: "Get Error Issue Details",
            description: "Fetch full stack trace, culprit, breadcrumbs, request info, tags, and activity for an error issue.",
            inputSchema: {
                issueId: z.number().int().positive(),
                eventRowId: z.number().int().positive().optional(),
            },
            annotations: { readOnlyHint: true },
        },
        async ({ issueId, eventRowId }) => {
            const data = await apiCall("GET", `/api/v1/errors/issues/${issueId}${buildQuery({ eventRowId })}`);
            return okResult(`Issue #${issueId} (${data.issue?.title})`, data);
        }
    );

    server.registerTool(
        "get_active_alerts_triage_bundle",
        {
            title: "Get Active Alerts Triage Bundle",
            description: "Fetch all failing monitors and top unresolved errors with stack traces in one call.",
            inputSchema: {
                maxErrors: z.number().int().min(1).max(25).optional(),
                hours: z.number().positive().optional(),
            },
            annotations: { readOnlyHint: true },
        },
        async (args) => {
            const data = await apiCall("GET", `/api/v1/alerts/triage${buildQuery(args)}`);
            return okResult(
                `Triage bundle: ${data.failingMonitorCount ?? 0} failing monitor(s), ${data.unresolvedErrorCount ?? 0} unresolved error(s).`,
                data
            );
        }
    );

    server.registerTool(
        "list_status_pages",
        {
            title: "List Status Pages",
            description: "List Status Board status pages and pinned incidents.",
            inputSchema: {},
            annotations: { readOnlyHint: true },
        },
        async () => {
            const data = await apiCall("GET", "/api/v1/status-pages");
            return okResult(`Found ${(data.statusPages || []).length} status page(s).`, data);
        }
    );

    server.registerTool(
        "update_error_issues",
        {
            title: "Update Error Issues",
            description: "Resolve, reopen, ignore, or delete error issues.",
            inputSchema: {
                issueIds: z.array(z.number().int().positive()).min(1).max(200),
                action: z.enum(["resolved", "unresolved", "ignored", "delete"]),
            },
        },
        async (args) => okResult(`Updated error issues (${args.action}).`, await apiCall("POST", "/api/v1/errors/issues/bulk", args))
    );

    server.registerTool(
        "add_error_note",
        {
            title: "Add Error Note",
            description: "Add an investigation note or PR URL to an error issue.",
            inputSchema: {
                issueId: z.number().int().positive(),
                note: z.string().min(1).max(2000),
            },
        },
        async ({ issueId, note }) => okResult(`Added note to issue #${issueId}.`, await apiCall("POST", `/api/v1/errors/issues/${issueId}/notes`, { note }))
    );

    server.registerTool(
        "acknowledge_incident",
        {
            title: "Acknowledge Incident",
            description: "Acknowledge an open outage incident.",
            inputSchema: { incidentKey: z.string().min(3) },
        },
        async ({ incidentKey }) => okResult(`Acknowledged ${incidentKey}.`, await apiCall("POST", "/api/v1/incidents/ack", { incidentKey }))
    );

    server.registerTool(
        "snooze_incident",
        {
            title: "Snooze Incident",
            description: "Snooze an outage incident for N minutes.",
            inputSchema: {
                incidentKey: z.string().min(3),
                minutes: z.number().int().min(1).max(1440),
            },
        },
        async (args) => okResult(`Snoozed ${args.incidentKey}.`, await apiCall("POST", "/api/v1/incidents/snooze", args))
    );

    server.registerTool(
        "pause_monitor",
        {
            title: "Pause Monitor",
            description: "Pause an active monitor.",
            inputSchema: { monitorId: z.number().int().positive() },
        },
        async ({ monitorId }) => okResult(`Paused monitor #${monitorId}.`, await apiCall("POST", `/api/v1/monitors/${monitorId}/pause`))
    );

    server.registerTool(
        "resume_monitor",
        {
            title: "Resume Monitor",
            description: "Resume a paused monitor.",
            inputSchema: { monitorId: z.number().int().positive() },
        },
        async ({ monitorId }) => okResult(`Resumed monitor #${monitorId}.`, await apiCall("POST", `/api/v1/monitors/${monitorId}/resume`))
    );

    server.registerTool(
        "create_status_page_incident",
        {
            title: "Post Status Page Incident",
            description: "Publish and pin an incident notice on a status page.",
            inputSchema: {
                slug: z.string().min(1),
                title: z.string().min(1).max(200),
                content: z.string().min(1).max(4000),
                style: z.enum(["info", "warning", "danger", "primary", "light", "dark"]).optional(),
            },
        },
        async ({ slug, ...rest }) => okResult(`Posted incident on '${slug}'.`, await apiCall("POST", `/api/v1/status-pages/${encodeURIComponent(slug)}/incidents`, rest))
    );

    server.registerTool(
        "trigger_autofix_dispatch",
        {
            title: "Trigger Cloud AI Auto-Fix PR",
            description: "Trigger configured AI Agent Auto-Fix cloud workflows (GitHub repository_dispatch / Claude Routine / webhook) to raise a fix PR.",
            inputSchema: {
                issueId: z.number().int().positive().optional(),
                monitorId: z.number().int().positive().optional(),
                notificationId: z.number().int().positive().optional(),
                instructions: z.string().max(1000).optional(),
            },
        },
        async (args) => okResult("Dispatched AI Auto-Fix job.", await apiCall("POST", "/api/v1/autofix/dispatch", args))
    );

    return server;
}

/**
 * CLI entrypoint starting the stdio MCP transport.
 * @returns {Promise<void>}
 */
async function main() {
    const server = createCliMcpServer();
    const transport = new StdioServerTransport();
    await server.connect(transport);
}

if (require.main === module) {
    main().catch((err) => {
        console.error("[status-board-mcp]", err);
        process.exit(1);
    });
}

module.exports = { createCliMcpServer };
