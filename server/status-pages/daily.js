const { R } = require("redbean-node");

const DAYS = 90;
const DAY = 24 * 60 * 60;

/**
 * Uptime per UTC day for the bars on a status page.
 * @param {number[]} monitorIds Monitors
 * @param {number} now Current time in milliseconds
 * @returns {Promise<Record<number, (number|null)[]>>} 90 ratios per monitor, oldest first. Null is a day without checks.
 */
async function dailyUptime(monitorIds, now = Date.now()) {
    const first = Math.floor(now / 1000 / DAY) * DAY - (DAYS - 1) * DAY;
    const rows = await R.knex("stat_daily")
        .whereIn("monitor_id", monitorIds)
        .where("timestamp", ">=", first)
        .select("monitor_id", "timestamp", "up", "down");
    const result = Object.fromEntries(monitorIds.map((id) => [id, new Array(DAYS).fill(null)]));
    for (const row of rows) {
        const index = Math.round((row.timestamp - first) / DAY);
        if (index < DAYS && row.up + row.down > 0) {
            result[row.monitor_id][index] = row.up / (row.up + row.down);
        }
    }
    return result;
}

module.exports = { dailyUptime };
