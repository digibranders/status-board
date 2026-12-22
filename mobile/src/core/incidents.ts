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
    postmortem: "Postmortem",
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

export async function getTimeline(request: Requester, incidentKey: string): Promise<TimelineRow[]> {
    const reply = await request("getOutage", incidentKey);
    return timelineRows(Array.isArray(reply.timeline) ? (reply.timeline as TimelineEntry[]) : []);
}
