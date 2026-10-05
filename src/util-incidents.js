const STATUS_DOWN = 0;
const STATUS_UP = 1;

/**
 * @typedef {object} ImportantEvent
 * @property {number|string} monitorID Monitor the event belongs to
 * @property {number} status Heartbeat status (0 down, 1 up, 2 pending, 3 maintenance)
 * @property {string} time Event time, sortable as an ISO-like string
 * @property {string} [msg] Message of the event
 */

/**
 * @typedef {object} Incident
 * @property {string} id Stable id: monitor id and start time
 * @property {number|string} monitorID Monitor the incident belongs to
 * @property {string} startedAt Time of the Down event that opened the incident
 * @property {string|null} resolvedAt Time of the next Up event, or null while the incident is ongoing
 * @property {string} cause Message of the Down event
 */

/**
 * Turn the flat list of important heartbeat events into incidents.
 * An incident starts at a Down event and ends at the next Up event of the same monitor.
 * Repeated Down events inside one incident are folded into it. Pending and maintenance
 * events are ignored because they neither open nor close an incident.
 * @param {ImportantEvent[]} events Events in any order
 * @returns {Incident[]} Incidents, newest first
 */
export function deriveIncidents(events) {
    const byMonitor = new Map();
    for (const event of events) {
        if (!byMonitor.has(event.monitorID)) {
            byMonitor.set(event.monitorID, []);
        }
        byMonitor.get(event.monitorID).push(event);
    }

    const incidents = [];
    for (const [ monitorID, list ] of byMonitor) {
        list.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));

        let open = null;
        for (const event of list) {
            if (event.status === STATUS_DOWN && open === null) {
                open = {
                    id: `${monitorID}@${event.time}`,
                    monitorID,
                    startedAt: event.time,
                    resolvedAt: null,
                    cause: event.msg || "",
                };
                incidents.push(open);
            } else if (event.status === STATUS_UP && open !== null) {
                open.resolvedAt = event.time;
                open = null;
            }
        }
    }

    return incidents.sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0));
}
