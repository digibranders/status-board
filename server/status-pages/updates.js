const { R } = require("redbean-node");
const { toSqlDateTime } = require("../mobile/time");
const apicache = require("../modules/apicache");
const { notifySubscribers } = require("./subscribers");

const STATES = ["investigating", "identified", "monitoring", "resolved"];
const LABELS = {
    investigating: "Investigating",
    identified: "Identified",
    monitoring: "Monitoring",
    resolved: "Resolved",
};
const MAX_BODY = 10000;

/**
 * @param {unknown} state State from a client
 * @returns {string} The state, or an error
 * @throws {Error} When it is not one
 */
function cleanState(state) {
    if (!STATES.includes(state)) {
        throw new Error(`state must be one of ${STATES.join(", ")}`);
    }
    return state;
}

/**
 * Add the thread to incidents that are about to be shown.
 * @param {object[]} incidents Public incidents
 * @returns {Promise<object[]>} The same with `updates`, oldest first
 */
async function withUpdates(incidents) {
    const rows = await R.knex("incident_update")
        .whereIn(
            "incident_id",
            incidents.map((incident) => incident.id)
        )
        .orderBy("id");
    return incidents.map((incident) => ({
        ...incident,
        updates: rows
            .filter((row) => row.incident_id === incident.id)
            .map((row) => ({ id: row.id, state: row.state, body: row.body, createdDate: row.created_date })),
    }));
}

/**
 * Something new is on a status page: show it at once and tell subscribers. Emails go out in the background.
 * @param {number} pageId Status page
 * @param {string} title Title of the incident
 * @param {string} state State, or empty
 * @param {string} body Text, Markdown
 * @returns {void}
 */
function announce(pageId, title, state, body) {
    apicache.clear();
    notifySubscribers(pageId, title, [LABELS[state], body].filter(Boolean).join("\n\n"));
}

/**
 * Add an update to the thread of an incident.
 * @param {number} pageId Status page
 * @param {number} incidentId Incident
 * @param {{state: string, body: string}} update Update
 * @returns {Promise<object>} The incident with its thread
 */
async function postUpdate(pageId, incidentId, { state, body }) {
    const text = String(body ?? "").trim();
    cleanState(state);
    if (!text || text.length > MAX_BODY) {
        throw new Error(`An update needs 1 to ${MAX_BODY} characters`);
    }
    const bean = await R.findOne("incident", " id = ? AND status_page_id = ? ", [incidentId, pageId]);
    if (!bean) {
        throw new Error("Incident not found");
    }
    const now = toSqlDateTime(new Date());
    await R.knex("incident_update").insert({ incident_id: bean.id, state, body: text, created_date: now });
    if (state === "resolved") {
        await bean.resolve();
    } else {
        bean.state = state;
        bean.active = true;
        bean.pin = true;
        bean.last_updated_date = now;
        await R.store(bean);
    }
    announce(pageId, bean.title, state, text);
    return (await withUpdates([bean.toPublicJSON()]))[0];
}

module.exports = { STATES, announce, cleanState, postUpdate, withUpdates };
