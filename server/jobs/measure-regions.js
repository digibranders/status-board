const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { HTTP_TYPES, optionsOf } = require("../monitors/options");
const { measurePlaces } = require("../outages/confirm");

const KEEP_DAYS = 30;

/**
 * @param {Date} date Date
 * @returns {string} Time as the database stores it
 */
const toSql = (date) => date.toISOString().slice(0, 19).replace("T", " ");

/**
 * Once an hour, load each monitor that asked for it from Europe, Asia and North America.
 * @param {object} _job Cron job
 * @param {(monitor: object) => Promise<object[]>} measure Replaceable in tests
 * @returns {Promise<void>}
 */
async function measureRegions(_job, measure = measurePlaces) {
    try {
        const now = new Date();
        await R.knex("region_sample")
            .where("created_date", "<", toSql(new Date(now - KEEP_DAYS * 24 * 60 * 60 * 1000)))
            .del();
        const monitors = await R.knex("monitor").where({ active: true }).whereIn("type", HTTP_TYPES);
        for (const monitor of monitors.filter((entry) => optionsOf(entry).regions)) {
            for (const place of await measure(monitor)) {
                await R.knex("region_sample").insert({
                    monitor_id: monitor.id,
                    region: String(place.region).slice(0, 2),
                    place: place.place.slice(0, 150),
                    total_ms: place.ok && place.totalMs !== null ? Math.round(place.totalMs) : null,
                    created_date: toSql(now),
                });
            }
        }
    } catch (e) {
        log.error("regions", e.message);
    }
}

/**
 * @param {number} monitorId Monitor
 * @returns {Promise<{region: string, averageMs: ?number, checks: number, failed: number}[]>} The last 7 days per region
 */
async function listRegions(monitorId) {
    const rows = await R.knex("region_sample")
        .where({ monitor_id: monitorId })
        .where("created_date", ">", toSql(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)))
        .groupBy("region")
        .orderBy("region")
        .select("region")
        .avg({ average: "total_ms" })
        .count({ checks: "*", answered: "total_ms" });
    return rows.map((row) => ({
        region: row.region,
        averageMs: row.average === null ? null : Math.round(row.average),
        checks: Number(row.checks),
        failed: Number(row.checks) - Number(row.answered),
    }));
}

module.exports = { listRegions, measureRegions };
