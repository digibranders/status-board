import type {
    FleetReply,
    FleetServer,
    Rule,
    RuleType,
    ServerAppSummary,
    ServerEvent,
    ServerProjectSummary,
    ServerStatus,
    SoftwareItem,
    TimeRange,
} from "./types";

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB", "PB"] as const;
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const ICON_EXTENSION_PATTERN = /\.(png|webp|jpe?g|svg)$/i;

export const VALID_RANGES: readonly TimeRange[] = ["1h", "6h", "24h", "7d", "30d", "1y"];
export const MAX_RULES = 20;

export const RULE_TYPES: readonly { value: RuleType; label: string }[] = [
    { value: "unit", label: "Systemd unit" },
    { value: "container", label: "Container name" },
    { value: "compose", label: "Compose project" },
    { value: "user", label: "Linux user" },
    { value: "command", label: "Command" },
];

const RULE_PREFIXES: Record<RuleType, string> = {
    unit: "Systemd unit matches",
    container: "Container name matches",
    compose: "Compose project is",
    user: "Linux user is",
    command: "Command matches",
};

/** 8 distinct accessible categorical chart colors matching dark/light UI clarity. */
export const SERIES_PALETTE = [
    "#6B9AFF",
    "#34C77B",
    "#E9A63A",
    "#A78BFA",
    "#2DD4BF",
    "#F472B6",
    "#60A5FA",
    "#FB923C",
] as const;

export function seriesColorHex(index: number, fallbackMuted: string): string {
    if (index === -1) {
        return fallbackMuted;
    }
    const slot = ((Math.trunc(index) % SERIES_PALETTE.length) + SERIES_PALETTE.length) % SERIES_PALETTE.length;
    return SERIES_PALETTE[slot]!;
}

export function formatBytes(bytes: number | null | undefined): string {
    if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) {
        return "0 B";
    }
    let value = bytes;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
        value /= 1024;
        unitIndex++;
    }
    if (unitIndex === 0) {
        return `${Math.round(value)} B`;
    }
    return `${value.toFixed(1)} ${BYTE_UNITS[unitIndex]}`;
}

export function formatRate(bps: number | null | undefined): string {
    return `${formatBytes(bps)}/s`;
}

export function formatCores(millicores: number | null | undefined): string {
    if (millicores === null || millicores === undefined || !Number.isFinite(millicores) || millicores <= 0) {
        return "0 cores";
    }
    const cores = millicores / 1000;
    const formatted = cores < 1 ? cores.toFixed(2) : cores.toFixed(1);
    return formatted === "1.0" ? "1 core" : `${formatted} cores`;
}

export function formatPercent(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value) || value < 0) {
        return "0.0%";
    }
    if (value < 10) {
        return `${value.toFixed(1)}%`;
    }
    return `${Math.round(value)}%`;
}

export function formatPct(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value) || value < 0) {
        return "-";
    }
    if (value === 0) {
        return "0%";
    }
    if (value < 0.1) {
        return "<0.1%";
    }
    const rounded = Math.round(value * 10) / 10;
    if (rounded === 100) {
        return "100%";
    }
    return `${rounded.toFixed(1)}%`;
}

export function pctBarWidth(value: number | null | undefined): number {
    if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
        return 0;
    }
    return Math.min(100, value);
}

export function formatServerDuration(seconds: number | null | undefined): string {
    if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
        return "0s";
    }
    const total = Math.floor(seconds);
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;

    if (days > 0) {
        return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
    }
    if (hours > 0) {
        return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
    }
    if (minutes > 0) {
        return `${minutes}m`;
    }
    return `${secs}s`;
}

