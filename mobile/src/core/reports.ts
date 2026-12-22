import { parseServerTime } from "../ui/format";
import { ApiError, type Requester } from "./api/socketClient";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ReportOutage {
    monitorId: number;
    monitorName: string;
    startedAt: string;
    resolvedAt: string | null;
    ackedAt: string | null;
}

/** How a brand is doing against its uptime target */
export interface UptimePromise {
    uptime: number | null;
    downMs: number;
    /** Downtime the whole month allows */
    budgetMs: number;
    leftMs: number;
    met: boolean;
}

export interface ClientReportSummary {
    id: number;
    brand: string;
    target: number;
    token: string;
    /** This month so far, null when nothing was checked */
    promise: UptimePromise | null;
}

/** What the client sees behind the secret link, see `buildReport` in server/reports/brand-reports.js. */
export interface ClientReport {
    brand: string;
    /** YYYY-MM */
    month: string;
    timezone: string;
    finished: boolean;
    target: number;
    promise: UptimePromise | null;
    outages: { start: number; end: number; ongoing: boolean; services: string[]; cause: string }[];
    services: { name: string; uptime: number | null; responseMs: number | null }[];
    errors: { fixed: number; fresh: number } | null;
    expiries: { kind: "certificate" | "domain"; name: string; at: string }[];
}

export interface OutagePeriod {
    from: number;
    to: number;
    outages: ReportOutage[];
    /** The server counts the newest 5,000 only */
    truncated: boolean;
}

export interface OutageSummary {
    count: number;
    /** Averages in milliseconds, null when unknown */
    toAcknowledge: number | null;
    toRecover: number | null;
    between: number | null;
    /** Most outages first */
    monitors: { id: number; name: string; count: number; downMs: number }[];
}

const timeOf = (text: string): number => parseServerTime(text) ?? 0;
const average = (values: number[]): number | null => (values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

/** The same numbers as the Reports page, see `summarizeOutages` in src/util-outage-stats.js of the web app. */
export function summarizeOutages(outages: ReportOutage[], from: number, to: number): OutageSummary {
    const endOf = (outage: ReportOutage) => (outage.resolvedAt ? timeOf(outage.resolvedAt) : to);
    const monitors = new Map<number, OutageSummary["monitors"][number]>();
    for (const outage of outages) {
        const row = monitors.get(outage.monitorId) ?? { id: outage.monitorId, name: outage.monitorName, count: 0, downMs: 0 };
        row.count += 1;
        row.downMs += Math.max(0, endOf(outage) - timeOf(outage.startedAt));
        monitors.set(outage.monitorId, row);
    }

    // Outages that overlap are one stretch of downtime
    const spans = outages
        .map((outage) => ({ start: Math.max(from, timeOf(outage.startedAt)), end: Math.min(to, endOf(outage)) }))
        .filter((span) => span.end > span.start)
        .sort((a, b) => a.start - b.start);
    let stretches = 0;
    let downMs = 0;
    let reached = -Infinity;
    for (const { start, end } of spans) {
        if (start > reached) {
            stretches += 1;
        }
        downMs += Math.max(0, end - Math.max(start, reached));
        reached = Math.max(reached, end);
    }

    return {
        count: outages.length,
        toAcknowledge: average(outages.flatMap((o) => (o.ackedAt ? [Math.max(0, timeOf(o.ackedAt) - timeOf(o.startedAt))] : []))),
        toRecover: average(outages.flatMap((o) => (o.resolvedAt ? [timeOf(o.resolvedAt) - timeOf(o.startedAt)] : []))),
        between: stretches > 0 ? (to - from - downMs) / stretches : null,
        monitors: [...monitors.values()].sort((a, b) => b.count - a.count || b.downMs - a.downMs),
    };
}

/** Uptime in percent, cut to three decimals like the web app, so a month with an outage never reads 100%. */
export function uptimeText(percent: number | null | undefined): string {
    return percent === null || percent === undefined ? "-" : `${Math.floor(percent * 1000) / 1000}%`;
}

/** @param month YYYY-MM */
export function addMonths(month: string, step: number): string {
    const [year = 0, number = 1] = month.split("-").map(Number);
    return new Date(Date.UTC(year, number - 1 + step, 1)).toISOString().slice(0, 7);
}

/** Uptime so far can be under the target while the downtime still fits in what the whole month allows. */
export function verdictOf({ promise, target, finished }: Pick<ClientReport, "promise" | "target" | "finished">): string {
    if (!promise) {
        return "Nothing was checked in this month.";
    }
    if (finished) {
        return `The uptime target of ${target}% was ${promise.met ? "met" : "missed"}.`;
    }
    return `Downtime so far is ${promise.met ? "within what" : "more than"} the ${target}% target allows for the whole month.`;
}

/** Outages that began in the last days. */
export async function getOutagePeriod(request: Requester, days: number): Promise<OutagePeriod> {
    const to = Date.now();
    const from = to - days * DAY_MS;
    const { outages, truncated } = await request("getOutageReport", from, to);
    return { from, to, outages: outages as ReportOutage[], truncated: truncated === true };
}

export async function listClientReports(request: Requester): Promise<ClientReportSummary[]> {
    const { reports } = await request("getBrandReports");
    return reports as ClientReportSummary[];
}

/** The link to send to a client. It opens the month that is on the screen. */
export function clientReportLink(serverUrl: string, token: string, month: string): string {
    return `${serverUrl}/report/${encodeURIComponent(token)}?month=${month}`;
}

/** @param month YYYY-MM, or null for the current month in the server's time zone */
export async function getClientReport(serverUrl: string, token: string, month: string | null, fetchImpl: typeof fetch = fetch): Promise<ClientReport> {
    let response: Response;
    try {
        response = await fetchImpl(`${serverUrl}/api/brand-report/${encodeURIComponent(token)}${month ? `?month=${month}` : ""}`);
    } catch {
        throw new ApiError("Can't reach the server. Check your connection.", "network");
    }
    const data = (await response.json().catch(() => null)) as { report?: ClientReport; msg?: string } | null;
    if (!response.ok || !data?.report) {
        throw new ApiError(data?.msg ?? "The report could not be loaded", "server");
    }
    return data.report;
}
