import type { StatusPageSummary } from "../api/connection";
import type { ErrorProject } from "../errors/types";
import { latestState, type MonitorState } from "../store/monitorState";
import type { FleetServer, ServerProjectsReply, ServerStatus } from "./types";

export type UnifiedProjectKind = "server" | "errors" | "uptime" | "status-page";
export type UnifiedProjectStatus = ServerStatus | "paused";

export interface UnifiedProject {
    key: string;
    kind: UnifiedProjectKind;
    id: number | string;
    name: string;
    status: UnifiedProjectStatus;
    reason: string;
    iconUrl?: string | null;
    serverId: number | null;
    serverName: string;
    serverStatus?: ServerStatus;
    serverStale?: boolean;
    linkedServerIds: number[];
    metricsAvailable?: boolean;
    cpu?: number | null;
    mem?: number | null;
    hostCpu?: number;
    hostCpuCount?: number | null;
    spark?: number[];
    restarts24h?: number;
    oom24h?: number;
    monitorId?: number | null;
    errorProjectId?: number | null;
    errorProjectName?: string;
    slug?: string;
    platform?: string;
    unresolved?: number;
    events?: number;
    lastSeen?: string | null;
    monitorType?: string;
    url?: string;
    isGroup?: boolean;
    childCount?: number;
    childUpCount?: number;
    childDownCount?: number;
    uptime24h?: number | null;
    published?: boolean;
    description?: string;
}

export const PROJECT_STATUS_RANK: Record<string, number> = {
    down: 0,
    degraded: 1,
    up: 2,
    maintenance: 3,
    unknown: 4,
    paused: 5,
};

const STATUS_RANK = PROJECT_STATUS_RANK;

function monitorToProjectStatus(monitorState: MonitorState, monitorId: number): UnifiedProjectStatus {
    const health = latestState(monitorState, monitorId);
    return health === "pending" ? "degraded" : health;
}

