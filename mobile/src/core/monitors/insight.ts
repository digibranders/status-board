import type { Requester, ServerReply } from "../api/socketClient";

/** What the server sends about a monitor beside its beats. Every part is missing until the server has it. */
export interface MonitorInfo {
    uptime30d?: number;
    uptime1y?: number;
    certificate?: { valid: boolean; daysRemaining: number; validTo: string };
    domain?: { daysRemaining: number; expiresOn: string };
}

/** Read the `certInfo` text. @returns Null when it holds no expiry */
export function parseCertificate(json: string): MonitorInfo["certificate"] | null {
    try {
        const { valid, certInfo } = JSON.parse(json) as { valid?: boolean; certInfo?: { daysRemaining?: number; validTo?: string } };
        return typeof certInfo?.daysRemaining === "number" ? { valid: valid === true, daysRemaining: certInfo.daysRemaining, validTo: certInfo.validTo ?? "" } : null;
    } catch {
        return null;
    }
}

export type ChartRange = "24h" | "7d" | "30d" | "1y";

export const CHART_RANGES: { value: ChartRange; label: string; days: number }[] = [
    { value: "24h", label: "24 h", days: 1 },
    { value: "7d", label: "7 days", days: 7 },
    { value: "30d", label: "30 days", days: 30 },
    { value: "1y", label: "1 year", days: 365 },
];

interface Bucket {
    timestamp: number;
    up: number;
    avgPing: number | null;
}

export interface ChartPoint {
    /** Unix seconds */
    ts: number;
    /** Average response in ms, or null when nothing answered */
    value: number | null;
}

const MAX_POINTS = 120;

/** The server's buckets, newest first, as at most 120 points from old to new. */
export function chartPoints(buckets: Bucket[]): ChartPoint[] {
    const sorted = [...buckets].sort((a, b) => a.timestamp - b.timestamp);
    const size = Math.ceil(sorted.length / MAX_POINTS) || 1;
    const points: ChartPoint[] = [];
    for (let i = 0; i < sorted.length; i += size) {
        const group = sorted.slice(i, i + size);
        const answered = group.filter((bucket) => bucket.up > 0 && bucket.avgPing !== null);
        const checks = answered.reduce((sum, bucket) => sum + bucket.up, 0);
        const total = answered.reduce((sum, bucket) => sum + bucket.up * (bucket.avgPing ?? 0), 0);
        points.push({ ts: group[0]!.timestamp, value: checks > 0 ? total / checks : null });
    }
    return points;
}

export async function getResponseChart(request: Requester, monitorId: number, range: ChartRange, now = Date.now()): Promise<ChartPoint[]> {
    const to = Math.floor(now / 1000);
    const days = CHART_RANGES.find(({ value }) => value === range)?.days ?? 1;
    const { data } = await request<ServerReply & { data: Bucket[] }>("getMonitorChartData", monitorId, to - days * 86400, to);
    return chartPoints(data);
}

export interface JobRun {
    id: number;
    startedAt: string;
    durationMs: number | null;
    status: "running" | "ok" | "failed";
    message: string;
}

export interface RegionResult {
    region: string;
    averageMs: number | null;
    failed: number;
    checks: number;
}

export interface MonitorExtras {
    schedule: { text: string; timezone: string } | null;
    runs: JobRun[];
    regions: RegionResult[] | null;
}

export async function getMonitorExtras(request: Requester, monitorId: number): Promise<MonitorExtras> {
    const { schedule, runs, regions } = await request<ServerReply & MonitorExtras>("getMonitorExtras", monitorId);
    return { schedule, runs, regions };
}

export const RUN_LABELS: Record<JobRun["status"], string> = { running: "Running", ok: "Finished", failed: "Failed" };

const REGIONS: Record<string, string> = {
    AF: "Africa",
    AS: "Asia",
    EU: "Europe",
    NA: "North America",
    OC: "Oceania",
    SA: "South America",
};

export const regionName = (code: string): string => REGIONS[code] ?? code;
