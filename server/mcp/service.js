const dayjs = require("dayjs");
const { R } = require("redbean-node");
const { UP, DOWN, PENDING, MAINTENANCE } = require("../../src/util");
const Monitor = require("../model/monitor");
const StatusPage = require("../model/status_page");
const { Settings } = require("../settings");
const { UptimeCalculator } = require("../uptime-calculator");
const { StatusboardServer } = require("../statusboard-server");
const { getIncidentFeed } = require("../mobile/incidents");
const { announce, cleanState } = require("../status-pages/updates");
const { acknowledge, snooze } = require("../mobile/ack");
const errorProjects = require("../errors/projects");
const errorStore = require("../errors/store");
const { reportSummary } = require("../outages/summary");
const { reportAutofix } = require("../errors/autofix-state");
const { Notification } = require("../notification");

const STATUS_LABELS = {
    [DOWN]: "down",
    [UP]: "up",
    [PENDING]: "pending",
    [MAINTENANCE]: "maintenance",
};

/**
 * Convert numeric Statusboard status code to human-readable status string.
 * @param {number|null|undefined} status Numeric status
 * @returns {"up"|"down"|"pending"|"maintenance"|"unknown"} Status string
 */
function toStatusLabel(status) {
    return STATUS_LABELS[status] ?? "unknown";
}

/**
 * Require a monitor owned by `userId`.
 * @param {string} userId Owner user ID
 * @param {number|string} monitorId Monitor ID
 * @returns {Promise<object>} Monitor bean
 */
async function requireOwnedMonitor(userId, monitorId) {
    const id = Number(monitorId);
    if (!Number.isInteger(id) || id <= 0) {
        throw new Error("Invalid monitorId");
    }
    const monitor = await R.findOne("monitor", " id = ? AND user_id = ? ", [id, userId]);
    if (!monitor) {
        throw new Error("Monitor not found");
    }
    return monitor;
}

/**
 * Compute uptime metrics safely for a monitor.
 * @param {number} monitorId Monitor ID
 * @returns {Promise<{uptime24h: number|null, avgPing24h: number|null, uptime7d: number|null, uptime30d: number|null}>} Metrics
 */
async function getMonitorUptimeMetrics(monitorId) {
    try {
        const calc = await UptimeCalculator.getUptimeCalculator(monitorId);
        const d24 = calc.get24Hour();
        const d7 = calc.get7Day();
        const d30 = calc.get30Day();
        return {
            uptime24h: typeof d24?.uptime === "number" ? Number((d24.uptime * 100).toFixed(2)) : null,
            avgPing24h: typeof d24?.avgPing === "number" ? Math.round(d24.avgPing) : null,
            uptime7d: typeof d7?.uptime === "number" ? Number((d7.uptime * 100).toFixed(2)) : null,
            uptime30d: typeof d30?.uptime === "number" ? Number((d30.uptime * 100).toFixed(2)) : null,
        };
    } catch (_) {
        return { uptime24h: null, avgPing24h: null, uptime7d: null, uptime30d: null };
    }
}

/**
 * List monitors belonging to `userId` with latest heartbeat, uptime, and optional filtering.
 * @param {string} userId Owner user ID
 * @param {object} filter Optional filters
 * @param {"all"|"up"|"down"|"pending"|"maintenance"|"unknown"} filter.status Filter by status label
 * @param {string} filter.type Filter by monitor type
 * @param {string} filter.search Case-insensitive substring on name, url, hostname, or description
 * @param {string} filter.tag Filter by tag name
 * @param {boolean} filter.activeOnly Only include active monitors
 * @param {number} filter.limit Max monitors to return (default 100, max 500)
 * @returns {Promise<object[]>} Sanitized monitor summaries
 */
