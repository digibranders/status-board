const { R } = require("redbean-node");

const HOUR_MS = 60 * 60 * 1000;

/**
 * @param {Date} date Moment
 * @returns {number} Hours since 1970
 */
function hourOf(date) {
    return Math.floor(date.getTime() / HOUR_MS);
}

/**
 * @param {object} trx Transaction
 * @param {number} issueId Issue
 * @param {Date|number} when Time of the event, or its hour since 1970
 * @param {number} events How many
 * @returns {Promise<void>}
 */
async function countEvent(trx, issueId, when, events = 1) {
    await trx("error_stat")
        .insert({ issue_id: issueId, hour: typeof when === "number" ? when : hourOf(when), events })
        .onConflict(["issue_id", "hour"])
        .merge({ events: R.knex.raw("error_stat.events + ?", [events]) });
}

/**
 * Events over time, one list per key, oldest first.
 * @param {number[]} ids Issue or project ids
 * @param {"issue"|"project"} by What the ids are
 * @param {number} buckets Number of points
 * @param {number} hoursPerBucket Width of a point
 * @param {Date} now End of the series
 * @returns {Promise<Map<number, number[]>>} Series by id, all zeroes when nothing happened
 */
async function series(ids, by, buckets, hoursPerBucket, now = new Date()) {
    const result = new Map(ids.map((id) => [id, new Array(buckets).fill(0)]));
    if (ids.length === 0) {
        return result;
    }
    const start = hourOf(now) - buckets * hoursPerBucket + 1;
    const key = by === "project" ? "i.project_id" : "s.issue_id";
    const rows = await R.knex("error_stat as s")
        .join("error_issue as i", "i.id", "s.issue_id")
        .whereIn(key, ids)
        .andWhere("s.hour", ">=", start)
        .select(`${key} as id`, "s.hour", "s.events");
    for (const row of rows) {
        const index = Math.floor((row.hour - start) / hoursPerBucket);
        if (index >= 0 && index < buckets) {
            result.get(row.id)[index] += Number(row.events);
        }
    }
    return result;
}

/**
 * @param {number} keepDays Days of counts to keep
 * @param {Date} now Current time
 * @returns {Promise<void>}
 */
async function clearOldStats(keepDays, now = new Date()) {
    await R.knex("error_stat")
        .where("hour", "<", hourOf(now) - keepDays * 24)
        .delete();
}

module.exports = {
    hourOf,
    countEvent,
    series,
    clearOldStats,
};