export function buildAllProjects({
    fleetServers = [],
    serverDetailsById = {},
    errorProjects = [],
    monitorState,
    uptime24 = {},
    statusPages = [],
}: {
    fleetServers?: FleetServer[];
    serverDetailsById?: Record<number, ServerProjectsReply>;
    errorProjects?: ErrorProject[];
    monitorState: MonitorState;
    uptime24?: Record<number, number>;
    statusPages?: StatusPageSummary[];
}): { projects: UnifiedProject[]; servers: { id: number; name: string; status: ServerStatus }[] } {
    const projects: UnifiedProject[] = [];
    const servers: { id: number; name: string; status: ServerStatus }[] = [];
    const serverLinksByErrorId = new Map<number, number[]>();

    for (const server of fleetServers) {
        servers.push({ id: server.id, name: server.name, status: server.status });
        const detail = serverDetailsById[server.id];
        const detailProjects = detail?.projects ?? null;
        const sourceProjects = detailProjects ?? server.projects ?? [];
        const metricsAvailable = detailProjects !== null;
        const serverStale = server.status === "down" || server.status === "unknown";

        for (const p of sourceProjects) {
            if ("errorProjectId" in p && p.errorProjectId) {
                const list = serverLinksByErrorId.get(p.errorProjectId) ?? [];
                list.push(server.id);
                serverLinksByErrorId.set(p.errorProjectId, list);
            }
            const detailProj = detailProjects ? (p as ServerProjectsReply["projects"][number]) : null;
            projects.push({
                key: `server:${server.id}:${p.id}`,
                kind: "server",
                id: p.id,
                name: p.name,
                iconUrl: p.iconUrl,
                status: p.status,
                reason: p.reason ?? "",
                serverId: server.id,
                serverName: server.name,
                serverStatus: server.status,
                serverStale,
                linkedServerIds: [server.id],
                metricsAvailable,
                cpu: detailProj?.cpu ?? null,
                mem: detailProj?.mem ?? null,
                hostCpu: detail?.hostCpu ?? 0,
                hostCpuCount: detail?.hostCpuCount ?? null,
                spark: detailProj?.spark ?? [],
                restarts24h: detailProj?.restarts24h ?? 0,
                oom24h: detailProj?.oom24h ?? 0,
                monitorId: detailProj?.monitorId ?? null,
                errorProjectId: detailProj?.errorProjectId ?? null,
                errorProjectName: detailProj?.errorProjectName ?? "",
            });
        }
    }

    for (const ep of errorProjects) {
        const linkedMonitor = ep.monitorId ? monitorState.monitors[ep.monitorId] : undefined;
        const linkedStatus = linkedMonitor ? monitorToProjectStatus(monitorState, linkedMonitor.id) : null;
        let status: UnifiedProjectStatus = "unknown";
        if (linkedStatus === "down" || linkedStatus === "maintenance") {
            status = linkedStatus;
        } else if (linkedStatus === "degraded" || ep.unresolved > 0) {
            status = "degraded";
        } else if (ep.lastSeen) {
            status = "up";
        }
        const beats = linkedMonitor ? monitorState.beats[linkedMonitor.id] ?? [] : [];
        const latestMsg = beats[beats.length - 1]?.msg ?? "";
        projects.push({
            key: `errors:${ep.id}`,
            kind: "errors",
            id: ep.id,
            name: ep.name,
            slug: ep.slug,
            platform: ep.platform,
            status,
            reason: linkedStatus === "down" ? latestMsg : "",
            serverId: null,
            serverName: "",
            linkedServerIds: Array.from(new Set(serverLinksByErrorId.get(ep.id) ?? [])),
            unresolved: ep.unresolved,
            events: ep.events,
            lastSeen: ep.lastSeen,
            spark: ep.trend,
            monitorId: ep.monitorId,
        });
    }

    const allMonitors = Object.values(monitorState.monitors);
    const childrenByParent = new Map<number, typeof allMonitors>();
    for (const m of allMonitors) {
        if (m.parent && monitorState.monitors[m.parent]) {
            const list = childrenByParent.get(m.parent) ?? [];
            list.push(m);
            childrenByParent.set(m.parent, list);
        }
    }

    for (const m of allMonitors) {
        if (m.type === "server-agent" || m.type === "server-project") {
            continue;
        }
        if (m.parent && monitorState.monitors[m.parent]) {
            continue;
        }
        const children = m.type === "group" ? childrenByParent.get(m.id) ?? [] : [];
        let childUpCount = 0;
        let childDownCount = 0;
        for (const child of children) {
            const cStatus = monitorToProjectStatus(monitorState, child.id);
            if (cStatus === "up") {
                childUpCount++;
            } else if (cStatus === "down") {
                childDownCount++;
            }
        }
        const status = monitorToProjectStatus(monitorState, m.id);
        const beats = monitorState.beats[m.id] ?? [];
        const latestMsg = beats[beats.length - 1]?.msg ?? "";
        const rawUptime = uptime24[m.id];
        projects.push({
            key: `uptime:${m.id}`,
            kind: "uptime",
            id: m.id,
            name: m.name,
            monitorType: m.type,
            url: m.url,
            isGroup: m.type === "group",
            status,
            reason: status === "down" || status === "degraded" ? latestMsg : "",
            serverId: null,
            serverName: "",
            linkedServerIds: [],
            childCount: children.length,
            childUpCount,
            childDownCount,
            uptime24h: typeof rawUptime === "number" && Number.isFinite(rawUptime) ? Math.round(rawUptime * 1000) / 10 : null,
        });
    }

    for (const page of statusPages) {
        if (!page.slug) {
            continue;
        }
        const published = Boolean(page.published);
        projects.push({
            key: `status-page:${page.id ?? page.slug}`,
            kind: "status-page",
            id: page.id ?? page.slug,
            name: page.title || page.slug,
            slug: page.slug,
            description: page.description ?? "",
            published,
            status: published ? "up" : "unknown",
            reason: "",
            serverId: null,
            serverName: "",
            linkedServerIds: [],
        });
    }

    return {
        projects,
        servers: servers.sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id),
    };
}

export function filterAllProjects(
    projects: UnifiedProject[],
    { search = "", kind = "all", serverId = 0, status = "all" }: { search?: string; kind?: UnifiedProjectKind | "all"; serverId?: number; status?: string }
): UnifiedProject[] {
    const needle = search.trim().toLowerCase();
    return projects.filter((item) => {
        if (kind !== "all" && item.kind !== kind) {
            return false;
        }
        if (serverId > 0) {
            const onServer = item.serverId === serverId || item.linkedServerIds.includes(serverId);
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
            const haystack = [item.name, item.serverName, item.slug, item.platform, item.reason, item.description, item.errorProjectName]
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

export function sortAllProjects(projects: UnifiedProject[]): UnifiedProject[] {
    return projects.slice().sort((a, b) => {
        const rankDiff = (STATUS_RANK[a.status] ?? 99) - (STATUS_RANK[b.status] ?? 99);
        if (rankDiff !== 0) {
            return rankDiff;
        }
        const byName = a.name.localeCompare(b.name);
        if (byName !== 0) {
            return byName;
        }
        return a.serverName.localeCompare(b.serverName) || a.key.localeCompare(b.key);
    });
}
