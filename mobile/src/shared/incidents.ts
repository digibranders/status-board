import { DOWN, UP } from "./status";

export interface ImportantEvent {
    monitorID: number;
    status: number;
    /** Sortable time string as stored by the server, for example `2026-12-03 09:14:02.000` */
    time: string;
    msg?: string;
}

export interface Incident {
    /** `<monitor id>@<time of the Down event that opened the outage>`, the same key the server uses for acknowledgements */
    id: string;
    monitorID: number;
    startedAt: string;
    /** Time of the next Up event, or null while the outage is still open */
    resolvedAt: string | null;
    cause: string;
}

/**
 * Turn important heartbeat events into incidents, with the same rule as the web app's `deriveIncidents`:
 * an incident starts at a Down event and ends at the next Up event of the same monitor. Repeated Down events are
 * folded into it and pending or maintenance events neither open nor close one.
 * @returns Incidents, newest first
 */
export function deriveIncidents(events: ImportantEvent[]): Incident[] {
    const byMonitor = new Map<number, ImportantEvent[]>();
    for (const event of events) {
        const list = byMonitor.get(event.monitorID) ?? [];
        list.push(event);
        byMonitor.set(event.monitorID, list);
    }

    const incidents: Incident[] = [];
    for (const [monitorID, list] of byMonitor) {
        list.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));

        let open: Incident | null = null;
        for (const event of list) {
            if (event.status === DOWN && open === null) {
                open = {
                    id: `${monitorID}@${event.time}`,
                    monitorID,
                    startedAt: event.time,
                    resolvedAt: null,
                    cause: event.msg ?? "",
                };
                incidents.push(open);
            } else if (event.status === UP && open !== null) {
                open.resolvedAt = event.time;
                open = null;
            }
        }
    }

    return incidents.sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0));
}
