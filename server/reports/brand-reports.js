const crypto = require("node:crypto");
const dayjs = require("dayjs");
const { parse: parseDomain } = require("tldts");
const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { downtimes, promiseOf } = require("../../src/util-outage-stats.js");
const { scrubText } = require("../errors/normalize");
const { Notification } = require("../notification");
const { toSqlDateTime } = require("../mobile/time");
const { cleanEmail } = require("../status-pages/subscribers");
const mail = require("./mail");

dayjs.extend(require("dayjs/plugin/utc"));
dayjs.extend(require("dayjs/plugin/timezone"));

const MAX_EMAILS = 10;
const MAX_MONTHS_BACK = 24;
/** A report that could not be sent on the 1st is tried again until this day */
const LAST_SEND_DAY = 3;
const SEND_HOUR = 8;
const IPV4 = /\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g;

const idsOf = (text) => JSON.parse(text);

/**
 * @param {object} row brand_report row
 * @returns {object} Settings for the owner
 */
function publicSettings(row) {
    return {
        id: row.id,
        brand: row.brand,
        monitorIds: idsOf(row.monitor_ids),
        errorProjectIds: idsOf(row.error_project_ids),
        target: Number(row.target),
        warnPercent: row.warn_percent,
        emails: JSON.parse(row.emails),
        sendMonthly: Boolean(row.send_monthly),
        token: row.token,
    };
}

/**
 * @param {string} month Month as YYYY-MM
 * @param {string} timezone Time zone of the server settings
 * @param {number} now Current time
 * @returns {{from: number, to: number, now: number}} The month in milliseconds
 * @throws {Error} When there is no report for the month
 */
function periodOf(month, timezone, now) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
        throw new Error("month must look like 2026-12");
    }
    const from = dayjs.tz(`${month}-01T00:00:00`, timezone);
    const next = from.month() === 11 ? `${from.year() + 1}-01` : `${from.year()}-${String(from.month() + 2).padStart(2, "0")}`;
    const to = dayjs.tz(`${next}-01T00:00:00`, timezone).valueOf();
    if (from.valueOf() > now || from.valueOf() < now - MAX_MONTHS_BACK * 31 * 24 * 60 * 60 * 1000) {
        throw new Error("There is no report for this month");
    }
    return { from: from.valueOf(), to, now };
}

/**
 * @param {number[]} monitorIds Monitors
 * @param {object} period Period
 * @param {number} period.from Start in milliseconds
 * @param {number} period.to End in milliseconds
 * @returns {Promise<object[]>} Outages that touch the period. Slow responses are not downtime.
 */
async function outagesIn(monitorIds, { from, to }) {
    const rows = await R.knex("outage as o")
        .join("monitor as m", "m.id", "o.monitor_id")
        .whereIn("o.monitor_id", monitorIds)
        .where("o.kind", "down")
        .where("o.started_at", "<", toSqlDateTime(new Date(to)))
        .where((q) => q.whereNull("o.resolved_at").orWhere("o.resolved_at", ">", toSqlDateTime(new Date(from))))
        .orderBy("o.started_at")
        .select("o.*", "m.name");
    return rows.map((row) => ({
        monitorId: row.monitor_id,
        monitorName: row.name,
        startedAt: row.started_at,
        resolvedAt: row.resolved_at,
        cause: row.cause ?? "",
    }));
}

/**
 * The period starts when the first monitor did, so a brand added on the 20th is not credited with the 19 days before.
 * @param {number[]} monitorIds Monitors
 * @param {object} period Period
 * @returns {Promise<?object>} The period, or null when nothing was checked in it
 */
async function coveredPeriod(monitorIds, period) {
    const row = await R.knex("stat_daily").whereIn("monitor_id", monitorIds).min({ first: "timestamp" }).first();
    if (!row?.first || row.first * 1000 >= Math.min(period.to, period.now)) {
        return null;
    }
    return { ...period, from: Math.max(period.from, row.first * 1000) };
}