export function unixAgo(epochSeconds: number | null | undefined, nowMs: number = Date.now()): string {
    if (epochSeconds === null || epochSeconds === undefined || !Number.isFinite(epochSeconds)) {
        return "-";
    }
    const ms = Math.abs(epochSeconds) < 1e12 ? epochSeconds * 1000 : epochSeconds;
    const diff = Math.floor((nowMs - ms) / 1000);
    if (diff < 5) {
        return "just now";
    }
    if (diff < 60) {
        return `${diff}s ago`;
    }
    if (diff < 3600) {
        return `${Math.floor(diff / 60)}m ago`;
    }
    if (diff < 86400) {
        return `${Math.floor(diff / 3600)}h ago`;
    }
    return `${Math.floor(diff / 86400)}d ago`;
}

export function serverTone(percent: number | null | undefined): "ok" | "warn" | "down" {
    if (percent === null || percent === undefined || !Number.isFinite(percent)) {
        return "ok";
    }
    if (percent >= 95) {
        return "down";
    }
    if (percent >= 80) {
        return "warn";
    }
    return "ok";
}

/** The 1-minute load as a share of the cores, for chart points. Over 100 means work is waiting for a free core. */
export function loadPercent(load1: number | null | undefined, cpuCount: number | null | undefined): number | null {
    if (load1 === null || load1 === undefined || !Number.isFinite(load1) || !cpuCount || cpuCount <= 0) {
        return null;
    }
    return Math.round(Math.max(0, load1 / cpuCount) * 1000) / 10;
}

/** The raw load beside the cores it is spread over. Null when the server has no fresh reading. */
export function loadAverageText(load1: number | null | undefined, cpuCount: number | null | undefined): string | null {
    if (load1 === null || load1 === undefined || !Number.isFinite(load1)) {
        return null;
    }
    const cores = cpuCount && cpuCount > 0 ? ` on ${cpuCount} ${cpuCount === 1 ? "core" : "cores"}` : "";
    return `Load average ${load1.toFixed(2)}${cores}`;
}

export function loadTone(percent: number | null | undefined): "ok" | "warn" | "down" {
    if (percent === null || percent === undefined || !Number.isFinite(percent)) {
        return "ok";
    }
    if (percent >= 100) {
        return "down";
    }
    if (percent >= 70) {
        return "warn";
    }
    return "ok";
}

export function statusLabel(status: ServerStatus | string | null | undefined): string {
    switch (status) {
        case "up":
            return "Up";
        case "degraded":
            return "Degraded";
        case "down":
            return "Down";
        case "maintenance":
            return "Maintenance";
        default:
            return "Unknown";
    }
}

export interface AttentionItem {
    type: "server" | "project";
    severity: "down" | "degraded";
    serverId: number;
    serverName: string;
    projectId?: number;
    projectName?: string;
    iconUrl?: string | null;
    reason?: string;
}

export function fleetAttention(fleet: FleetReply | null | undefined): AttentionItem[] {
    const servers = Array.isArray(fleet?.servers) ? fleet.servers : [];
    const serversDown: AttentionItem[] = [];
    const projectsDown: AttentionItem[] = [];
    const projectsDegraded: AttentionItem[] = [];

    for (const server of servers) {
        if (!server) {
            continue;
        }
        if (server.status === "down") {
            serversDown.push({
                type: "server",
                severity: "down",
                serverId: server.id,
                serverName: server.name,
            });
            continue;
        }
        for (const project of server.projects ?? []) {
            if (project.status !== "down" && project.status !== "degraded") {
                continue;
            }
            const item: AttentionItem = {
                type: "project",
                severity: project.status,
                serverId: server.id,
                serverName: server.name,
                projectId: project.id,
                projectName: project.name,
                iconUrl: project.iconUrl,
                reason: project.reason ?? undefined,
            };
            if (project.status === "down") {
                projectsDown.push(item);
            } else {
                projectsDegraded.push(item);
            }
        }
    }

    return [...serversDown, ...projectsDown, ...projectsDegraded];
}

export const SERVER_STATUS_RANK: Record<string, number> = {
    down: 0,
    degraded: 1,
    up: 2,
    maintenance: 3,
    unknown: 4,
};

