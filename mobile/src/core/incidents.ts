import type { IncidentItem, IncidentPage } from "./api/mobileRest";
import type { Requester } from "./api/socketClient";

export interface TimelineEntry {
    id: number;
    kind: string;
    body: string;
    user: string | null;
    at: string;
}

export interface TimelineRow {
    id: number;
    label: string;
    detail: string;
    /** The text of a route is a table and needs a fixed-width font */
    mono: boolean;
    at: string;
}

const LABELS: Record<string, string> = {
    failed: "Check failed",
    confirmed: "Also failing from other places",
    local: "Other places can reach it, alert held for 10 minutes",
    route: "Route from a place that could not reach it",
    grouped: "Announced together with others",
    escalated: "Escalated",
    acknowledged: "Acknowledged",
    comment: "Note",
    postmortem: "Post-mortem",
    recovered: "Working again",
};

/** What each place saw, such as "Paris, FR: 200. Mumbai, IN: no answer". A body that is not that list is left out. */
function places(body: string): string {
    try {
        const list = JSON.parse(body) as { place: string; status: number | null }[];
        return list.map(({ place, status }) => `${place}: ${status ?? "no answer"}`).join(". ");
    } catch {
        return "";
    }
}

/** Rows to show. Deliveries are left out, because the screen lists them with their errors. */
export function timelineRows(entries: TimelineEntry[]): TimelineRow[] {
    return entries.flatMap(({ id, kind, body, user, at }) => {
        const label = LABELS[kind];
        if (!label) {
            return [];
        }
        const detail = kind === "confirmed" || kind === "local" ? places(body ?? "") : (body ?? "");
        return [{ id, label: user ? `${label}, ${user}` : label, detail, mono: kind === "route", at }];
    });
}

/** What the failed check recorded. Every field can be missing. */
export interface Evidence {
    elapsedMs?: number;
    code?: string | null;
    httpStatus?: number | null;
    headers?: Record<string, string>;
    address?: string | null;
    body?: string;
    /** File name of what the browser saw, or `true` while it is not stored yet */
    screenshot?: string | boolean;
}

export interface IncidentDetail {
    incident: IncidentItem & { id: number };
    evidence: Evidence | null;
    runbook: string;
    timeline: TimelineRow[];
    nearby: { id: number; incidentKey: string; monitorName: string }[];
    errors: { id: number; title: string; traced: boolean }[];
    serverEvents: { id: number; serverName: string; kind: string; detail: string; log: string | null }[];
    statusPages: { title: string; slug: string }[];
    /** Incidents of this monitor in the last 30 days */
    similar: number;
}

function listOf<T>(value: unknown): T[] {
    return Array.isArray(value) ? (value as T[]) : [];
}

export async function getIncidentDetail(request: Requester, incidentKey: string): Promise<IncidentDetail> {
    const reply = await request("getOutage", incidentKey);
    return {
        incident: reply.incident as IncidentDetail["incident"],
        evidence: (reply.evidence as Evidence | null | undefined) ?? null,
        runbook: typeof reply.runbook === "string" ? reply.runbook.trim() : "",
        timeline: timelineRows(listOf<TimelineEntry>(reply.timeline)),
        nearby: listOf(reply.nearby),
        errors: listOf(reply.errors),
        serverEvents: listOf(reply.serverEvents),
        statusPages: listOf(reply.statusPages),
        similar: Number(reply.similar ?? 0),
    };
}

/** Name and value of what the failed check recorded, without the page text and the screenshot. */
export function evidenceRows(evidence: Evidence | null): { name: string; value: string }[] {
    const { httpStatus, code, elapsedMs, address, headers } = evidence ?? {};
    const rows: [string, unknown][] = [
        ["HTTP status", httpStatus],
        ["Error code", code],
        ["Check took", elapsedMs === undefined ? null : `${elapsedMs} ms`],
        ["Server address", address],
        ...Object.entries(headers ?? {}),
    ];
    return rows.filter(([, value]) => value !== null && value !== undefined && value !== "").map(([name, value]) => ({ name, value: String(value) }));
}

/** Where the screenshot is, or null when there is none. The name comes from the server, so it must be a plain file name. */
export function screenshotUrl(serverUrl: string, evidence: Evidence | null): string | null {
    const name = evidence?.screenshot;
    return typeof name === "string" && /^[\w-]+\.png$/.test(name) ? `${serverUrl}/screenshots/${name}` : null;
}

/** "Down for 4 min", "Was slow for 2 h" */
export function incidentHeadline({ kind, resolvedAt }: Pick<IncidentItem, "kind" | "resolvedAt">, length: string): string {
    const what = kind === "slow" ? "slow" : "down";
    return resolvedAt === null ? `${what === "slow" ? "Slow" : "Down"} for ${length}` : `Was ${what} for ${length}`;
}

export async function searchIncidents(
    request: Requester,
    filter: { state: "all" | "open" | "resolved"; search: string; before?: string; limit: number }
): Promise<IncidentPage> {
    const { incidents, nextBefore } = await request("getOutages", filter);
    return { incidents: listOf(incidents), nextBefore: typeof nextBefore === "string" ? nextBefore : null };
}

export async function addIncidentNote(request: Requester, id: number, kind: "comment" | "postmortem", text: string): Promise<void> {
    await request("addOutageNote", id, kind, text);
}