async function listMonitors(userId, filter = {}) {
    const monitors = await R.find("monitor", " user_id = ? ORDER BY weight DESC, id ASC ", [userId]);
    if (monitors.length === 0) {
        return [];
    }

    const monitorIds = monitors.map((m) => m.id);
    const preloadData = await Monitor.preparePreloadData(
        monitors.map((m) => ({ id: m.id, active: m.active, name: m.name }))
    );

    const latestBeats = await R.knex("heartbeat as h")
        .whereIn("h.monitor_id", monitorIds)
        .whereIn("h.id", function () {
            this.select(R.knex.raw("MAX(id)")).from("heartbeat").whereIn("monitor_id", monitorIds).groupBy("monitor_id");
        })
        .select("h.monitor_id", "h.status", "h.time", "h.msg", "h.ping", "h.duration", "h.down_count");

    const beatByMonitor = new Map(latestBeats.map((b) => [b.monitor_id, b]));
    const projects = await R.knex("error_project").where({ user_id: userId }).whereNotNull("monitor_id").select("id", "name", "monitor_id");
    const projectsByMonitor = new Map();
    for (const p of projects) {
        const list = projectsByMonitor.get(p.monitor_id) ?? [];
        list.push({ id: p.id, name: p.name });
        projectsByMonitor.set(p.monitor_id, list);
    }

    const searchNeedle = typeof filter.search === "string" ? filter.search.trim().toLowerCase() : "";
    const tagFilter = typeof filter.tag === "string" ? filter.tag.trim().toLowerCase() : "";
    const typeFilter = typeof filter.type === "string" ? filter.type.trim().toLowerCase() : "";
    const statusFilter = typeof filter.status === "string" ? filter.status.trim().toLowerCase() : "all";
    const activeOnly = Boolean(filter.activeOnly);
    const limit = Math.min(Math.max(Number(filter.limit) || 100, 1), 500);

    const results = [];
    for (const bean of monitors) {
        const safe = bean.toJSON(preloadData, false);
        const beat = beatByMonitor.get(bean.id) ?? null;
        const statusLabel = !safe.active ? "paused" : safe.maintenance ? "maintenance" : toStatusLabel(beat?.status);

        if (activeOnly && !safe.active) {
            continue;
        }
        if (statusFilter && statusFilter !== "all" && statusLabel !== statusFilter) {
            continue;
        }
        if (typeFilter && String(safe.type || "").toLowerCase() !== typeFilter) {
            continue;
        }
        if (tagFilter && !(safe.tags || []).some((t) => String(t.name || "").toLowerCase() === tagFilter)) {
            continue;
        }
        if (searchNeedle) {
            const hay = `${safe.name || ""} ${safe.url || ""} ${safe.hostname || ""} ${safe.description || ""}`.toLowerCase();
            if (!hay.includes(searchNeedle)) {
                continue;
            }
        }

        const metrics = await getMonitorUptimeMetrics(bean.id);
        results.push({
            id: safe.id,
            name: safe.name,
            type: safe.type,
            subtype: safe.subtype ?? null,
            url: safe.url ?? null,
            hostname: safe.hostname ?? null,
            port: safe.port ?? null,
            active: Boolean(safe.active),
            maintenance: Boolean(safe.maintenance),
            severity: safe.severity ?? "normal",
            intervalSeconds: safe.interval,
            status: statusLabel,
            statusCode: beat?.status ?? null,
            lastCheckAt: beat?.time ?? null,
            lastMessage: beat?.msg ?? null,
            lastPingMs: typeof beat?.ping === "number" ? Math.round(beat.ping) : null,
            uptime24h: metrics.uptime24h,
            uptime7d: metrics.uptime7d,
            uptime30d: metrics.uptime30d,
            avgPing24h: metrics.avgPing24h,
            tags: (safe.tags || []).map((t) => ({ name: t.name, value: t.value, color: t.color })),
            linkedErrorProjects: projectsByMonitor.get(bean.id) ?? [],
        });

        if (results.length >= limit) {
            break;
        }
    }

    return results;
}

/**
 * Get detailed diagnostics for a single monitor, including recent heartbeats, TLS info, and linked errors.
 * @param {string} userId Owner user ID
 * @param {number} monitorId Monitor ID
 * @param {object} options Options
 * @param {number} options.heartbeatLimit Number of recent heartbeats (default 40, max 200)
 * @returns {Promise<object>} Monitor detail payload
 */
