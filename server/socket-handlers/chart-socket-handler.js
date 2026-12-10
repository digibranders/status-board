const { R } = require("redbean-node");
const dayjs = require("dayjs");
dayjs.extend(require("dayjs/plugin/utc"));
const { checkLogin } = require("../util-server");
const { UptimeCalculator } = require("../uptime-calculator");
const { log, UP, DOWN, PENDING, MAINTENANCE } = require("../../src/util");

const HOUR = 3600;
const DAY = 86400;
// Lets "last 24h" and "last 30d" keep their finer buckets despite client/server clock drift
const SLACK = 300;
const MAX_PAGE_SIZE = 100;

/**
 * Validate a time range sent by the client.
 * @param {number} from Range start, unix seconds
 * @param {number} to Range end, unix seconds
 * @returns {void}
 * @throws {Error} Invalid range
 */
function checkRange(from, to) {
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || from >= to) {
        throw new Error("Invalid date range.");
    }
}

/**
 * Stat buckets covering a range, using the finest granularity still retained for its start.
 * @param {UptimeCalculator} calculator Calculator of the monitor
 * @param {number} from Range start, unix seconds
 * @param {number} to Range end, unix seconds
 * @returns {{bucket: number, data: object[]}} Bucket size in seconds and the buckets, newest first
 */
function getRangeData(calculator, from, to) {
    checkRange(from, to);
    const age = calculator.getCurrentDate().unix() - from;
    let [type, bucket, max] = ["day", DAY, 365];
    if (age <= DAY + SLACK) {
        [type, bucket, max] = ["minute", 60, 1440];
    } else if (age <= 30 * DAY + SLACK) {
        [type, bucket, max] = ["hour", HOUR, 720];
    }
    const num = Math.min(max, Math.max(1, Math.ceil(age / bucket) + 1));
    const data = calculator
        .getDataArray(num, type)
        .filter((point) => point.timestamp + bucket > from && point.timestamp <= to);
    return { bucket, data };
}

/**
 * Build the WHERE clause for the important events of one monitor.
 * @param {number} monitorID Monitor
 * @param {{from?: number, to?: number, status?: number, search?: string}} filter Optional filters
 * @returns {{where: string, params: Array<number|string>}} SQL and bound parameters
 */
function buildEventQuery(monitorID, filter) {
    const where = ["monitor_id = ?", "important = 1"];
    const params = [monitorID];

    if (filter.from !== undefined || filter.to !== undefined) {
        checkRange(filter.from, filter.to);
        where.push("time >= ?", "time <= ?");
        // heartbeat.time is stored as UTC text
        params.push(
            dayjs.unix(filter.from).utc().format("YYYY-MM-DD HH:mm:ss"),
            dayjs.unix(filter.to).utc().format("YYYY-MM-DD HH:mm:ss.999")
        );
    }
    if ([UP, DOWN, PENDING, MAINTENANCE].includes(filter.status)) {
        where.push("status = ?");
        params.push(filter.status);
    }
    if (typeof filter.search === "string" && filter.search.trim() !== "") {
        where.push("msg LIKE ? ESCAPE '!'");
        params.push(`%${filter.search.trim().slice(0, 200).replace(/[!%_]/g, "!$&")}%`);
    }

    return { where: where.join(" AND "), params };
}

module.exports.getRangeData = getRangeData;
module.exports.buildEventQuery = buildEventQuery;

module.exports.chartSocketHandler = (socket) => {
    socket.on("getMonitorChartData", async (monitorID, from, to, callback) => {
        try {
            checkLogin(socket);

            log.debug("monitor", `Get Monitor Chart Data: ${monitorID} User ID: ${socket.userID}`);

            const calculator = await UptimeCalculator.getUptimeCalculator(monitorID);

            callback({
                ok: true,
                ...getRangeData(calculator, from, to),
            });
        } catch (e) {
            callback({
                ok: false,
                msg: e.message,
            });
        }
    });

    socket.on("getMonitorEvents", async (monitorID, filter, callback) => {
        try {
            checkLogin(socket);

            const { where, params } = buildEventQuery(monitorID, filter || {});
            const offset = Math.max(0, parseInt(filter?.offset) || 0);
            const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(filter?.limit) || 25));

            const count = await R.count("heartbeat", where, params);
            const data = await R.find("heartbeat", `${where} ORDER BY time DESC LIMIT ? OFFSET ?`, [
                ...params,
                limit,
                offset,
            ]);

            callback({
                ok: true,
                count,
                data,
            });
        } catch (e) {
            callback({
                ok: false,
                msg: e.message,
            });
        }
    });
};
