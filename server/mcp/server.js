const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { z } = require("zod");
const service = require("./service");
const manage = require("../monitors/manage");
const { MAX_SUMMARY } = require("../outages/summary");
const { DASHBOARD_APP_URI, renderDashboardAppHtml } = require("./ui-app");
const packageJson = require("../../package.json");

const UI_ENTRYPOINTS_META = {
    ui: { resourceUri: DASHBOARD_APP_URI },
    "ui/resourceUri": DASHBOARD_APP_URI,
    "openai/outputTemplate": DASHBOARD_APP_URI,
    "com.google.antigravity/ui": {
        entrypoints: [
            { type: "aux_pane", title: "Statusboard" },
            { type: "global", title: "Statusboard" },
        ],
    },
};

const INLINE_UI_META = {
    ui: { resourceUri: DASHBOARD_APP_URI },
    "ui/resourceUri": DASHBOARD_APP_URI,
    "openai/outputTemplate": DASHBOARD_APP_URI,
};

/**
 * Format a JSON payload as a clean MCP CallToolResult containing both readable text and `structuredContent`.
 * @param {string} summaryText Concise summary for the model
 * @param {object} data Structured data for MCP Apps UI and typed consumers
 * @returns {object} MCP tool result
 */
function okToolResult(summaryText, data) {
    return {
        content: [
            {
                type: "text",
                text: `${summaryText}\n\n${JSON.stringify(data, null, 2)}`,
            },
        ],
        structuredContent: data,
    };
}

/**
 * Check whether the current auth context has the required scope.
 * @param {{scopes?: string[]}} authContext Auth context
 * @param {string} scope Scope name
 * @returns {void}
 * @throws {Error} When missing scope
 */
function assertScope(authContext, scope) {
    if (Array.isArray(authContext?.scopes) && !authContext.scopes.includes(scope)) {
        throw new Error(`Insufficient scope: '${scope}' is required for this operation.`);
    }
}

/**
 * Create a scoped `McpServer` bound to an authenticated Statusboard user.
 * @param {{userId: string, scopes?: string[], method?: string}} authContext Authenticated user context
 * @returns {McpServer} Configured MCP Server instance
 * @throws {Error} When `authContext.userId` is missing
 */