async function getMonitorDetails(userId, monitorId, { heartbeatLimit = 40 } = {}) {
    const monitor = await requireOwnedMonitor(userId, monitorId);
    const preloadData = await Monitor.preparePreloadData([{ id: monitor.id, active: monitor.active, name: monitor.name }]);
    const safeConfig = monitor.toJSON(preloadData, false);
    const limit = Math.min(Math.max(Number(heartbeatLimit) || 40, 1), 200);

    const recentHeartbeats = await R.knex("heartbeat")
        .where({ monitor_id: monitor.id })
        .orderBy("id", "desc")
        .limit(limit)
        .select("id", "status", "time", "msg", "ping", "duration", "important", "retries");

    const importantEvents = await R.knex("heartbeat")
        .where({ monitor_id: monitor.id, important: true })
        .orderBy("id", "desc")
        .limit(25)
        .select("id", "status", "time", "msg", "ping", "duration");

    let tlsInfo = null;
    const tlsRow = await R.knex("monitor_tls_info").where({ monitor_id: monitor.id }).first();
    if (tlsRow?.info_json) {
        try {
            tlsInfo = JSON.parse(tlsRow.info_json);
        } catch (_) {
            tlsInfo = null;
        }
    }

    const linkedProjects = await R.knex("error_project").where({ user_id: userId, monitor_id: monitor.id }).select("id", "name", "slug", "platform");
    const linkedIssues = await errorStore.listIssues(userId, { monitorId: monitor.id, status: "unresolved" });
    const metrics = await getMonitorUptimeMetrics(monitor.id);
    const latest = recentHeartbeats[0] ?? null;

    return {
        monitor: {
            ...safeConfig,
            status: !safeConfig.active ? "paused" : safeConfig.maintenance ? "maintenance" : toStatusLabel(latest?.status),
        },
        metrics,
        tlsInfo,
        recentHeartbeats: recentHeartbeats.map((b) => ({
            id: b.id,
            status: toStatusLabel(b.status),
            statusCode: b.status,
            time: b.time,
            msg: b.msg,
            pingMs: typeof b.ping === "number" ? Math.round(b.ping) : null,
            durationSeconds: b.duration,
            important: Boolean(b.important),
        })),
        importantEvents: importantEvents.map((b) => ({
            id: b.id,
            status: toStatusLabel(b.status),
            time: b.time,
            msg: b.msg,
            pingMs: typeof b.ping === "number" ? Math.round(b.ping) : null,
        })),
        linkedErrorProjects: linkedProjects,
        unresolvedLinkedErrors: linkedIssues.slice(0, 20),
    };
}

/**
 * Pause a monitor (DB + active timer if running).
 * @param {string} userId Owner user ID
 * @param {number} monitorId Monitor ID
 * @returns {Promise<{id: number, name: string, active: boolean}>} Result
 */
async function pauseMonitor(userId, monitorId) {
    const monitor = await requireOwnedMonitor(userId, monitorId);
    await R.exec("UPDATE monitor SET active = 0 WHERE id = ? AND user_id = ? ", [monitor.id, userId]);

    const sb = StatusboardServer.getInstance();
    if (sb?.monitorList && monitor.id in sb.monitorList) {
        await sb.monitorList[monitor.id].stop();
        sb.monitorList[monitor.id].active = 0;
    }
    if (sb?.io) {
        sb.io.to(userId).emit("monitorList", { [monitor.id]: { ...monitor.toJSON(await Monitor.preparePreloadData([{ id: monitor.id, active: 0, name: monitor.name }]), false), active: false } });
    }
    return { id: monitor.id, name: monitor.name, active: false };
}

/**
 * Resume a monitor (DB + start loop if StatusboardServer is active).
 * @param {string} userId Owner user ID
 * @param {number} monitorId Monitor ID
 * @returns {Promise<{id: number, name: string, active: boolean}>} Result
 */
