export type ServerStatus = "up" | "degraded" | "down" | "unknown" | "maintenance";
export type TimeRange = "1h" | "6h" | "24h" | "7d" | "30d" | "1y";
export type RuleType = "unit" | "container" | "compose" | "user" | "command";

export interface Rule {
    type: RuleType;
    pattern: string;
}

export interface FleetProjectSummary {
    id: number;
    name: string;
    iconUrl: string | null;
    status: ServerStatus;
    reason?: string | null;
    appCount?: number;
    appsNeedingAttention?: number;
}

export interface FleetServer {
    id: number;
    name: string;
    status: ServerStatus;
    lastSeen: number | null;
    agentVersion: string | null;
    cpuPercent: number | null;
    memPercent: number | null;
    diskPercent: number | null;
    /** Load as a share of the cores, may pass 100. Missing on older servers. */
    loadPercent?: number | null;
    cpuSpark: number[];
    memSpark: number[];
    projects: FleetProjectSummary[];
}

export interface FleetTotals {
    online: number;
    total: number;
    projectsDown: number;
    hottest: {
        serverId: number;
        serverName: string;
        projectId: number;
        projectName: string;
        cpuPercent: number;
    } | null;
}

export interface FleetReply {
    servers: FleetServer[];
    totals: FleetTotals;
}

export interface ServerFacts {
    hostname?: string | null;
    os?: string | null;
    kernel?: string | null;
    arch?: string | null;
    cpu_count?: number | null;
    mem_total?: number | null;
    uptime_s?: number | null;
    reboot_required?: boolean | null;
}

export interface SoftwareItem {
    name: string;
    version?: string | null;
    source: "binary" | "dpkg" | "docker-image" | string;
}

export interface ServerDetail {
    id: number;
    name: string;
    status: ServerStatus;
    lastSeen: number | null;
    agentVersion: string | null;
    latestAgentVersion: string | null;
    monitorId: number | null;
    facts: ServerFacts | null;
    software: SoftwareItem[];
    /** Null for a server that runs no CI jobs, empty until the runner is set up. Missing on older servers. */
    runnerName?: string | null;
}

export interface SeriesPoint {
    ts: number;
    cpu: number | null;
    mem: number | null;
    memTotal: number | null;
    ioRead: number | null;
    ioWrite: number | null;
    netRx: number | null;
    netTx: number | null;
    load1: number | null;
    diskUsed: number | null;
    diskTotal: number | null;
}

export interface ServerSeriesReply {
    resolution: 0 | 1 | 2;
    points: SeriesPoint[];
}

export interface StackedPoint {
    ts: number;
    value: number | null;
}

export interface StackedSeries {
    scope: number;
    name: string;
    iconUrl: string | null;
    points: StackedPoint[];
}

export interface ServerStackedReply {
    resolution: 0 | 1 | 2;
    series: StackedSeries[];
    host: StackedPoint[];
    capacity: {
        cpuMillicores: number | null;
        memBytes: number | null;
    } | null;
}

export interface ServerAppSummary {
    id: number;
    name: string;
    url: string | null;
    priority: number;
    status: ServerStatus;
    reason?: string | null;
    rules: Rule[];
    cpu: number | null;
    mem: number | null;
    cpuServerPct: number | null;
    memServerPct: number | null;
    cpuUsedPct: number | null;
    memUsedPct: number | null;
    spark: number[];
    restarts24h: number;
    oom24h: number;
    workloadCount: number;
    instanceCount: number;
}

export interface ServerOtherSummary {
    cpu: number | null;
    mem: number | null;
    cpuServerPct: number | null;
    memServerPct: number | null;
    cpuUsedPct?: number | null;
    memUsedPct?: number | null;
    workloadCount: number;
}

export interface ServerProjectSummary {
    id: number;
    name: string;
    iconUrl: string | null;
    priority: number;
    status: ServerStatus;
    reason?: string | null;
    rules: Rule[];
    monitorId: number | null;
    errorProjectId: number | null;
    errorProjectName: string | null;
    cpu: number | null;
    mem: number | null;
    cpuServerPct: number | null;
    memServerPct: number | null;
    cpuUsedPct: number | null;
    memUsedPct: number | null;
    appCount: number;
    apps: ServerAppSummary[];
    other: ServerOtherSummary | null;
    spark: number[];
    restarts24h: number;
    oom24h: number;
}

export interface UnassignedSummary {
    cpu: number | null;
    mem: number | null;
    cpuServerPct: number | null;
    memServerPct: number | null;
    cpuUsedPct: number | null;
    memUsedPct: number | null;
    spark: number[];
    workloadCount: number;
}

export interface ServerProjectsReply {
    projects: ServerProjectSummary[];
    iconBaseUrl: string | null;
    unassigned: UnassignedSummary;
    hostCpu: number;
    hostMem: number;
    hostCpuCount: number | null;
    hostMemTotal: number | null;
}

export interface ServerEvent {
    id: number;
    ts: number;
    kind: "restart" | "oom" | "status" | "agent_up" | "agent_down" | string;
    detail: string | null;
    appId: number | null;
}

export interface ServerWorkload {
    key: string;
    kind: "systemd" | "docker" | "podman" | "process" | string;
    name: string;
    user: string | null;
    state: "running" | "failed" | "stopped" | string;
    cpu: number | null;
    mem: number | null;
    cpuServerPct: number | null;
    memServerPct: number | null;
    required: boolean;
    appId: number | null;
}

export interface ServerProjectDetail {
    id: number;
    name: string;
    iconUrl: string | null;
    status: ServerStatus;
    reason?: string | null;
    since?: number | null;
    monitorId: number | null;
    errorProjectId: number | null;
    errorProjectName: string | null;
    rules: Rule[];
    cpu?: number | null;
    mem?: number | null;
    cpuServerPct: number | null;
    memServerPct: number | null;
    cpuUsedPct: number | null;
    memUsedPct: number | null;
}

export interface ServerProjectEventsReply {
    project: ServerProjectDetail;
    apps: ServerAppSummary[];
    other: ServerOtherSummary | null;
    events: ServerEvent[];
    workloads: ServerWorkload[];
}

export interface ServerSuggestion {
    name: string;
    rules: Rule[];
    workloadKeys: string[];
    apps?: {
        name: string;
        rules: Rule[];
        workloadKeys: string[];
        instanceCount: number;
    }[];
}

export interface PreviewRulesReply {
    count: number;
    names: string[];
}

export interface SaveProjectInput {
    id?: number;
    name: string;
    rules: Rule[];
    errorProjectId?: number | null;
    iconUrl?: string | null;
}

export interface SaveAppInput {
    id?: number;
    name: string;
    url?: string | null;
    rules: Rule[];
}
