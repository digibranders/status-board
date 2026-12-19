/*
 * Pure aggregation, cross-linking, filtering, and sorting helpers for the
 * product-wide All Projects screen.
 */

export const STATUS_RANK = {
    down: 0,
    degraded: 1,
    up: 2,
    maintenance: 3,
    unknown: 4,
    paused: 5,
};

const HEARTBEAT_TO_STATUS = {
    0: "down",
    1: "up",
    2: "degraded",
    3: "maintenance",
};

/**
 * Derive a normalized status string from a monitor and its latest heartbeat.
 * @param {object|null|undefined} monitor Monitor object from monitorList
 * @param {Record<string, Array<object>>} heartbeatList Heartbeat list keyed by monitor ID
 * @returns {"up"|"degraded"|"down"|"maintenance"|"paused"|"unknown"} Normalized status
 */
export function monitorStatus(monitor, heartbeatList = {}) {
    if (!monitor) {
        return "unknown";
    }
    if (monitor.active === false || monitor.active === 0) {
        return "paused";
    }
    const beats = heartbeatList?.[monitor.id];
    const latest = Array.isArray(beats) && beats.length > 0 ? beats[beats.length - 1] : null;
    if (!latest || latest.status === undefined || latest.status === null) {
        return "unknown";
    }
    return HEARTBEAT_TO_STATUS[latest.status] || "unknown";
}

/**
 * Read the latest heartbeat message for a monitor, if any.
 * @param {object|null|undefined} monitor Monitor object
 * @param {Record<string, Array<object>>} heartbeatList Heartbeat list keyed by monitor ID
 * @returns {string} Latest message or empty string
 */
function latestMonitorMessage(monitor, heartbeatList) {
    if (!monitor) {
        return "";
    }
    const beats = heartbeatList?.[monitor.id];
    const latest = Array.isArray(beats) && beats.length > 0 ? beats[beats.length - 1] : null;
    return latest?.msg ? String(latest.msg) : "";
}

/**
 * Build a unified list of real projects across Server Monitoring, Error Tracking,
 * Uptime Monitoring, and Status Pages without duplicating synthetic monitors or child checks.
 * @param {object} sources Live product data sources
 * @param {Array<object>} sources.fleetServers Servers list from getFleet
 * @param {Map<number, object>|Record<number, object>} sources.serverDetailsById Optional getServerProjects replies by server ID
 * @param {Array<object>} sources.errorProjects Error projects from getErrorProjects
 * @param {Record<string, object>} sources.monitorList Monitors map keyed by ID
 * @param {Record<string, Array<object>>} sources.heartbeatList Heartbeats map keyed by monitor ID
 * @param {Record<string, number>} sources.uptimeList 24h uptime ratios keyed by `${monitorId}_24`
 * @param {Record<string, number>} sources.avgPingList Average latency keyed by monitor ID
 * @param {Record<string, object>|Array<object>} sources.statusPageList Status pages map or array
 * @returns {{projects: Array<object>, servers: Array<{id: number, name: string, status: string, lastSeen: number|null}>}} Unified projects and server options
 */