async function resumeMonitor(userId, monitorId) {
    const monitor = await requireOwnedMonitor(userId, monitorId);
    await R.exec("UPDATE monitor SET active = 1 WHERE id = ? AND user_id = ? ", [monitor.id, userId]);
    const refreshed = await R.findOne("monitor", " id = ? ", [monitor.id]);

    const sb = StatusboardServer.getInstance();
    if (sb?.monitorList && sb?.io && refreshed) {
        if (refreshed.id in sb.monitorList) {
            await sb.monitorList[refreshed.id].stop();
        }
        sb.monitorList[refreshed.id] = refreshed;
        try {
            await refreshed.start(sb.io);
        } catch (_) {
            // In isolated tests without full server boot, DB update still succeeds
        }
    }
    return { id: monitor.id, name: monitor.name, active: true };
}

/**
 * List monitor outage incidents for `userId`.
 * @param {string} userId Owner user ID
 * @param {object} filter Options passed to `getIncidentFeed`
 * @returns {Promise<{incidents: object[], nextBefore: ?string}>} Incident feed
 */
async function listIncidents(userId, filter = {}) {
    return getIncidentFeed({
        userId,
        state: filter.state ?? "all",
        before: filter.before ?? null,
        limit: filter.limit ?? 50,
    });
}

/**
 * Acknowledge an incident outage.
 * @param {string} userId Owner user ID
 * @param {string} incidentKey Incident key (`<monitorId>@<startedAt>`)
 * @returns {Promise<object>} Updated acknowledgement state
 */
async function acknowledgeIncident(userId, incidentKey) {
    return acknowledge({ userId, incidentKey });
}

/**
 * Snooze an incident outage for N minutes.
 * @param {string} userId Owner user ID
 * @param {string} incidentKey Incident key
 * @param {number} minutes Snooze minutes
 * @returns {Promise<object>} Updated snooze state
 */
async function snoozeIncident(userId, incidentKey, minutes) {
    return snooze({ userId, incidentKey, minutes });
}

/**
 * List error tracking projects for `userId`.
 * @param {string} userId Owner user ID
 * @returns {Promise<object[]>} Error projects
 */
async function listErrorProjects(userId) {
    return errorProjects.listProjects(userId);
}

/**
 * List error issues for `userId`.
 * @param {string} userId Owner user ID
 * @param {object} filter Filter object
 * @returns {Promise<{issues: object[], environments: string[]}>} Issues and known environments
 */
async function listErrorIssues(userId, filter = {}) {
    const [issues, environments] = await Promise.all([
        errorStore.listIssues(userId, filter),
        errorStore.listEnvironments(userId),
    ]);
    return { issues, environments };
}

/**
 * Format stack frames into a concise readable string for LLM triage.
 * @param {object|null} event Stored error event
 * @returns {string[]} Formatted stack lines
 */
function formatEventStack(event) {
    if (!event || !Array.isArray(event.exceptions) || event.exceptions.length === 0) {
        return [];
    }
    const latestException = event.exceptions[event.exceptions.length - 1];
    const frames = Array.isArray(latestException?.frames) ? [...latestException.frames].reverse() : [];
    return frames.slice(0, 25).map((frame) => {
        const loc = `${frame.filename || frame.abs_path || frame.module || "?"}:${frame.lineno ?? "?"}${frame.colno ? `:${frame.colno}` : ""}`;
        const fn = frame.function || "<anonymous>";
        const line = frame.context_line ? ` | ${String(frame.context_line).trim()}` : "";
        return `${fn} (${loc})${line}`;
    });
}

/**
 * Get full error issue details with formatted stack trace and breadcrumbs.
 * @param {string} userId Owner user ID
 * @param {number} issueId Issue ID
 * @param {?number} eventRowId Optional specific event row ID
 * @returns {Promise<object>} Issue detail payload
 */