function createStatusboardMcpServer(authContext) {
    if (!authContext?.userId) {
        throw new Error("Authenticated userId is required to create Statusboard MCP server");
    }
    const userId = String(authContext.userId);

    const server = new McpServer(
        {
            name: "statusboard",
            version: packageJson.version || "3.0.0",
        },
        {
            capabilities: {
                tools: {},
                resources: {},
                prompts: {},
            },
        }
    );

    // -------------------------------------------------------------------------
    // MCP App UI + JSON Resources
    // -------------------------------------------------------------------------
    server.registerResource(
        "statusboard-dashboard-ui",
        DASHBOARD_APP_URI,
        {
            title: "Statusboard Interactive Dashboard",
            description: "Interactive live monitor, outage, and error triage MCP App UI.",
            mimeType: "text/html;profile=mcp-app",
            _meta: {
                ui: {
                    prefersBorder: false,
                },
            },
        },
        async () => ({
            contents: [
                {
                    uri: DASHBOARD_APP_URI,
                    mimeType: "text/html;profile=mcp-app",
                    text: renderDashboardAppHtml(),
                },
            ],
        })
    );

    server.registerResource(
        "statusboard-overview",
        "statusboard://overview",
        {
            title: "Statusboard Overview",
            description: "Live JSON snapshot of all monitors, open incidents, and unresolved errors.",
            mimeType: "application/json",
        },
        async () => {
            assertScope(authContext, "mcp:read");
            const data = await service.getStatusOverview(userId);
            return {
                contents: [
                    {
                        uri: "statusboard://overview",
                        mimeType: "application/json",
                        text: JSON.stringify(data, null, 2),
                    },
                ],
            };
        }
    );

    server.registerResource(
        "statusboard-active-alerts",
        "statusboard://alerts/active",
        {
            title: "Active Statusboard Alerts",
            description: "All currently failing monitors, open outages, and unresolved errors with stack traces.",
            mimeType: "application/json",
        },
        async () => {
            assertScope(authContext, "mcp:read");
            const data = await service.getActiveAlertsTriageBundle(userId);
            return {
                contents: [
                    {
                        uri: "statusboard://alerts/active",
                        mimeType: "application/json",
                        text: JSON.stringify(data, null, 2),
                    },
                ],
            };
        }
    );

    // -------------------------------------------------------------------------
    // Read / Triage Tools
    // -------------------------------------------------------------------------
    server.registerTool(
        "get_status_overview",
        {
            title: "Statusboard Overview",
            description:
                "Fetch a complete live overview of Statusboard monitors, open outages, error tracking projects, unresolved errors, and status pages. Renders an interactive live console in MCP App hosts.",
            inputSchema: {},
            annotations: { readOnlyHint: true },
            _meta: UI_ENTRYPOINTS_META,
        },
        async () => {
            assertScope(authContext, "mcp:read");
            const overview = await service.getStatusOverview(userId);
            const c = overview.counts;
            return okToolResult(
                `Statusboard health: ${overview.overallHealth.toUpperCase()} (${c.up}/${c.totalMonitors} up, ${c.down} down, ${c.openIncidents} open outages, ${c.unresolvedErrors} unresolved errors).`,
                overview
            );
        }
    );

    server.registerTool(
        "list_monitors",
        {
            title: "List Monitors",
            description:
                "List uptime monitors with latest status, 24h/7d/30d uptime percentages, ping latency, tags, and linked error projects.",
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
            assertScope(authContext, "mcp:read");
            const monitors = await service.listMonitors(userId, args ?? {});
            return okToolResult(`Found ${monitors.length} monitor(s).`, { monitors });
        }
    );

    server.registerTool(
        "get_monitor_details",
        {
            title: "Get Monitor Details",
            description:
                "Inspect a monitor's configuration (secrets redacted), TLS certificate status, recent heartbeats, important state transitions, and linked unresolved errors.",
            inputSchema: {
                monitorId: z.number().int().positive(),
                heartbeatLimit: z.number().int().min(1).max(200).optional(),
            },
            annotations: { readOnlyHint: true },
        },
        async ({ monitorId, heartbeatLimit }) => {
            assertScope(authContext, "mcp:read");
            const details = await service.getMonitorDetails(userId, monitorId, { heartbeatLimit });
            return okToolResult(
                `Monitor #${monitorId} (${details.monitor.name}) is ${details.monitor.status}.`,
                details
            );
        }
    );

    server.registerTool(
        "list_incidents",
        {
            title: "List Outage Incidents",
            description: "List open, resolved, or all monitor outage incidents including acknowledgement and snooze states.",
            inputSchema: {
                state: z.enum(["all", "open", "resolved"]).optional(),
                before: z.string().optional(),
                limit: z.number().int().min(1).max(100).optional(),
            },
            annotations: { readOnlyHint: true },
        },
        async (args) => {
            assertScope(authContext, "mcp:read");
            const feed = await service.listIncidents(userId, args ?? {});
            return okToolResult(`Returned ${feed.incidents.length} incident(s).`, feed);
        }
    );

    server.registerTool(
        "list_error_projects",
        {
            title: "List Error Tracking Projects",
            description: "List Sentry-compatible error tracking projects, unresolved counts, linked monitors, and event totals.",
            inputSchema: {},
            annotations: { readOnlyHint: true },
        },
        async () => {
            assertScope(authContext, "mcp:read");
            const projects = await service.listErrorProjects(userId);
            return okToolResult(`Found ${projects.length} error tracking project(s).`, { projects });
        }
    );

    server.registerTool(
        "list_error_issues",
        {
            title: "List Error Issues",
            description:
                "List tracked application error issues filtered by status, project, linked monitor, environment, search query, or recency.",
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
            assertScope(authContext, "mcp:read");
            const result = await service.listErrorIssues(userId, args ?? {});
            return okToolResult(`Found ${result.issues.length} error issue(s).`, result);
        }
    );

    server.registerTool(
        "get_error_issue_details",
        {
            title: "Get Error Issue Details",
            description:
                "Retrieve full details for an error issue: symbolicated stack trace with source context lines, request URL, breadcrumbs, tags, user impact, and activity history.",
            inputSchema: {
                issueId: z.number().int().positive(),
                eventRowId: z.number().int().positive().optional(),
            },
            annotations: { readOnlyHint: true },
            _meta: INLINE_UI_META,
        },
        async ({ issueId, eventRowId }) => {
            assertScope(authContext, "mcp:read");
            const details = await service.getErrorIssueDetails(userId, issueId, eventRowId ?? null);
            return okToolResult(
                `Issue #${issueId} (${details.issue.title}) in ${details.issue.projectName} — ${details.formattedStack.length} stack frame(s).`,
                details
            );
        }
    );

    server.registerTool(
        "get_active_alerts_triage_bundle",
        {
            title: "Get Active Alerts Triage Bundle",
            description:
                "Fetch every failing/pending monitor (with recent heartbeats) and top unresolved errors (with full stack traces) in one call so an agent can immediately diagnose and fix issues or raise a PR.",
            inputSchema: {
                maxErrors: z.number().int().min(1).max(25).optional(),
                hours: z.number().positive().optional(),
            },
            annotations: { readOnlyHint: true },
            _meta: INLINE_UI_META,
        },
        async (args) => {
            assertScope(authContext, "mcp:read");
            const bundle = await service.getActiveAlertsTriageBundle(userId, args ?? {});
            return okToolResult(
                `Active triage bundle: ${bundle.failingMonitorCount} failing monitor(s), ${bundle.openIncidentCount} open outage(s), ${bundle.unresolvedErrorCount} unresolved error(s).`,
                bundle
            );
        }
    );

    server.registerTool(
        "list_status_pages",
        {
            title: "List Status Pages",
            description: "List public/private status pages and any currently pinned incidents.",
            inputSchema: {},
            annotations: { readOnlyHint: true },
        },
        async () => {
            assertScope(authContext, "mcp:read");
            const statusPages = await service.listStatusPages();
            return okToolResult(`Found ${statusPages.length} status page(s).`, { statusPages });
        }
    );

    // -------------------------------------------------------------------------
    // Action / Remediation Tools
    // -------------------------------------------------------------------------
    server.registerTool(
        "save_monitor",
        {
            title: "Create or Change a Monitor",
            description:
                "Create a monitor, or change one when monitorId is given. Fields: name, type, url, hostname, port, interval, retryInterval, retries, timeout, method, statusCodes, keyword, invertKeyword, jsonPath, jsonPathOperator, expectedValue, conditions, options, domainExpiry, severity, group, channels, recoveryChecks, slowMs, runbook, description, active. Fields left out keep their value.",
            inputSchema: {
                monitorId: z.number().int().positive().optional(),
                fields: z.record(z.string(), z.unknown()),
            },
            annotations: { destructiveHint: false },
        },
        async ({ monitorId, fields }) => {
            assertScope(authContext, "mcp:manage");
            const result = monitorId
                ? await manage.updateMonitor(userId, monitorId, fields)
                : await manage.createMonitor(userId, fields);
            return okToolResult(`Saved monitor "${result.monitor.name}".`, result);
        }
    );

    server.registerTool(
        "delete_monitor",
        {
            title: "Delete a Monitor",
            description: "Delete a monitor with its history. This cannot be undone.",
            inputSchema: { monitorId: z.number().int().positive() },
            annotations: { destructiveHint: true },
        },
        async ({ monitorId }) => {
            assertScope(authContext, "mcp:manage");
            const result = await manage.deleteMonitor(userId, monitorId);
            return okToolResult(`Deleted monitor "${result.name}".`, result);
        }
    );

    server.registerTool(
        "update_error_issues",
        {
            title: "Update Error Issues",
            description: "Resolve, reopen (unresolved), ignore, or delete one or more error issues.",
            inputSchema: {
                issueIds: z.array(z.number().int().positive()).min(1).max(200),
                action: z.enum(["resolved", "unresolved", "ignored", "delete"]),
            },
            annotations: { destructiveHint: false },
        },
        async ({ issueIds, action }) => {
            assertScope(authContext, "mcp:write");
            const result = await service.updateErrorIssues(userId, issueIds, action);
            return okToolResult(`Updated ${result.count} issue(s) to '${action}'.`, result);
        }
    );

    server.registerTool(
        "add_error_note",
        {
            title: "Add Error Issue Note",
            description: "Post an investigation summary, root-cause note, or PR URL onto an error issue's activity log.",
            inputSchema: {
                issueId: z.number().int().positive(),
                note: z.string().min(1).max(2000),
            },
        },
        async ({ issueId, note }) => {
            assertScope(authContext, "mcp:write");
            const result = await service.addErrorNote(userId, issueId, note);
            return okToolResult(`Added note to issue #${issueId}.`, result);
        }
    );

    server.registerTool(
        "report_autofix_result",
        {
            title: "Report Auto-Fix Result",
            description:
                "Call this once, when you have opened a pull request for an error issue or decided it needs no code fix. Statusboard records the result and tells the owner. Only one report is accepted per auto-fix.",
            inputSchema: {
                issueId: z.number().int().positive(),
                outcome: z.enum(["pr_opened", "no_fix"]),
                prUrl: z.string().max(300).optional(),
                summary: z.string().min(1).max(1500),
            },
        },
        async ({ issueId, outcome, prUrl, summary }) => {
            assertScope(authContext, "mcp:write");
            const result = await service.reportAutofixResult(userId, issueId, { outcome, prUrl, summary });
            return okToolResult(`Recorded the auto-fix result for issue #${issueId}.`, result);
        }
    );

    server.registerTool(
        "add_incident_summary",
        {
            title: "Add Incident Summary",
            description:
                "Call this once, when a Statusboard request asked you to summarize an incident. The text is plain text for the owner: the likely cause, the evidence for it, and what to check first. Only one answer is accepted per request.",
            inputSchema: {
                incidentKey: z.string().min(3),
                summary: z.string().min(1).max(MAX_SUMMARY),
            },
        },
        async ({ incidentKey, summary }) => {
            assertScope(authContext, "mcp:write");
            const result = await service.addIncidentSummary(userId, incidentKey, summary);
            return okToolResult(`Added the summary to incident ${incidentKey}.`, result);
        }
    );

    server.registerTool(
        "acknowledge_incident",
        {
            title: "Acknowledge Outage Incident",
            description: "Acknowledge an active monitor outage incident by its incidentKey (`<monitorId>@<startedAt>`).",
            inputSchema: {
                incidentKey: z.string().min(3),
            },
        },
        async ({ incidentKey }) => {
            assertScope(authContext, "mcp:write");
            const state = await service.acknowledgeIncident(userId, incidentKey);
            return okToolResult(`Acknowledged incident ${incidentKey}.`, { state });
        }
    );

    server.registerTool(
        "snooze_incident",
        {
            title: "Snooze Outage Incident",
            description: "Snooze alerts for an active outage incident for a number of minutes.",
            inputSchema: {
                incidentKey: z.string().min(3),
                minutes: z.number().int().min(1).max(1440),
            },
        },
        async ({ incidentKey, minutes }) => {
            assertScope(authContext, "mcp:write");
            const state = await service.snoozeIncident(userId, incidentKey, minutes);
            return okToolResult(`Snoozed incident ${incidentKey} for ${minutes} minute(s).`, { state });
        }
    );

    server.registerTool(
        "pause_monitor",
        {
            title: "Pause Monitor",
            description: "Pause an active uptime monitor during maintenance or remediation.",
            inputSchema: {
                monitorId: z.number().int().positive(),
            },
        },
        async ({ monitorId }) => {
            assertScope(authContext, "mcp:write");
            const monitor = await service.pauseMonitor(userId, monitorId);
            return okToolResult(`Paused monitor #${monitorId} (${monitor.name}).`, { monitor });
        }
    );

    server.registerTool(
        "resume_monitor",
        {
            title: "Resume Monitor",
            description: "Resume a paused uptime monitor.",
            inputSchema: {
                monitorId: z.number().int().positive(),
            },
        },
        async ({ monitorId }) => {
            assertScope(authContext, "mcp:write");
            const monitor = await service.resumeMonitor(userId, monitorId);
            return okToolResult(`Resumed monitor #${monitorId} (${monitor.name}).`, { monitor });
        }
    );

    server.registerTool(
        "create_status_page_incident",
        {
            title: "Post Status Page Incident",
            description: "Publish and pin an incident notice on a Statusboard status page.",
            inputSchema: {
                slug: z.string().min(1),
                title: z.string().min(1).max(200),
                content: z.string().min(1).max(4000),
                style: z.enum(["info", "warning", "danger", "primary", "light", "dark"]).optional(),
            },
        },
        async ({ slug, title, content, style }) => {
            assertScope(authContext, "mcp:write");
            const incident = await service.postStatusPageIncident(slug, { title, content, style });
            return okToolResult(`Posted incident '${title}' on status page '${slug}'.`, { incident });
        }
    );

    server.registerTool(
        "trigger_autofix_dispatch",
        {
            title: "Trigger Cloud AI Auto-Fix PR",
            description:
                "Dispatch an error issue or failing monitor to configured AI Agent Auto-Fix channels (GitHub repository_dispatch for Claude Code / OpenAI Codex, Claude Cloud Routine, or webhook) to open an automated fix PR.",
            inputSchema: {
                issueId: z.number().int().positive().optional(),
                monitorId: z.number().int().positive().optional(),
                notificationId: z.number().int().positive().optional(),
                instructions: z.string().max(1000).optional(),
            },
        },
        async (args) => {
            assertScope(authContext, "mcp:write");
            const result = await service.triggerAutofixDispatch(userId, args ?? {});
            return okToolResult(
                `Dispatched auto-fix job to ${result.dispatches.length} channel(s).`,
                result
            );
        }
    );

    // -------------------------------------------------------------------------
    // Reusable Agent Prompts
    // -------------------------------------------------------------------------
    server.registerPrompt(
        "diagnose_and_fix_error",
        {
            title: "Diagnose & Fix Error Issue",
            description: "Fetch an error's stack trace from Statusboard, fix the root cause in the repo, and record the fix.",
            argsSchema: {
                issueId: z.string().describe("Numeric error issue ID from Statusboard"),
            },
        },
        async ({ issueId }) => ({
            messages: [
                {
                    role: "user",
                    content: {
                        type: "text",
                        text: [
                            `1. Call \`get_error_issue_details\` with \`issueId: ${Number(issueId) || issueId}\`.`,
                            "2. Inspect the stack frames (`formattedStack`), culprit, release, breadcrumbs, and request context.",
                            "3. Locate the corresponding source file(s) in this repository and identify the exact root cause.",
                            "4. Implement a clean, minimal fix along with regression tests, and run the test suite to verify.",
                            "5. Call `add_error_note` on Statusboard with the root cause and fix summary (or PR URL), and mark the issue `resolved` via `update_error_issues` if verified.",
                        ].join("\n"),
                    },
                },
            ],
        })
    );

    server.registerPrompt(
        "investigate_downtime",
        {
            title: "Investigate Monitor Downtime",
            description: "Diagnose why a monitored service is down or degraded using heartbeats, TLS info, and linked errors.",
            argsSchema: {
                monitorId: z.string().describe("Numeric monitor ID from Statusboard"),
            },
        },
        async ({ monitorId }) => ({
            messages: [
                {
                    role: "user",
                    content: {
                        type: "text",
                        text: [
                            `1. Call \`get_monitor_details\` with \`monitorId: ${Number(monitorId) || monitorId}\`.`,
                            "2. Review `recentHeartbeats`, `importantEvents`, `tlsInfo`, and `unresolvedLinkedErrors`.",
                            "3. If linked errors exist, call `get_error_issue_details` on the top unresolved issues.",
                            "4. Check the codebase/configs for the failing endpoint, fix any code/config/TLS/healthcheck bugs, verify tests, and recommend or raise a PR.",
                        ].join("\n"),
                    },
                },
            ],
        })
    );

    server.registerPrompt(
        "triage_active_alerts",
        {
            title: "Triage Active Alerts",
            description: "Sweep all currently failing monitors and unresolved errors on Statusboard and prioritize fixes.",
        },
        async () => ({
            messages: [
                {
                    role: "user",
                    content: {
                        type: "text",
                        text: [
                            "1. Call `get_active_alerts_triage_bundle`.",
                            "2. Summarize all failing monitors, open outages, and top unresolved errors ranked by user impact & recency.",
                            "3. For the highest-priority errors in this repository, diagnose the root cause, fix with tests, and prepare a PR.",
                        ].join("\n"),
                    },
                },
            ],
        })
    );

    return server;
}

module.exports = {
    createStatusboardMcpServer,
};