export function buildAllProjects({
    fleetServers = [],
    serverDetailsById = new Map(),
    errorProjects = [],
    monitorList = {},
    heartbeatList = {},
    uptimeList = {},
    avgPingList = {},
    statusPageList = {},
} = {}) {
    const projects = [];
    const servers = [];
    const serverLinksByErrorId = new Map();
    const errorLinksByMonitorId = new Map();

    const getDetail = (serverId) => {
        if (serverDetailsById instanceof Map) {
            return serverDetailsById.get(serverId) || null;
        }
        return serverDetailsById?.[serverId] || null;
    };

    // 1. Server monitoring projects (each belongs uniquely to its serverId)
    for (const server of Array.isArray(fleetServers) ? fleetServers : []) {
        if (!server) {
            continue;
        }
        servers.push({
            id: server.id,
            name: server.name || `Server #${server.id}`,
            status: server.status || "unknown",
            lastSeen: server.lastSeen ?? null,
        });

        const detail = getDetail(server.id);
        const detailProjects = Array.isArray(detail?.projects) ? detail.projects : null;
        const sourceProjects = detailProjects ?? (Array.isArray(server.projects) ? server.projects : []);
        const metricsAvailable = detailProjects !== null;
        const hostCpu = Number(detail?.hostCpu ?? 0);
        const hostCpuCount = Number(detail?.hostCpuCount ?? 0);
        const serverStale = server.status === "down" || server.status === "unknown";

        for (const p of sourceProjects) {
            if (!p) {
                continue;
            }
            const linkedMonitor = p.monitorId ? monitorList?.[p.monitorId] : null;
            if (p.errorProjectId) {
                if (!serverLinksByErrorId.has(p.errorProjectId)) {
                    serverLinksByErrorId.set(p.errorProjectId, []);
                }
                serverLinksByErrorId.get(p.errorProjectId).push({
                    serverId: server.id,
                    serverName: server.name,
                    projectId: p.id,
                    projectName: p.name,
                    iconUrl: p.iconUrl || null,
                });
            }

            projects.push({
                key: `server:${server.id}:${p.id}`,
                kind: "server",
                id: p.id,
                name: p.name,
                iconUrl: p.iconUrl || null,
                status: p.status || "unknown",
                reason: p.reason || "",
                serverId: server.id,
                serverName: server.name,
                serverStatus: server.status || "unknown",
                serverLastSeen: server.lastSeen ?? null,
                serverStale,
                linkedServerIds: [ server.id ],
                linkedServers: [],
                metricsAvailable,
                cpu: metricsAvailable && Number.isFinite(p.cpu) ? p.cpu : null,
                mem: metricsAvailable && Number.isFinite(p.mem) ? p.mem : null,
                hostCpu,
                hostCpuCount,
                spark: metricsAvailable && Array.isArray(p.spark) ? p.spark : [],
                restarts24h: metricsAvailable && Number.isFinite(p.restarts24h) ? p.restarts24h : 0,
                oom24h: metricsAvailable && Number.isFinite(p.oom24h) ? p.oom24h : 0,
                monitorId: p.monitorId ?? null,
                monitorName: linkedMonitor?.name || "",
                errorProjectId: p.errorProjectId ?? null,
                errorProjectName: p.errorProjectName || "",
                primaryTo: `/servers/${server.id}/projects/${p.id}`,
                secondaryTo: `/servers/${server.id}`,
                externalHref: null,
            });
        }
    }

    // 2. Error tracking projects
    for (const ep of Array.isArray(errorProjects) ? errorProjects : []) {
        if (!ep) {
            continue;
        }
        const linkedMonitor = ep.monitorId ? monitorList?.[ep.monitorId] : null;
        const linkedMonitorStatus = linkedMonitor ? monitorStatus(linkedMonitor, heartbeatList) : null;
        const linkedServers = serverLinksByErrorId.get(ep.id) || [];
        const linkedServerIds = Array.from(new Set(linkedServers.map((s) => s.serverId)));

        if (ep.monitorId) {
            if (!errorLinksByMonitorId.has(ep.monitorId)) {
                errorLinksByMonitorId.set(ep.monitorId, []);
            }
            errorLinksByMonitorId.get(ep.monitorId).push({
                id: ep.id,
                name: ep.name,
            });
        }

        let status = "unknown";
        if (linkedMonitorStatus === "down" || linkedMonitorStatus === "maintenance") {
            status = linkedMonitorStatus;
        } else if (linkedMonitorStatus === "degraded") {
            status = "degraded";
        } else if (Number(ep.unresolved) > 0) {
            status = "degraded";
        } else if (ep.lastSeen) {
            status = "up";
        }

        projects.push({
            key: `errors:${ep.id}`,
            kind: "errors",
            id: ep.id,
            name: ep.name,
            slug: ep.slug || "",
            platform: ep.platform || "",
            status,
            reason: linkedMonitorStatus === "down" ? latestMonitorMessage(linkedMonitor, heartbeatList) : "",
            serverId: null,
            serverName: "",
            linkedServerIds,
            linkedServers,
            unresolved: Number(ep.unresolved ?? 0),
            events: Number(ep.events ?? 0),
            lastSeen: ep.lastSeen || null,
            spark: Array.isArray(ep.trend) ? ep.trend : [],
            monitorId: ep.monitorId ?? null,
            monitorName: linkedMonitor?.name || "",
            primaryTo: `/errors?project=${ep.id}`,
            setupTo: `/errors/projects/${ep.id}/setup`,
            settingsTo: `/errors/projects/${ep.id}/settings`,
            externalHref: null,
        });
    }

    // 3. Uptime monitor groups and standalone top-level monitors (skip server-agent, server-project, and group children)
    const allMonitors = Object.values(monitorList || {}).filter(Boolean);
    const childrenByParent = new Map();
    for (const m of allMonitors) {
        if (m.parent && monitorList?.[m.parent]) {
            if (!childrenByParent.has(m.parent)) {
                childrenByParent.set(m.parent, []);
            }
            childrenByParent.get(m.parent).push(m);
        }
    }

    for (const m of allMonitors) {
        if (m.type === "server-agent" || m.type === "server-project") {
            continue;
        }
        if (m.parent && monitorList?.[m.parent]) {
            continue;
        }

        const children = m.type === "group" ? (childrenByParent.get(m.id) || []) : [];
        let childUpCount = 0;
        let childDownCount = 0;
        for (const child of children) {
            const cStatus = monitorStatus(child, heartbeatList);
            if (cStatus === "up") {
                childUpCount++;
            } else if (cStatus === "down") {
                childDownCount++;
            }
        }

        const rawUptime = uptimeList?.[`${m.id}_24`];
        const uptime24h = Number.isFinite(rawUptime) ? Math.round(rawUptime * 1000) / 10 : null;
        const rawPing = avgPingList?.[m.id];
        const avgPing = Number.isFinite(rawPing) ? Math.round(rawPing) : null;
        const status = monitorStatus(m, heartbeatList);
        const linkedErrors = errorLinksByMonitorId.get(m.id) || [];

        projects.push({
            key: `uptime:${m.id}`,
            kind: "uptime",
            id: m.id,
            name: m.name,
            monitorType: m.type || "",
            url: m.url || "",
            isGroup: m.type === "group",
            status,
            reason: status === "down" || status === "degraded" ? latestMonitorMessage(m, heartbeatList) : "",
            serverId: null,
            serverName: "",
            linkedServerIds: [],
            linkedServers: [],
            childCount: children.length,
            childUpCount,
            childDownCount,
            uptime24h,
            avgPing,
            linkedErrorProjects: linkedErrors,
            primaryTo: `/dashboard/${m.id}`,
            editTo: `/edit/${m.id}`,
            externalHref: null,
        });
    }

    // 4. Status pages
    const pageEntries = Array.isArray(statusPageList)
        ? statusPageList
        : Object.values(statusPageList || {});
    for (const page of pageEntries) {
        if (!page || !page.slug) {
            continue;
        }
        const published = Boolean(page.published);
        projects.push({
            key: `status-page:${page.id ?? page.slug}`,
            kind: "status-page",
            id: page.id ?? page.slug,
            name: page.title || page.slug,
            slug: page.slug,
            icon: page.icon || null,
            description: page.description || "",
            published,
            status: published ? "up" : "unknown",
            reason: "",
            serverId: null,
            serverName: "",
            linkedServerIds: [],
            linkedServers: [],
            primaryTo: null,
            externalHref: `/status/${page.slug}`,
            editHref: `/status/${page.slug}?edit`,
        });
    }

    return {
        projects,
        servers: servers.sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id),
    };
}