async function getErrorIssueDetails(userId, issueId, eventRowId = null) {
    const detail = await errorStore.getIssue(userId, Number(issueId), eventRowId ? Number(eventRowId) : null);
    return {
        ...detail,
        formattedStack: formatEventStack(detail.event),
    };
}

/**
 * Bulk update error issues (`resolved`, `unresolved`, `ignored`, `delete`).
 * @param {string} userId Owner user ID
 * @param {number[]} issueIds Issue IDs
 * @param {"unresolved"|"resolved"|"ignored"|"delete"} action Action
 * @returns {Promise<{ok: boolean, count: number, action: string}>} Result
 */
async function updateErrorIssues(userId, issueIds, action) {
    await errorStore.updateIssues(userId, issueIds, action);
    return { ok: true, count: Array.isArray(issueIds) ? issueIds.length : 0, action };
}

/**
 * Add an investigation note (or PR link) to an error issue.
 * @param {string} userId Owner user ID
 * @param {number} issueId Issue ID
 * @param {string} note Note text
 * @returns {Promise<{ok: boolean, issueId: number}>} Result
 */
async function addErrorNote(userId, issueId, note) {
    await errorStore.addNote(userId, Number(issueId), note);
    return { ok: true, issueId: Number(issueId) };
}

/**
 * Record what an auto-fix session found and notify the owner.
 * @param {string} userId Owner user ID
 * @param {number} issueId Issue ID
 * @param {{outcome: string, prUrl: ?string, summary: string}} input Result
 * @returns {Promise<{ok: boolean, issueId: number, notified: boolean}>} Result
 */
async function reportAutofixResult(userId, issueId, input) {
    const { notified } = await reportAutofix(userId, Number(issueId), input);
    return { ok: true, issueId: Number(issueId), notified };
}

/**
 * List status pages and their active pinned incidents.
 * @returns {Promise<object[]>} Status pages
 */
async function listStatusPages() {
    const rows = await R.findAll("status_page", " ORDER BY title ");
    const result = [];
    for (const sp of rows) {
        const json = await sp.toJSON();
        const pinnedIncident = await R.findOne("incident", " status_page_id = ? AND pin = 1 AND active = 1 ORDER BY id DESC ", [sp.id]);
        result.push({
            ...json,
            pinnedIncident: pinnedIncident ? pinnedIncident.toPublicJSON() : null,
        });
    }
    return result;
}

/**
 * Post or update a pinned incident on a status page.
 * @param {string} slug Status page slug
 * @param {object} incident Incident payload (`title`, `content`, `style`)
 * @returns {Promise<object>} Created incident
 */
async function postStatusPageIncident(slug, incident) {
    const title = String(incident?.title ?? "").trim();
    const content = String(incident?.content ?? "").trim();
    if (!title || !content) {
        throw new Error("Both title and content are required.");
    }
    const style = ["info", "warning", "danger", "primary", "light", "dark"].includes(incident?.style)
        ? incident.style
        : "warning";

    const statusPageID = await StatusPage.slugToID(String(slug || "").toLowerCase());
    if (!statusPageID) {
        throw new Error(`Status page '${slug}' not found`);
    }

    const bean = R.dispense("incident");
    bean.title = title;
    bean.content = content;
    bean.style = style;
    bean.pin = true;
    bean.active = true;
    bean.status_page_id = statusPageID;
    bean.created_date = R.isoDateTime(dayjs.utc());
    if (incident.state) {
        bean.state = cleanState(incident.state);
    }
    await R.store(bean);
    announce(statusPageID, title, bean.state, content);
    return bean.toPublicJSON();
}

/**
 * Build a complete live Statusboard overview used by both the MCP overview tool and interactive MCP App UI.
 * @param {string} userId Owner user ID
 * @returns {Promise<object>} Overview snapshot
 */