export function filterAndSortServers(servers: FleetServer[], search: string, status: string): FleetServer[] {
    const needle = search.trim().toLowerCase();
    return servers
        .filter((server) => {
            if (status !== "all" && server.status !== status) {
                return false;
            }
            if (!needle) {
                return true;
            }
            if (server.name.toLowerCase().includes(needle)) {
                return true;
            }
            return (server.projects ?? []).some((p) => p.name.toLowerCase().includes(needle));
        })
        .slice()
        .sort((a, b) => {
            const rankDiff = (SERVER_STATUS_RANK[a.status] ?? 99) - (SERVER_STATUS_RANK[b.status] ?? 99);
            return rankDiff !== 0 ? rankDiff : a.name.localeCompare(b.name);
        });
}

export function installCommand({ baseUrl, token, docker = false }: { baseUrl: string; token: string; docker?: boolean }): string {
    const base = baseUrl.replace(/\/+$/, "");
    const encodedToken = encodeURIComponent(token);
    const env = docker ? "SB_DOCKER_SOCKET=/var/run/docker.sock " : "";
    return `curl -fsSL ${base}/agent/install.sh?token=${encodedToken} | sudo ${env}sh`;
}

export function shareOfHost(projectCpu: number | null | undefined, hostCpu: number | null | undefined): number {
    if (!hostCpu || !Number.isFinite(hostCpu) || hostCpu <= 0) {
        return 0;
    }
    if (!projectCpu || !Number.isFinite(projectCpu) || projectCpu <= 0) {
        return 0;
    }
    return Math.min(100, (projectCpu / hostCpu) * 100);
}

export function sortProjects<T extends { name: string; cpu?: number | null }>(projects: T[], hostCpu: number): T[] {
    return projects.slice().sort((a, b) => {
        const diff = shareOfHost(b.cpu, hostCpu) - shareOfHost(a.cpu, hostCpu);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
    });
}

export function groupSoftware(software: SoftwareItem[]): { runtimes: SoftwareItem[]; containers: SoftwareItem[] } {
    const runtimes: SoftwareItem[] = [];
    const containers: SoftwareItem[] = [];
    for (const item of software) {
        if (item.source === "docker-image") {
            containers.push(item);
        } else if (item.source === "binary" || item.source === "dpkg") {
            runtimes.push(item);
        }
    }
    const byName = (a: SoftwareItem, b: SoftwareItem) => a.name.localeCompare(b.name);
    runtimes.sort(byName);
    containers.sort(byName);
    return { runtimes, containers };
}

export function describeRule(rule: Partial<Rule> | null | undefined): string {
    if (!rule || typeof rule !== "object") {
        return "";
    }
    const pattern = rule.pattern ?? "";
    const prefix = rule.type ? RULE_PREFIXES[rule.type] : undefined;
    return prefix ? `${prefix} ${pattern}` : pattern;
}

export function rulesValid(rules: unknown, { allowEmpty = false }: { allowEmpty?: boolean } = {}): rules is Rule[] {
    if (!Array.isArray(rules) || rules.length > MAX_RULES) {
        return false;
    }
    if (rules.length === 0) {
        return allowEmpty;
    }
    return rules.every(
        (rule) =>
            rule !== null &&
            typeof rule === "object" &&
            (rule as Rule).type in RULE_PREFIXES &&
            typeof (rule as Rule).pattern === "string" &&
            (rule as Rule).pattern.trim() !== ""
    );
}

function toEpochMs(ts: number): number {
    return Math.abs(ts) < 1e12 ? ts * 1000 : ts;
}

function localDayKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function groupEventsByDay<T extends { ts: number } = ServerEvent>(events: T[], nowMs: number = Date.now()): { label: string; events: T[] }[] {
    if (events.length === 0) {
        return [];
    }
    const nowDate = new Date(nowMs);
    const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
    const yesterdayStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate() - 1);
    const todayKey = localDayKey(todayStart);
    const yesterdayKey = localDayKey(yesterdayStart);

    const sorted = events
        .filter((e) => Number.isFinite(e.ts))
        .slice()
        .sort((a, b) => toEpochMs(b.ts) - toEpochMs(a.ts));

    const groups: { label: string; events: T[] }[] = [];
    const byKey = new Map<string, { label: string; events: T[] }>();

    for (const event of sorted) {
        const date = new Date(toEpochMs(event.ts));
        const key = localDayKey(date);
        let group = byKey.get(key);
        if (!group) {
            const label =
                key === todayKey
                    ? "Today"
                    : key === yesterdayKey
                      ? "Yesterday"
                      : `${SHORT_DAYS[date.getDay()]} ${date.getDate()} ${SHORT_MONTHS[date.getMonth()]}`;
            group = { label, events: [] };
            byKey.set(key, group);
            groups.push(group);
        }
        group.events.push(event);
    }

    return groups;
}

export function projectSlug(name: string | null | undefined): string {
    return String(name ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

export function suggestedIconUrl(baseUrl: string | null | undefined, name: string | null | undefined): string {
    const base = String(baseUrl ?? "");
    const slug = projectSlug(name);
    if (!base || !slug) {
        return "";
    }
    const normalized = base.endsWith("/") ? base : `${base}/`;
    return `${normalized}${slug}.png`;
}

export function iconInitial(name: string | null | undefined): string {
    const match = String(name ?? "").match(/[a-z0-9]/i);
    return match ? match[0].toUpperCase() : "?";
}

export function looksLikeIconUrl(value: string): boolean {
    const trimmed = value.trim();
    if (!trimmed) {
        return false;
    }
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === "https:" && ICON_EXTENSION_PATTERN.test(parsed.pathname);
    } catch {
        return false;
    }
}

export function iconColorHex(name: string | null | undefined): string {
    const text = String(name ?? "");
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
        hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
    }
    return SERIES_PALETTE[hash % SERIES_PALETTE.length]!;
}

export function isAppScope(scope: number): boolean {
    return Number.isInteger(scope) && scope <= -3;
}

export function appIdFromScope(scope: number): number {
    return -scope - 2;
}

export function filterByApp<T extends { appId?: number | null }>(items: T[], appId: number | "other" | null): T[] {
    if (appId === null) {
        return items.slice();
    }
    if (appId === "other") {
        return items.filter((item) => item.appId === null);
    }
    return items.filter((item) => item.appId === appId);
}

export function appName(apps: Pick<ServerAppSummary, "id" | "name">[], appId: number | null): string {
    if (appId === null) {
        return "";
    }
    return apps.find((a) => a.id === appId)?.name ?? "";
}

export function summarisePoints(points: { ts: number; value: number | null }[]): { min: number; max: number; latest: number } | null {
    let min = Infinity;
    let max = -Infinity;
    let latestTs = -Infinity;
    let latest: number | null = null;
    let count = 0;

    for (const point of points) {
        if (point.value === null || !Number.isFinite(point.value)) {
            continue;
        }
        count++;
        if (point.value < min) {
            min = point.value;
        }
        if (point.value > max) {
            max = point.value;
        }
        if (Number.isFinite(point.ts) && point.ts >= latestTs) {
            latestTs = point.ts;
            latest = point.value;
        } else if (latest === null) {
            latest = point.value;
        }
    }

    if (count === 0 || latest === null) {
        return null;
    }
    return { min, max, latest };
}

export function safeHttpsUrl(raw: string | null | undefined): string | null {
    if (!raw) {
        return null;
    }
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 200) {
        return null;
    }
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
            return null;
        }
        return parsed.href;
    } catch {
        return null;
    }
}

export function appUrlProblem(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed) {
        return null;
    }
    if (trimmed.length > 200) {
        return "App URL must be at most 200 characters";
    }
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "https:") {
            return "App URL must use https://";
        }
        if (parsed.username || parsed.password) {
            return "App URL must not include credentials";
        }
        return null;
    } catch {
        return "Enter a valid https:// URL";
    }
}

export function appsToShow(apps: ServerProjectSummary["apps"], max = 4) {
    return {
        shown: apps.slice(0, max),
        more: Math.max(0, apps.length - max),
    };
}
