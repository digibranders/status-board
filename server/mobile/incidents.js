const { R } = require("redbean-node");
const { deriveIncidents } = require("../../src/util-incidents");
const { DOWN, UP } = require("../../src/util");
const { toSqlDateTime } = require("./time");

const WINDOW_DAYS = 90;
const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;
const STATES = ["all", "open", "resolved"];

/**
 * List outages for the mobile app, built from important heartbeats with the same rule the web app uses, so an
 * incident has the same id everywhere.
 * @param {object} options Options
 * @param {string} options.userId Owner of the monitors
 * @param {"all"|"open"|"resolved"} options.state Which outages to return
 * @param {?string} options.before Only outages that started before this time, for paging
 * @param {number} options.limit Page size, at most 100
 * @returns {Promise<{incidents: object[], nextBefore: ?string}>} One page, newest first, and the cursor for the next
 */
async function getIncidentFeed({ userId, state = "all", before = null, limit = DEFAULT_LIMIT }) {
    if (!STATES.includes(state)) {
        throw new Error(`state must be one of ${STATES.join(", ")}`);
    }
    const pageSize = Math.min(Math.max(Number(limit) || DEFAULT_LIMIT, 1), MAX_LIMIT);

    const monitors = await R.knex("monitor").where({ user_id: userId }).select("id", "name", "severity");
    if (monitors.length === 0) {
        return { incidents: [], nextBefore: null };
    }
    const byId = new Map(monitors.map((monitor) => [monitor.id, monitor]));

    const since = toSqlDateTime(new Date(Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000));
    const events = await R.knex("heartbeat")
        .whereIn("monitor_id", [...byId.keys()])
        .where("important", true)
        .whereIn("status", [DOWN, UP])
        .where("time", ">=", since)
        .select("monitor_id", "status", "time", "msg");

    let incidents = deriveIncidents(
        events.map((event) => ({
            monitorID: event.monitor_id,
            status: event.status,
            time: event.time,
            msg: event.msg,
        }))
    );

    if (state === "open") {
        incidents = incidents.filter((incident) => incident.resolvedAt === null);
    } else if (state === "resolved") {
        incidents = incidents.filter((incident) => incident.resolvedAt !== null);
    }
    if (before) {
        incidents = incidents.filter((incident) => incident.startedAt < before);
    }

    const page = incidents.slice(0, pageSize);
    const hasMore = incidents.length > pageSize;

    const acks = page.length
        ? await R.knex("incident_ack").whereIn(
              "incident_key",
              page.map((incident) => incident.id)
          )
        : [];
    const ackByKey = new Map(acks.map((row) => [row.incident_key, row]));

    return {
        incidents: page.map((incident) => {
            const monitor = byId.get(incident.monitorID);
            const ack = ackByKey.get(incident.id);
            return {
                incidentKey: incident.id,
                monitorId: incident.monitorID,
                monitorName: monitor.name,
                severity: monitor.severity,
                startedAt: incident.startedAt,
                resolvedAt: incident.resolvedAt,
                cause: incident.cause,
                ackedAt: ack?.acked_at ?? null,
                ackedBy: ack?.user_id ?? null,
                snoozedUntil: ack?.snoozed_until ?? null,
            };
        }),
        nextBefore: hasMore ? page[page.length - 1].startedAt : null,
    };
}

/**
 * Find when the current outage began, for the incident key of an alert.
 * A beat that is itself the state change is the start. For a repeat alert, look up the Down beat that opened it.
 * @param {object} options Options
 * @param {number} options.monitorId Monitor id
 * @param {string} options.beatTime Time of the beat being alerted about
 * @param {boolean} options.important Is that beat a state change?
 * @returns {Promise<string>} Time of the Down beat that opened the outage
 */
async function findOutageStart({ monitorId, beatTime, important }) {
    if (important) {
        return beatTime;
    }
    const row = await R.knex("heartbeat")
        .where({ monitor_id: monitorId, status: DOWN })
        .where("important", true)
        .where("time", "<=", beatTime)
        .orderBy("time", "desc")
        .first("time");
    return row ? row.time : beatTime;
}

module.exports = {
    findOutageStart,
    getIncidentFeed,
};