async function getStatusOverview(userId) {
    const [monitors, openIncidentsFeed, projects, issuesRes, statusPages, primaryBaseURL] = await Promise.all([
        listMonitors(userId, { limit: 250 }),
        listIncidents(userId, { state: "open", limit: 50 }),
        listErrorProjects(userId),
        listErrorIssues(userId, { status: "unresolved", sort: "lastSeen" }),
        listStatusPages(),
        Settings.get("primaryBaseURL").catch(() => null),
    ]);

    const counts = {
        totalMonitors: monitors.length,
        up: monitors.filter((m) => m.status === "up").length,
        down: monitors.filter((m) => m.status === "down").length,
        pending: monitors.filter((m) => m.status === "pending").length,
        maintenance: monitors.filter((m) => m.status === "maintenance").length,
        paused: monitors.filter((m) => m.status === "paused").length,
        openIncidents: openIncidentsFeed.incidents.length,
        errorProjects: projects.length,
        unresolvedErrors: issuesRes.issues.length,
        statusPages: statusPages.length,
    };

    const overallHealth =
        counts.down > 0 ? "outage" : counts.pending > 0 || counts.unresolvedErrors > 0 ? "degraded" : "healthy";

    return {
        generatedAt: new Date().toISOString(),
        primaryBaseURL: primaryBaseURL || null,
        overallHealth,
        counts,
        monitors,
        openIncidents: openIncidentsFeed.incidents,
        errorProjects: projects,
        unresolvedErrors: issuesRes.issues.slice(0, 25),
        environments: issuesRes.environments,
        statusPages,
    };
}

/**
 * Build an actionable remediation bundle containing every DOWN/PENDING monitor (with recent failure beats)
 * and top unresolved/regressed errors (with stack traces) so an agent can diagnose and open a PR in one pass.
 * @param {string} userId Owner user ID
 * @param {object} options Options
 * @param {number} options.maxErrors Max detailed errors to include (default 10, max 25)
 * @param {number} options.hours Only errors seen in last N hours
 * @returns {Promise<object>} Active alerts triage bundle
 */
async function getActiveAlertsTriageBundle(userId, { maxErrors = 10, hours } = {}) {
    const monitors = await listMonitors(userId, { limit: 250 });
    const failingMonitors = monitors.filter((m) => m.status === "down" || m.status === "pending");

    const monitorDiagnostics = [];
    for (const m of failingMonitors.slice(0, 20)) {
        monitorDiagnostics.push(await getMonitorDetails(userId, m.id, { heartbeatLimit: 10 }));
    }

    const openIncidents = await listIncidents(userId, { state: "open", limit: 30 });
    const unresolvedIssues = await errorStore.listIssues(userId, {
        status: "unresolved",
        sort: "lastSeen",
        ...(hours ? { hours: Number(hours) } : {}),
    });

    const cap = Math.min(Math.max(Number(maxErrors) || 10, 1), 25);
    const detailedErrors = [];
    for (const issue of unresolvedIssues.slice(0, cap)) {
        detailedErrors.push(await getErrorIssueDetails(userId, issue.id));
    }

    return {
        generatedAt: new Date().toISOString(),
        failingMonitorCount: failingMonitors.length,
        openIncidentCount: openIncidents.incidents.length,
        unresolvedErrorCount: unresolvedIssues.length,
        failingMonitors: monitorDiagnostics,
        openIncidents: openIncidents.incidents,
        detailedErrors,
    };
}

/**
 * Trigger configured AI Auto-Fix notification channels manually for an error issue or failing monitor.
 * @param {string} userId Owner user ID
 * @param {object} params Target options
 * @param {number} params.issueId Issue ID to dispatch
 * @param {number} params.monitorId Monitor ID to dispatch
 * @param {number} params.notificationId Specific notification channel ID
 * @param {string} params.instructions Additional instructions for the cloud agent
 * @returns {Promise<object>} Dispatch results
 */
