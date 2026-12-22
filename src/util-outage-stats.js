/*
 * Pure numbers about outages, shared by the server (promises to clients) and the Reports screen.
 * An outage is { monitorId, monitorName, startedAt, resolvedAt, ackedAt } with UTC times as the database stores them.
 */

/**
 * @param {string} text Stored UTC time
 * @returns {number} Milliseconds since the epoch
 */
export function timeOf(text) {
    return Date.parse(`${String(text).replace(" ", "T")}Z`);
}

/**
 * Outages that overlap become one, so ten monitors failing together count once.
 * @param {object[]} outages Outages
 * @param {number} from Start of the period
 * @param {number} to End of the period
 * @returns {{start: number, end: number, outages: object[]}[]} Stretches of downtime inside the period, oldest first
 */
export function downtimes(outages, from, to) {
    const spans = outages
        .map((outage) => ({
            start: Math.max(from, timeOf(outage.startedAt)),
            end: Math.min(to, outage.resolvedAt ? timeOf(outage.resolvedAt) : to),
            outages: [outage],
        }))
        .filter((span) => span.end > span.start)
        .sort((a, b) => a.start - b.start);
    const merged = [];
    for (const span of spans) {
        const last = merged.at(-1);
        if (last && span.start <= last.end) {
            last.end = Math.max(last.end, span.end);
            last.outages.push(...span.outages);
        } else {
            merged.push(span);
        }
    }
    return merged;
}

/**
 * @param {object[]} outages Outages of the monitors the promise covers
 * @param {object} period Period
 * @param {number} period.from Start
 * @param {number} period.to End
 * @param {number} period.now Current time, for a period that is not over
 * @param {number} target Promised uptime in percent
 * @returns {{uptime: ?number, downMs: number, budgetMs: number, leftMs: number, met: boolean}} Uptime so far in percent,
 * and the downtime the whole period allows
 */
export function promiseOf(outages, { from, to, now }, target) {
    const end = Math.min(to, now);
    const downMs = downtimes(outages, from, end).reduce((sum, span) => sum + span.end - span.start, 0);
    const budgetMs = ((to - from) * (100 - target)) / 100;
    return {
        uptime: end > from ? 100 - (downMs / (end - from)) * 100 : null,
        downMs,
        budgetMs,
        leftMs: budgetMs - downMs,
        met: downMs <= budgetMs,
    };
}

/**
 * @param {number[]} values Numbers
 * @returns {?number} Average, null without any
 */
function average(values) {
    return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

/**
 * @param {object[]} outages Outages that started in the period
 * @param {number} from Start of the period
 * @param {number} to End of the period
 * @returns {object} mtta, mttr and mtbf in milliseconds (null when unknown), the noisiest monitors, and how many outages
 * began in each hour of each weekday, Monday first, in local time
 */
export function summarizeOutages(outages, from, to) {
    const heatmap = Array.from({ length: 7 }, () => new Array(24).fill(0));
    const monitors = new Map();
    for (const outage of outages) {
        const start = timeOf(outage.startedAt);
        const local = new Date(start);
        heatmap[(local.getDay() + 6) % 7][local.getHours()] += 1;
        const row = monitors.get(outage.monitorId) ?? {
            monitorId: outage.monitorId,
            name: outage.monitorName,
            count: 0,
            downMs: 0,
        };
        row.count += 1;
        row.downMs += Math.max(0, (outage.resolvedAt ? timeOf(outage.resolvedAt) : to) - start);
        monitors.set(outage.monitorId, row);
    }
    const spans = downtimes(outages, from, to);
    const downMs = spans.reduce((sum, span) => sum + span.end - span.start, 0);
    return {
        count: outages.length,
        downMs,
        mtta: average(
            outages.filter((o) => o.ackedAt).map((o) => Math.max(0, timeOf(o.ackedAt) - timeOf(o.startedAt)))
        ),
        mttr: average(outages.filter((o) => o.resolvedAt).map((o) => timeOf(o.resolvedAt) - timeOf(o.startedAt))),
        mtbf: spans.length > 0 ? (to - from - downMs) / spans.length : null,
        monitors: [...monitors.values()].sort((a, b) => b.count - a.count || b.downMs - a.downMs),
        heatmap,
    };
}

/**
 * @param {object[]} outages Outages
 * @returns {string} CSV with a header row
 */
export function outagesCsv(outages) {
    const cell = (value) => {
        // A leading =, +, - or @ would run as a formula in a spreadsheet
        const text = String(value ?? "").replace(/^[=+\-@\t\r]/, "'$&");
        return `"${text.replaceAll('"', '""')}"`;
    };
    const rows = outages.map((o) => [
        o.monitorName,
        o.startedAt,
        o.resolvedAt,
        o.resolvedAt ? Math.round((timeOf(o.resolvedAt) - timeOf(o.startedAt)) / 1000) : "",
        o.ackedAt,
        o.severity,
        o.cause,
    ]);
    return [["Monitor", "Started (UTC)", "Ended (UTC)", "Seconds", "Acknowledged (UTC)", "Severity", "Cause"], ...rows]
        .map((row) => row.map(cell).join(","))
        .join("\r\n");
}
