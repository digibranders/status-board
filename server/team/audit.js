const { R } = require("redbean-node");
const { toSqlDateTime } = require("../mobile/time");

const PAGE = 50;
const KEEP_DAYS = 365;
// Their first argument is the address of a page. Any other text could be a password or a key, so it is left out.
const SLUG_EVENTS = new Set([
    "addStatusPage",
    "saveStatusPage",
    "deleteStatusPage",
    "postIncident",
    "editIncident",
    "deleteIncident",
    "resolveIncident",
    "unpinIncident",
]);

/**
 * What an action was about, without anything that could be secret.
 * @param {string} event Event name
 * @param {unknown[]} args Its arguments
 * @returns {string} Name or number, or an empty text
 */
function describeTarget(event, args) {
    const [first] = args;
    if (Number.isInteger(first)) {
        const name = args.slice(1).find((arg) => typeof arg?.name === "string")?.name;
        return (name ? `${name} (#${first})` : `#${first}`).slice(0, 255);
    }
    if (Array.isArray(first)) {
        const ids = first.filter(Number.isInteger);
        return ids.length > 0 ? `#${ids.join(", #")}`.slice(0, 255) : `${first.length} items`;
    }
    if (first && typeof first === "object") {
        const name = first.name ?? first.title ?? first.username;
        const id = Number.isInteger(first.id) ? `#${first.id}` : "";
        return (typeof name === "string" && name ? `${name}${id ? ` (${id})` : ""}` : id).slice(0, 255);
    }
    return SLUG_EVENTS.has(event) && typeof first === "string" ? first.slice(0, 255) : "";
}

/**
 * @param {{ownerId: string, accountId: string}} access Who did it
 * @param {string} actorName Their name
 * @param {string} event Event name
 * @param {unknown[]} args Its arguments
 * @returns {Promise<void>}
 */
async function writeAudit(access, actorName, event, args) {
    await R.knex("audit_log").insert({
        owner_id: access.ownerId,
        actor_id: access.accountId,
        actor_name: String(actorName ?? "").slice(0, 255),
        action: event.slice(0, 50),
        target: describeTarget(event, args),
        created_date: toSqlDateTime(new Date()),
    });
}

/**
 * @param {string} ownerId Owner
 * @param {?number} before Only entries older than this id
 * @returns {Promise<{entries: object[], nextBefore: ?number}>} Newest first
 */
async function listAudit(ownerId, before = null) {
    const query = R.knex("audit_log").where({ owner_id: ownerId }).orderBy("id", "desc").limit(PAGE + 1);
    if (before) {
        query.where("id", "<", Number(before) || 0);
    }
    const rows = await query;
    const shown = rows.slice(0, PAGE);
    return {
        entries: shown.map((row) => ({
            id: row.id,
            actor: row.actor_name,
            action: row.action,
            target: row.target,
            at: row.created_date,
        })),
        nextBefore: rows.length > PAGE ? shown.at(-1).id : null,
    };
}

/**
 * @returns {Promise<void>}
 */
async function clearOldAudit() {
    const before = toSqlDateTime(new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000));
    await R.knex("audit_log").where("created_date", "<", before).delete();
}

module.exports = { clearOldAudit, describeTarget, listAudit, writeAudit };