async function triggerAutofixDispatch(userId, { issueId, monitorId, notificationId, instructions } = {}) {
    if (!issueId && !monitorId) {
        throw new Error("Either issueId or monitorId is required");
    }

    let query = R.knex("notification").where({ user_id: userId, active: true });
    if (notificationId) {
        query = query.where({ id: Number(notificationId) });
    }
    const channels = await query.select();
    const autofixChannels = channels.filter((row) => {
        try {
            const cfg = JSON.parse(row.config || "{}");
            return cfg.type === "aiAgentAutofix";
        } catch (_) {
            return false;
        }
    });

    if (autofixChannels.length === 0) {
        throw new Error("No active 'AI Agent Auto-Fix (Cloud PR)' notification channel found.");
    }

    const baseUrl = (await Settings.get("primaryBaseURL").catch(() => "")) || "";
    const cleanBase = baseUrl.replace(/\/+$/, "");

    let msg = "";
    let monitorJSON = null;
    let heartbeatJSON = null;
    let meta = {};

    if (issueId) {
        const details = await getErrorIssueDetails(userId, Number(issueId));
        const issue = details.issue;
        const link = cleanBase ? `${cleanBase}/errors/${issue.id}` : "";
        msg = `[${issue.projectName}] Manual AI Auto-Fix triggered for: ${issue.title}`;
        meta = {
            kind: "error",
            issueId: issue.id,
            monitorId: null,
            monitorName: issue.projectName,
            repo: (await R.knex("error_project").where({ id: issue.projectId }).first("github_repo"))?.github_repo || "",
            manualTrigger: true,
            instructions: instructions ? String(instructions).slice(0, 1000) : "",
            error: {
                project: issue.projectName,
                change: issue.regressed ? "regressed" : "new",
                title: issue.title,
                type: issue.type,
                message: issue.value || issue.title,
                level: issue.level,
                environment: issue.environment,
                release: issue.lastRelease,
                time: new Date().toISOString(),
                url: details.event?.request?.url || "",
                eventId: details.event?.eventId || "",
                stack: details.formattedStack.slice(0, 12),
                breadcrumbs: (details.event?.breadcrumbs || []).slice(-10).map((b) => `${b.category || b.type || "log"}: ${b.message || ""}`),
                link,
            },
        };
    } else {
        const details = await getMonitorDetails(userId, Number(monitorId), { heartbeatLimit: 5 });
        monitorJSON = details.monitor;
        const latest = details.recentHeartbeats[0];
        heartbeatJSON = latest
            ? {
                  status: latest.statusCode,
                  time: latest.time,
                  msg: latest.msg,
                  ping: latest.pingMs,
              }
            : { status: DOWN, time: new Date().toISOString(), msg: "Manual autofix dispatch", ping: null };
        msg = `[${monitorJSON.name}] Manual AI Auto-Fix triggered (${monitorJSON.status})`;
        meta = {
            kind: "down",
            monitorId: monitorJSON.id,
            monitorName: monitorJSON.name,
            manualTrigger: true,
            instructions: instructions ? String(instructions).slice(0, 1000) : "",
        };
    }

    const provider = Notification.providerList?.aiAgentAutofix;
    if (!provider) {
        throw new Error("aiAgentAutofix notification provider is not registered");
    }

    const results = [];
    for (const row of autofixChannels) {
        const cfg = JSON.parse(row.config || "{}");
        try {
            const responseText = await provider.send(cfg, msg, monitorJSON, heartbeatJSON, meta);
            results.push({ notificationId: row.id, name: row.name, ok: true, msg: responseText });
        } catch (error) {
            results.push({ notificationId: row.id, name: row.name, ok: false, msg: error.message });
        }
    }

    return { ok: results.some((r) => r.ok), dispatches: results };
}

module.exports = {
    toStatusLabel,
    getStatusOverview,
    listMonitors,
    getMonitorDetails,
    pauseMonitor,
    resumeMonitor,
    listIncidents,
    acknowledgeIncident,
    snoozeIncident,
    listErrorProjects,
    listErrorIssues,
    getErrorIssueDetails,
    updateErrorIssues,
    addErrorNote,
    reportAutofixResult,
    addIncidentSummary: reportSummary,
    listStatusPages,
    postStatusPageIncident,
    getActiveAlertsTriageBundle,
    triggerAutofixDispatch,
};
