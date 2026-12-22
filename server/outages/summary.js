const { R } = require("redbean-node");
const { incidentMarkdown } = require("../../src/util-incident-report");
const { Settings } = require("../settings");
const { toSqlDateTime } = require("../mobile/time");
const { getOutage, requireOutage } = require("./queries");

const MAX_SUMMARY = 4000;
// A session that never answers must not block the button for good
const WAIT_MS = 10 * 60 * 1000;
const KINDS = ["ai_asked", "ai_summary"];

/**
 * @param {string} userId Owner
 * @returns {Promise<object>} Config of the first active auto-fix channel
 * @throws {Error} When there is none
 */
async function agentChannel(userId) {
    const rows = await R.knex("notification").where({ user_id: userId, active: true }).orderBy("id").select("config");
    const channel = rows.map((row) => JSON.parse(row.config || "{}")).find(({ type }) => type === "aiAgentAutofix");
    if (!channel) {
        throw new Error("Add an active AI Agent Auto-Fix channel in Settings, Notifications first");
    }
    return channel;
}

/**
 * @param {?string} address Address of a monitor
 * @returns {string} The same without login, query and fragment, which can hold secrets
 */
function safeAddress(address) {
    if (!URL.canParse(address ?? "")) {
        return "";
    }
    const { protocol, host, pathname } = new URL(address);
    return `${protocol}//${host}${pathname}`;
}

/**
 * Send an incident to the cloud agent that also handles auto-fix. Its answer arrives later through reportSummary.
 * @param {string} userId Owner
 * @param {number|string} id Row id or incident key
 * @param {string} actorId Who asked
 * @returns {Promise<void>}
 * @throws {Error} When an answer is still awaited, or the agent cannot be reached
 */
async function requestSummary(userId, id, actorId = userId) {
    const row = await requireOutage(userId, id);
    const channel = await agentChannel(userId);
    const detail = await getOutage(userId, row.id);
    detail.monitor.url = safeAddress(detail.monitor.url);

    const now = new Date();
    const eventId = await R.knex.transaction(async (trx) => {
        const last = await trx("outage_event").where({ outage_id: row.id }).whereIn("kind", KINDS).orderBy("id", "desc").first();
        if (last?.kind === "ai_asked" && last.created_date > toSqlDateTime(new Date(now.getTime() - WAIT_MS))) {
            throw new Error("A summary is on its way. It can take a few minutes.");
        }
        const event = { outage_id: row.id, kind: "ai_asked", body: "", user_id: actorId, created_date: toSqlDateTime(now) };
        const [inserted] = await trx("outage_event").insert(event);
        return inserted;
    });

    try {
        const { Notification } = require("../notification");
        const { sessionUrl } = await Notification.providerList.aiAgentAutofix.askForSummary(channel, {
            incidentKey: row.outage_key,
            title: row.monitor_name,
            statusboardUrl: String((await Settings.get("primaryBaseURL")) || "").replace(/\/+$/, ""),
            report: incidentMarkdown(detail),
        });
        await R.knex("outage_event").where({ id: eventId }).update({ body: sessionUrl ?? "" });
    } catch (e) {
        await R.knex("outage_event").where({ id: eventId }).delete();
        throw e;
    }
}

/**
 * Store the answer of the agent on the timeline. One answer is accepted for each request.
 * @param {string} userId Owner
 * @param {number|string} id Row id or incident key
 * @param {string} text Answer
 * @returns {Promise<{ok: boolean, incidentKey: string}>} Result
 * @throws {Error} When nobody asked, or the text has a wrong length
 */
async function reportSummary(userId, id, text) {
    const body = String(text ?? "").trim();
    if (!body || body.length > MAX_SUMMARY) {
        throw new Error(`Invalid summary, expected 1 to ${MAX_SUMMARY} characters`);
    }
    const row = await requireOutage(userId, id);
    await R.knex.transaction(async (trx) => {
        const last = await trx("outage_event").where({ outage_id: row.id }).whereIn("kind", KINDS).orderBy("id", "desc").first();
        if (last?.kind !== "ai_asked") {
            throw new Error("Invalid request, no summary was asked for this incident");
        }
        await trx("outage_event").insert({ outage_id: row.id, kind: "ai_summary", body, created_date: toSqlDateTime(new Date()) });
    });
    require("./index").tellBrowsers(userId);
    return { ok: true, incidentKey: row.outage_key };
}

module.exports = { MAX_SUMMARY, reportSummary, requestSummary };
