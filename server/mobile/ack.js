const { R } = require("redbean-node");
const { toSqlDateTime } = require("./time");

const INCIDENT_KEY_PATTERN = /^(\d+)@(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?)$/;
const MIN_SNOOZE_MINUTES = 1;
const MAX_SNOOZE_MINUTES = 24 * 60;

/**
 * An incident key is `<monitor id>@<time of the Down heartbeat that opened the outage>`. It is the same id the web
 * app derives for an incident, so every client agrees on what is being acknowledged.
 * @param {string} incidentKey Key to split
 * @returns {{monitorId: number, startedAt: string}} Parts of the key
 * @throws {Error} When the key does not have that shape
 */
function parseIncidentKey(incidentKey) {
    const match = INCIDENT_KEY_PATTERN.exec(typeof incidentKey === "string" ? incidentKey : "");
    if (!match) {
        throw new Error("Invalid incident key");
    }
    return { monitorId: Number(match[1]), startedAt: match[2] };
}

/**
 * @param {?object} row incident_ack row
 * @returns {?{incidentKey: string, ackedAt: ?string, ackedBy: ?string, snoozedUntil: ?string}} State for the API
 */
function toState(row) {
    if (!row) {
        return null;
    }
    return {
        incidentKey: row.incident_key,
        ackedAt: row.acked_at,
        ackedBy: row.user_id,
        snoozedUntil: row.snoozed_until,
    };
}

/**
 * @param {string} userId Caller
 * @param {string} incidentKey Incident to act on
 * @returns {Promise<number>} Monitor id, once it is known the caller owns it
 * @throws {Error} When the key is invalid or the monitor is not the caller's
 */
async function assertOwnMonitor(userId, incidentKey) {
    const { monitorId } = parseIncidentKey(incidentKey);
    const monitor = await R.getRow("SELECT id FROM monitor WHERE id = ? AND user_id = ?", [monitorId, userId]);
    if (!monitor) {
        throw new Error("Monitor not found");
    }
    return monitorId;
}

/**
 * @param {string} incidentKey Incident key
 * @returns {Promise<?object>} Stored row
 */
function findRow(incidentKey) {
    return R.getRow("SELECT * FROM incident_ack WHERE incident_key = ?", [incidentKey]);
}

/**
 * Acknowledge an outage. Calling it again keeps the first acknowledgement.
 * @param {object} input Input
 * @param {string} input.userId Owner of the monitor
 * @param {string} input.actorId Who acknowledges, the owner by default
 * @param {string} input.incidentKey Incident to acknowledge
 * @returns {Promise<object>} State of the incident
 */
async function acknowledge({ userId, actorId = userId, incidentKey }) {
    const monitorId = await assertOwnMonitor(userId, incidentKey);
    const existing = await findRow(incidentKey);

    if (existing?.acked_at) {
        return toState(existing);
    }

    const ackedAt = toSqlDateTime(new Date());
    if (existing) {
        await R.knex("incident_ack").where({ id: existing.id }).update({ acked_at: ackedAt, user_id: actorId });
    } else {
        await R.knex("incident_ack").insert({
            monitor_id: monitorId,
            incident_key: incidentKey,
            user_id: actorId,
            acked_at: ackedAt,
        });
    }
    return toState(await findRow(incidentKey));
}

/**
 * Silence repeat alerts for an outage for a while without acknowledging it.
 * @param {object} input Input
 * @param {string} input.userId Owner of the monitor
 * @param {string} input.actorId Who snoozes, the owner by default
 * @param {string} input.incidentKey Incident to snooze
 * @param {number} input.minutes Length, from one minute to one day
 * @returns {Promise<object>} State of the incident
 */
async function snooze({ userId, actorId = userId, incidentKey, minutes }) {
    if (!Number.isInteger(minutes) || minutes < MIN_SNOOZE_MINUTES || minutes > MAX_SNOOZE_MINUTES) {
        throw new Error(`minutes must be a whole number from ${MIN_SNOOZE_MINUTES} to ${MAX_SNOOZE_MINUTES}`);
    }

    const monitorId = await assertOwnMonitor(userId, incidentKey);
    const snoozedUntil = toSqlDateTime(new Date(Date.now() + minutes * 60 * 1000));
    const existing = await findRow(incidentKey);

    if (existing) {
        await R.knex("incident_ack").where({ id: existing.id }).update({ snoozed_until: snoozedUntil });
    } else {
        await R.knex("incident_ack").insert({
            monitor_id: monitorId,
            incident_key: incidentKey,
            user_id: actorId,
            snoozed_until: snoozedUntil,
        });
    }
    return toState(await findRow(incidentKey));
}

/**
 * @param {string} incidentKey Incident key
 * @param {Date} now Moment to check against
 * @returns {Promise<boolean>} True when the outage is acknowledged or snoozed, so repeat alerts should not ring
 */
async function isSilenced(incidentKey, now = new Date()) {
    const row = await findRow(incidentKey);
    if (!row) {
        return false;
    }
    return Boolean(row.acked_at) || Boolean(row.snoozed_until && row.snoozed_until > toSqlDateTime(now));
}

module.exports = {
    acknowledge,
    isSilenced,
    parseIncidentKey,
    snooze,
};
