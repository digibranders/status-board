const { R } = require("redbean-node");
const { DOWN } = require("../../src/util");
const { listOutages } = require("../outages/queries");

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;
const STATES = ["all", "open", "resolved"];

/**
 * List outages for the mobile app and the API, the same ones the web app shows.
 * @param {object} options Options
 * @param {string} options.userId Owner of the monitors
 * @param {"all"|"open"|"resolved"} options.state Which outages to return
 * @param {?string} options.before Only outages that started before this time, for paging
 * @param {number} options.limit Page size, at most 100
 * @param {?number[]} options.monitorIds Only these monitors, null for all
 * @returns {Promise<{incidents: object[], nextBefore: ?string}>} One page, newest first, and the cursor for the next
 */
async function getIncidentFeed({ userId, state = "all", before = null, limit = DEFAULT_LIMIT, monitorIds = null }) {
    if (!STATES.includes(state)) {
        throw new Error(`state must be one of ${STATES.join(", ")}`);
    }
    const pageSize = Math.min(Math.max(Number(limit) || DEFAULT_LIMIT, 1), MAX_LIMIT);

    const { incidents, nextBefore } = await listOutages({ userId, state, before, limit: pageSize, monitorIds });
    return { incidents, nextBefore };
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
