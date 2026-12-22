const { R } = require("redbean-node");
const { toSqlDateTime } = require("../mobile/time");
const { listDeliveries } = require("../mobile/delivery");
const { removeScreenshots } = require("./evidence");

const NOTE_KINDS = ["comment", "postmortem"];
const MAX_NOTE = 10000;
const MAX_REPORT_ROWS = 5000;
const NEARBY_MS = 10 * 60 * 1000;

/**
 * @param {string} text Stored UTC time
 * @returns {number} Milliseconds since the epoch
 */
const parse = (text) => Date.parse(`${String(text).replace(" ", "T")}Z`);

/**
 * @param {string} userId Owner
 * @returns {object} Query over the outages of the user's monitors
 */
function owned(userId) {
    return R.knex("outage as o")
        .join("monitor as m", "m.id", "o.monitor_id")
        .leftJoin("incident_ack as a", "a.incident_key", "o.outage_key")
        .where("m.user_id", userId);
}

/**
 * @param {object} row Joined row
 * @returns {object} Outage as clients see it
 */
function publicOutage(row) {
    return {
        id: row.id,
        incidentKey: row.outage_key,
        monitorId: row.monitor_id,
        monitorName: row.monitor_name,
        kind: row.kind,
        severity: row.severity,
        cause: row.cause ?? "",
        startedAt: row.started_at,
        resolvedAt: row.resolved_at,
        ackedAt: row.acked_at ?? null,
        ackedBy: row.acked_by ?? null,
        snoozedUntil: row.snoozed_until ?? null,
        alertState: row.alert_state,
        confirmState: row.confirm_state,
        groupKey: row.group_key,
    };
}

const COLUMNS = ["o.*", "m.name as monitor_name", "a.acked_at", "a.user_id as acked_by", "a.snoozed_until"];

/**
 * @param {object} options Options
 * @param {string} options.userId Owner
 * @param {"all"|"open"|"resolved"} options.state Which outages
 * @param {?string} options.before Only outages that started before this time
 * @param {string} options.search Text in the monitor name or cause
 * @param {number} options.limit Page size
 * @param {?number[]} options.monitorIds Only these monitors, null for all
 * @returns {Promise<{incidents: object[], nextBefore: ?string, open: number, total: number}>} One page, newest first
 */
async function listOutages({ userId, state = "all", before = null, search = "", limit = 50, monitorIds = null }) {
    const filtered = () => {
        const query = owned(userId);
        if (monitorIds) {
            query.whereIn("o.monitor_id", monitorIds);
        }
        const needle = String(search ?? "").trim().slice(0, 200);
        if (needle) {
            const like = `%${needle.replace(/[!%_]/g, "!$&")}%`;
            query.where((q) =>
                q.whereRaw("m.name LIKE ? ESCAPE '!'", [like]).orWhereRaw("o.cause LIKE ? ESCAPE '!'", [like])
            );
        }
        return query;
    };
    const page = filtered().select(COLUMNS).orderBy("o.started_at", "desc").orderBy("o.id", "desc").limit(limit + 1);
    if (state === "open") {
        page.whereNull("o.resolved_at");
    } else if (state === "resolved") {
        page.whereNotNull("o.resolved_at");
    }
    if (before) {
        page.where("o.started_at", "<", String(before));
    }
    const [rows, [{ total }], [{ open }]] = await Promise.all([
        page,
        filtered().count({ total: "*" }),
        filtered().whereNull("o.resolved_at").count({ open: "*" }),
    ]);
    const shown = rows.slice(0, limit);
    return {
        incidents: shown.map(publicOutage),
        nextBefore: rows.length > limit ? shown.at(-1).started_at : null,
        open: Number(open),
        total: Number(total),
    };
}

/**
 * @param {string} userId Owner
 * @param {number|string} id Row id or incident key
 * @returns {Promise<object>} Row
 * @throws {Error} When it does not exist or belongs to someone else
 */
async function requireOutage(userId, id) {
    const byKey = String(id).includes("@");
    const row = await owned(userId)
        .where(byKey ? "o.outage_key" : "o.id", byKey ? String(id) : Number(id) || 0)
        .select([...COLUMNS, "m.url", "m.type", "m.runbook", "m.active", "m.interval"])
        .first();
    if (!row) {
        throw new Error("Incident not found");
    }
    return row;
}

/**
 * Everything the incident page shows.
 * @param {string} userId Owner
 * @param {number|string} id Row id or incident key
 * @returns {Promise<object>} Outage, evidence, timeline, facts and what else happened around that time
 */
