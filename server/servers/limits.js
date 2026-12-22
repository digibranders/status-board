const { R } = require("redbean-node");

const HOUR = 3600;
const DAY = 24 * HOUR;
const FORECAST_DAYS = 7;

/** What a server-metric monitor can watch, with the limits it takes */
const METRICS = {
    cpu: { min: 1, max: 100 },
    memory: { min: 1, max: 100 },
    swap: { min: 1, max: 100 },
    disk: { min: 1, max: 100 },
    disk_days: { min: 1, max: 365 },
    findings: { min: 1, max: 100 },
};

/**
 * Days until a disk is full when it keeps growing as it did, by the line that fits the points best.
 * @param {{ts: number, used: number}[]} points Disk use over time
 * @param {number} total Size of the disk
 * @returns {?number} Days, Infinity when it does not grow, null with less than a day of data
 */
function daysUntilFull(points, total) {
    if (points.length < 12 || points.at(-1).ts - points[0].ts < DAY) {
        return null;
    }
    const meanTs = points.reduce((sum, point) => sum + point.ts, 0) / points.length;
    const meanUsed = points.reduce((sum, point) => sum + point.used, 0) / points.length;
    let over = 0;
    let under = 0;
    for (const { ts, used } of points) {
        over += (ts - meanTs) * (used - meanUsed);
        under += (ts - meanTs) ** 2;
    }
    const perSecond = over / under;
    return perSecond > 0 ? Math.max(0, (total - points.at(-1).used) / perSecond / DAY) : Infinity;
}

/**
 * Measure one value of a server.
 * @param {object} server server row
 * @param {{metric: string, minutes: number}} options What to measure, and over how many minutes for the ones that jump
 * @param {number} nowSec Current time, seconds
 * @returns {Promise<{value: ?number, text: string}>} The value, null when it is not known yet
 */
async function measure(server, { metric, minutes }, nowSec = Math.floor(Date.now() / 1000)) {
    const facts = server.facts ? JSON.parse(server.facts) : {};

    if (metric === "findings") {
        const { total } = await R.knex("server_finding")
            .where({ server_id: server.id, state: "open", severity: "high" })
            .count({ total: "*" })
            .first();
        return { value: Number(total), text: `${total} urgent security findings` };
    }

    if (metric === "disk") {
        const disks = (server.disks ? JSON.parse(server.disks) : [])
            .filter((disk) => disk.total > 0)
            .map((disk) => ({ mount: disk.mount, percent: (disk.used / disk.total) * 100 }));
        const fullest = disks.toSorted((a, b) => b.percent - a.percent)[0];
        return fullest
            ? { value: fullest.percent, text: `Disk ${fullest.mount} is ${fullest.percent.toFixed(1)}% full` }
            : { value: null, text: "No disk reported yet" };
    }

    if (metric === "disk_days") {
        const rows = await R.knex("server_metric")
            .where({ server_id: server.id, scope: 0, res: 1 })
            .andWhere("ts", ">=", nowSec - FORECAST_DAYS * DAY)
            .whereNotNull("disk_total")
            .orderBy("ts")
            .select("ts", "disk_used", "disk_total");
        const points = rows.map((row) => ({ ts: Number(row.ts), used: Number(row.disk_used) }));
        const days = daysUntilFull(points, Number(rows.at(-1)?.disk_total ?? 0));
        if (days === null) {
            return { value: null, text: "Not enough data yet, a forecast needs a day" };
        }
        return { value: days, text: days > 365 ? "The disk will not be full within a year" : `Disk full in ${Math.floor(days)} days` };
    }

    const column = { cpu: "cpu", memory: "mem", swap: "swap_used" }[metric];
    const total = { cpu: (facts.cpu_count ?? 0) * 1000, memory: facts.mem_total, swap: facts.swap_total }[metric];
    if (metric === "swap" && total === 0) {
        return { value: 0, text: "This server has no swap" };
    }
    const { average } = await R.knex("server_metric")
        .where({ server_id: server.id, scope: 0, res: 0 })
        .andWhere("ts", ">=", nowSec - minutes * 60)
        .avg({ average: column })
        .first();
    if (!total || average === null) {
        return { value: null, text: total ? "No data in this time yet" : "The agent does not report the size, update it" };
    }
    const percent = (Number(average) / total) * 100;
    const name = { cpu: "CPU", memory: "Memory", swap: "Swap" }[metric];
    return { value: percent, text: `${name} at ${percent.toFixed(1)}% over ${minutes} minutes` };
}

/**
 * @param {string} metric Key of METRICS
 * @param {number} value Measured value
 * @param {number} limit Limit of the monitor
 * @returns {boolean} Whether it is time to alert
 */
function isOver(metric, value, limit) {
    return metric === "disk_days" ? value <= limit : value >= limit;
}

module.exports = { METRICS, daysUntilFull, isOver, measure };