/**
 * Filter unified projects by search query, product source, server ID, and status.
 * @param {Array<object>} projects Unified project list
 * @param {object} filters Filter state
 * @param {string} filters.search Search query
 * @param {string} filters.kind Source kind ("all"|"server"|"errors"|"uptime"|"status-page")
 * @param {string} filters.serverId Selected server ID or "all"
 * @param {string} filters.status Selected status or "all"
 * @returns {Array<object>} Filtered project list
 */
export function filterAllProjects(projects, { search = "", kind = "all", serverId = "all", status = "all" } = {}) {
    const needle = String(search || "").trim().toLowerCase();
    const targetServerId = serverId !== "all" && serverId !== null && serverId !== "" ? Number(serverId) : null;

    return (Array.isArray(projects) ? projects : []).filter((item) => {
        if (!item) {
            return false;
        }
        if (kind !== "all" && item.kind !== kind) {
            return false;
        }
        if (targetServerId !== null) {
            const onServer =
                item.serverId === targetServerId ||
                (Array.isArray(item.linkedServerIds) && item.linkedServerIds.includes(targetServerId));
            if (!onServer) {
                return false;
            }
        }
        if (status !== "all") {
            if (status === "unknown") {
                if (item.status !== "unknown" && item.status !== "paused") {
                    return false;
                }
            } else if (item.status !== status) {
                return false;
            }
        }
        if (needle) {
            const haystack = [
                item.name,
                item.serverName,
                item.slug,
                item.platform,
                item.reason,
                item.description,
                item.errorProjectName,
                item.monitorName,
                ...(Array.isArray(item.linkedServers) ? item.linkedServers.map((s) => s.serverName) : []),
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
            if (!haystack.includes(needle)) {
                return false;
            }
        }
        return true;
    });
}

/**
 * Sort unified projects with problems first, then alphabetically by name, server name, and key.
 * @param {Array<object>} projects Unified project list
 * @returns {Array<object>} Sorted copy
 */
export function sortAllProjects(projects) {
    return (Array.isArray(projects) ? projects : []).slice().sort((a, b) => {
        const rankA = STATUS_RANK[a?.status] ?? 99;
        const rankB = STATUS_RANK[b?.status] ?? 99;
        if (rankA !== rankB) {
            return rankA - rankB;
        }
        const byName = String(a?.name || "").localeCompare(String(b?.name || ""));
        if (byName !== 0) {
            return byName;
        }
        const byServer = String(a?.serverName || "").localeCompare(String(b?.serverName || ""));
        if (byServer !== 0) {
            return byServer;
        }
        return String(a?.key || "").localeCompare(String(b?.key || ""));
    });
}