async function getOutage(userId, id) {
    const row = await requireOutage(userId, id);
    const start = parse(row.started_at);
    const from = toSqlDateTime(new Date(start - NEARBY_MS));
    const to = toSqlDateTime(new Date(start + NEARBY_MS));
    const evidence = row.evidence ? JSON.parse(row.evidence) : null;
    const [events, deliveries, nearby, traced, errors, serverEvents, pages, [{ similar }]] = await Promise.all([
        R.knex("outage_event as e")
            .leftJoin("better_auth_user as u", "u.id", "e.user_id")
            .where("e.outage_id", row.id)
            .orderBy("e.id")
            .select("e.id", "e.kind", "e.body", "e.created_date", "u.name as user_name"),
        listDeliveries({ incidentKey: row.outage_key, limit: 100 }),
        owned(userId)
            .whereNot("o.id", row.id)
            .whereBetween("o.started_at", [from, to])
            .orderBy("o.started_at")
            .limit(30)
            .select(COLUMNS),
        evidence?.traceId
            ? R.knex("error_event as e")
                  .join("error_issue as i", "i.id", "e.issue_id")
                  .join("error_project as p", "p.id", "i.project_id")
                  .where({ "p.user_id": userId, "e.trace_id": evidence.traceId })
                  .limit(5)
                  .distinct("i.id", "i.title", "p.name as project_name")
            : [],
        R.knex("error_issue as i")
            .join("error_project as p", "p.id", "i.project_id")
            .where("p.user_id", userId)
            .whereBetween("i.first_seen", [from, to])
            .limit(10)
            .select("i.id", "i.title", "p.name as project_name"),
        R.knex("server_event as e")
            .join("server as s", "s.id", "e.server_id")
            .where("s.user_id", userId)
            .whereBetween("e.ts", [Math.floor((start - NEARBY_MS) / 1000), Math.ceil((start + NEARBY_MS) / 1000)])
            .limit(20)
            .select("e.id", "e.ts", "e.kind", "e.detail", "e.log", "s.name as server_name"),
        R.knex("monitor_group as mg")
            .join("group as g", "g.id", "mg.group_id")
            .join("status_page as sp", "sp.id", "g.status_page_id")
            .where("mg.monitor_id", row.monitor_id)
            .where("g.public", true)
            .distinct("sp.title", "sp.slug"),
        R.knex("outage")
            .where({ monitor_id: row.monitor_id })
            .where("started_at", ">=", toSqlDateTime(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)))
            .count({ similar: "*" }),
    ]);

    const timeline = events.map((event) => ({
        id: `e${event.id}`,
        kind: event.kind,
        body: event.body ?? "",
        user: event.user_name ?? null,
        at: event.created_date,
    }));
    for (const delivery of deliveries.filter((item) => item.kind === "down" || item.kind === "up")) {
        timeline.push({
            id: `d${delivery.id}`,
            kind: delivery.status === "ok" ? "delivered" : "undelivered",
            body: delivery.error ?? "",
            channel: delivery.name,
            at: delivery.created_date,
        });
    }
    if (row.acked_at) {
        const person = await R.knex("better_auth_user").where({ id: row.acked_by }).first("name");
        timeline.push({ id: "ack", kind: "acknowledged", body: "", user: person?.name ?? null, at: row.acked_at });
    }
    timeline.sort((a, b) => (parse(a.at) || 0) - (parse(b.at) || 0));

    return {
        incident: publicOutage(row),
        evidence,
        monitor: { id: row.monitor_id, name: row.monitor_name, url: row.url, type: row.type, active: Boolean(row.active) },
        runbook: row.runbook ?? "",
        timeline,
        nearby: nearby.map(publicOutage),
        // The errors that the failed check itself caused come first
        errors: [
            ...traced.map((issue) => ({ ...issue, traced: true })),
            ...errors.filter((issue) => !traced.some((other) => other.id === issue.id)),
        ].map((issue) => ({
            id: issue.id,
            title: issue.title,
            projectName: issue.project_name,
            traced: Boolean(issue.traced),
        })),
        serverEvents: serverEvents.map((event) => ({
            id: event.id,
            serverName: event.server_name,
            kind: event.kind,
            detail: event.detail,
            log: event.log ?? null,
            at: toSqlDateTime(new Date(event.ts * 1000)),
        })),
        statusPages: pages.map((page) => ({ title: page.title, slug: page.slug })),
        similar: Number(similar),
    };
}

/**
 * @param {string} userId Author
 * @param {number|string} id Row id or incident key
 * @param {string} kind comment or postmortem
 * @param {string} text Markdown
 * @param {string} actorId Who writes it, the owner by default
 * @returns {Promise<void>}
 */
async function addOutageNote(userId, id, kind, text, actorId = userId) {
    const body = String(text ?? "").trim();
    if (!NOTE_KINDS.includes(kind)) {
        throw new Error(`kind must be one of ${NOTE_KINDS.join(", ")}`);
    }
    if (!body || body.length > MAX_NOTE) {
        throw new Error(`A note needs 1 to ${MAX_NOTE} characters`);
    }
    const row = await requireOutage(userId, id);
    await R.knex("outage_event").insert({
        outage_id: row.id,
        kind,
        body,
        user_id: actorId,
        created_date: toSqlDateTime(new Date()),
    });
}

/**
 * Drop outages that ended before the keep period.
 * @param {number} keepDays Days to keep, below 1 keeps everything
 * @returns {Promise<void>}
 */
async function clearOldOutages(keepDays) {
    if (keepDays >= 1) {
        const limit = toSqlDateTime(new Date(Date.now() - keepDays * 24 * 60 * 60 * 1000));
        const old = () => R.knex("outage").where("resolved_at", "<", limit);
        const pictured = await old().where("evidence", "like", '%"screenshot":"outage-%').pluck("id");
        await old().delete();
        await removeScreenshots(pictured);
    }
}

/**
 * Every outage that began in a period, for the Reports screen.
 * @param {string} userId Owner
 * @param {number} from Start in milliseconds
 * @param {number} to End in milliseconds
 * @returns {Promise<{outages: object[], truncated: boolean}>} Outages, newest first
 */
async function listOutagesBetween(userId, from, to) {
    if (!(from < to)) {
        throw new Error("The period must end after it starts");
    }
    const rows = await owned(userId)
        .where("o.kind", "down")
        .where("o.started_at", ">=", toSqlDateTime(new Date(from)))
        .where("o.started_at", "<", toSqlDateTime(new Date(to)))
        .orderBy("o.started_at", "desc")
        .limit(MAX_REPORT_ROWS + 1)
        .select(COLUMNS);
    return { outages: rows.slice(0, MAX_REPORT_ROWS).map(publicOutage), truncated: rows.length > MAX_REPORT_ROWS };
}

module.exports = { addOutageNote, clearOldOutages, getOutage, listOutages, listOutagesBetween, requireOutage };