/**
 * @param {object} row brand_report row
 * @param {object} period Period
 * @returns {Promise<{covered: ?object, outages: object[], promise: ?object}>} How the promise is doing
 */
async function measure(row, period) {
    const monitorIds = idsOf(row.monitor_ids);
    const covered = await coveredPeriod(monitorIds, period);
    if (!covered) {
        return { covered: null, outages: [], promise: null };
    }
    const outages = await outagesIn(monitorIds, covered);
    return { covered, outages, promise: promiseOf(outages, covered, Number(row.target)) };
}

/**
 * @param {object[]} monitors Monitor rows
 * @returns {Promise<object[]>} When certificates and domains end, soonest first
 */
async function expiries(monitors) {
    const certs = await R.knex("monitor_tls_info").whereIn(
        "monitor_id",
        monitors.map((monitor) => monitor.id)
    );
    const found = new Map();
    for (const row of certs) {
        const info = JSON.parse(row.info_json || "{}").certInfo;
        const monitor = monitors.find((item) => item.id === row.monitor_id);
        if (info?.validTo && monitor) {
            found.set(`certificate:${monitor.name}`, { kind: "certificate", name: monitor.name, at: info.validTo });
        }
    }
    for (const monitor of monitors) {
        const { domain } = parseDomain(monitor.url || monitor.hostname || "");
        const row = domain ? await R.knex("domain_expiry").where({ domain }).first() : null;
        if (row?.expiry) {
            found.set(`domain:${domain}`, { kind: "domain", name: domain, at: `${row.expiry}`.replace(" ", "T") });
        }
    }
    return [...found.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/**
 * Everything on the page a client sees. It holds no addresses, ids or raw evidence.
 * @param {object} row brand_report row
 * @param {string} month Month as YYYY-MM
 * @param {string} timezone Time zone
 * @param {number} now Current time
 * @returns {Promise<object>} Report
 */
async function buildReport(row, month, timezone, now = Date.now()) {
    const period = periodOf(month, timezone, now);
    const monitors = await R.knex("monitor").whereIn("id", idsOf(row.monitor_ids)).orderBy("name");
    const { covered, outages, promise } = await measure(row, period);
    const range = [toSqlDateTime(new Date(period.from)), toSqlDateTime(new Date(period.to))];
    const projectIds = idsOf(row.error_project_ids);
    const issues = () => R.knex("error_issue").whereIn("project_id", projectIds);
    const [days, fixed, fresh] = await Promise.all([
        R.knex("stat_daily")
            .whereIn(
                "monitor_id",
                monitors.map((monitor) => monitor.id)
            )
            .where("timestamp", ">=", period.from / 1000)
            .where("timestamp", "<", period.to / 1000),
        issues()
            .join("error_activity as a", "a.issue_id", "error_issue.id")
            .where("a.kind", "resolved")
            .whereBetween("a.created_date", range)
            .countDistinct({ total: "error_issue.id" })
            .first(),
        issues().whereBetween("first_seen", range).count({ total: "*" }).first(),
    ]);
    const end = Math.min(period.to, now);
    return {
        brand: row.brand,
        month,
        timezone,
        from: covered?.from ?? period.from,
        to: end,
        finished: period.to <= now,
        target: Number(row.target),
        promise,
        outages: covered
            ? downtimes(outages, covered.from, end).map((span) => ({
                  start: span.start,
                  end: span.end,
                  ongoing: span.outages.some((outage) => !outage.resolvedAt),
                  services: [...new Set(span.outages.map((outage) => outage.monitorName))],
                  cause: scrubText(span.outages[0].cause).replace(IPV4, "the server").slice(0, 300),
              }))
            : [],
        services: monitors.map((monitor) => {
            const own = days.filter((day) => day.monitor_id === monitor.id);
            const up = own.reduce((sum, day) => sum + day.up, 0);
            const total = up + own.reduce((sum, day) => sum + day.down, 0);
            const ping = own.reduce((sum, day) => sum + day.ping * day.up, 0);
            return {
                name: monitor.name,
                uptime: total > 0 ? (up / total) * 100 : null,
                responseMs: up > 0 && ping > 0 ? Math.round(ping / up) : null,
            };
        }),
        errors: projectIds.length > 0 ? { fixed: Number(fixed.total), fresh: Number(fresh.total) } : null,
        expiries: await expiries(monitors),
    };
}

/**
 * @param {string} userId Owner
 * @param {object} input Form
 * @returns {Promise<object>} Saved settings
 */
async function saveBrandReport(userId, input) {
    const brand = String(input?.brand ?? "").trim();
    const target = Number(input?.target);
    const warnPercent = Math.round(Number(input?.warnPercent));
    if (!brand || brand.length > 100) {
        throw new Error("A brand name needs 1 to 100 characters");
    }
    if (!(target >= 90 && target < 100)) {
        throw new Error("The target must be from 90 to 99.999 percent");
    }
    if (!(warnPercent >= 1 && warnPercent <= 100)) {
        throw new Error("The warning level must be from 1 to 100 percent");
    }
    const emails = [...new Set((input.emails ?? []).map(cleanEmail))];
    if (emails.length > MAX_EMAILS) {
        throw new Error(`Send the report to at most ${MAX_EMAILS} addresses`);
    }
    if (input.sendMonthly && emails.length === 0) {
        throw new Error("Add an address to send the report to");
    }
    const own = (table, ids) =>
        R.knex(table)
            .where({ user_id: userId })
            .whereIn("id", (ids ?? []).map(Number))
            .pluck("id");
    const monitorIds = await own("monitor", input.monitorIds);
    if (monitorIds.length === 0) {
        throw new Error("This brand has no monitors to report on");
    }
    const values = {
        monitor_ids: JSON.stringify(monitorIds),
        error_project_ids: JSON.stringify(await own("error_project", input.errorProjectIds)),
        target: Math.round(target * 1000) / 1000,
        warn_percent: warnPercent,
        emails: JSON.stringify(emails),
        send_monthly: Boolean(input.sendMonthly),
    };
    const known = await R.knex("brand_report").where({ user_id: userId, brand }).first();
    if (known) {
        await R.knex("brand_report").where({ id: known.id }).update(values);
    } else {
        await R.knex("brand_report").insert({
            ...values,
            user_id: userId,
            brand,
            token: crypto.randomBytes(24).toString("hex"),
            // The first report covers the month it is set up in
            last_sent_month: dayjs().subtract(1, "month").format("YYYY-MM"),
        });
    }
    return publicSettings(await R.knex("brand_report").where({ user_id: userId, brand }).first());
}

/**
 * @param {string} userId Owner
 * @param {string} timezone Time zone
 * @param {number} now Current time
 * @returns {Promise<object[]>} Settings of every brand with a report, with how this month is going
 */
async function listBrandReports(userId, timezone, now = Date.now()) {
    const rows = await R.knex("brand_report").where({ user_id: userId }).orderBy("brand");
    const period = periodOf(dayjs(now).tz(timezone).format("YYYY-MM"), timezone, now);
    const result = [];
    for (const row of rows) {
        result.push({ ...publicSettings(row), promise: (await measure(row, period)).promise });
    }
    return result;
}

/**
 * Replace the secret link, for when the old one went to the wrong person.
 * @param {string} userId Owner
 * @param {number} id Report
 * @returns {Promise<{token: string}>} New token
 */
async function renewLink(userId, id) {
    const token = crypto.randomBytes(24).toString("hex");
    const count = await R.knex("brand_report").where({ id: Number(id), user_id: userId }).update({ token });
    if (count === 0) {
        throw new Error("Report not found");
    }
    return { token };
}

/**
 * @param {string} userId Owner
 * @param {number} id Report
 * @returns {Promise<void>}
 */
async function deleteBrandReport(userId, id) {
    await R.knex("brand_report").where({ id: Number(id), user_id: userId }).delete();
}

/**
 * @param {string} token Secret from the link
 * @returns {Promise<?object>} brand_report row
 */
async function findByToken(token) {
    return (await R.knex("brand_report").where({ token: String(token) }).first()) ?? null;
}

const minutes = (ms) => Math.max(0, Math.round(ms / 60000));

/**
 * Hourly: warn the owner when a brand is using up its downtime, and email last month's report from the 1st.
 * @param {string} timezone Time zone
 * @param {object} deps Replaced by the tests
 * @param {number} deps.now Current time
 * @param {(mail: object) => Promise<void>} deps.send Sends an email
 * @param {(userId: string, message: string) => Promise<void>} deps.warn Tells the owner
 * @returns {Promise<void>}
 */
async function runBrandReports(timezone, { now = Date.now(), send = mail.sendMail, warn = warnOwner } = {}) {
    const local = dayjs(now).tz(timezone);
    const month = local.format("YYYY-MM");
    const previous = local.date(1).subtract(1, "day").format("YYYY-MM");
    for (const row of await R.knex("brand_report")) {
        try {
            const { promise } = await measure(row, periodOf(month, timezone, now));
            if (promise && row.warned_month !== month && promise.downMs >= (promise.budgetMs * row.warn_percent) / 100) {
                await R.knex("brand_report").where({ id: row.id }).update({ warned_month: month });
                await warn(
                    row.user_id,
                    `${row.brand}: ${minutes(promise.downMs)} of ${minutes(promise.budgetMs)} minutes of downtime ` +
                        `allowed this month are used (target ${Number(row.target)}%)`
                );
            }
            const due = local.date() <= LAST_SEND_DAY && local.hour() >= SEND_HOUR && row.last_sent_month < previous;
            if (row.send_monthly && due) {
                await sendReport(row, previous, timezone, now, send);
            }
        } catch (error) {
            log.error("report", `${row.brand}: ${error.message}`);
        }
    }
}

/**
 * @param {object} row brand_report row
 * @param {string} month Month
 * @param {string} timezone Time zone
 * @param {number} now Current time
 * @param {(mail: object) => Promise<void>} send Sends an email
 * @returns {Promise<void>}
 */
async function sendReport(row, month, timezone, now, send) {
    const report = await buildReport(row, month, timezone, now);
    const name = dayjs(`${month}-01`).format("MMMM YYYY");
    const lines = report.promise
        ? [
              `Uptime: ${report.promise.uptime.toFixed(3)}% (target ${report.target}%, ` +
                  `${report.promise.met ? "met" : "missed"})`,
              `Outages: ${report.outages.length}, ${minutes(report.promise.downMs)} minutes in total`,
          ]
        : ["Nothing was checked in this month."];
    const text = `${row.brand}, ${name}\n\n${lines.join("\n")}\n\nFull report: ${await mail.baseUrl()}/report/${row.token}?month=${month}`;
    let sent = 0;
    let failure = null;
    for (const to of JSON.parse(row.emails)) {
        try {
            await send({ to, subject: `${row.brand} uptime report, ${name}`, text });
            sent += 1;
        } catch (error) {
            failure = error;
        }
    }
    if (sent > 0) {
        await R.knex("brand_report").where({ id: row.id }).update({ last_sent_month: month });
    }
    if (failure) {
        throw failure;
    }
}

/**
 * @param {string} userId Owner
 * @param {string} message Text
 * @returns {Promise<void>}
 */
async function warnOwner(userId, message) {
    const channels = await R.knex("notification").where({ user_id: userId, active: true, is_default: true });
    await Notification.sendAll(channels, message);
}

module.exports = {
    buildReport,
    deleteBrandReport,
    findByToken,
    listBrandReports,
    renewLink,
    runBrandReports,
    saveBrandReport,
};
