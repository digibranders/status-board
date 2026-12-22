const { R } = require("redbean-node");
const { toSqlDateTime } = require("../mobile/time");
const { scrubText } = require("./normalize");

const KEEP_DAYS = 90;
const MAX_PER_PROJECT = 1000;

/**
 * Store what a user wrote in the feedback form of the Sentry SDK. It is personal data: only the fields shown on the
 * issue are kept, and only for 90 days.
 * @param {number} projectId Project
 * @param {object} raw Payload of a `feedback` item
 * @param {Date} now Time
 * @returns {Promise<boolean>} True when it was stored
 */
async function recordFeedback(projectId, raw, now = new Date()) {
    const input = raw?.contexts?.feedback;
    const text = (value, length) => (typeof value === "string" ? value.trim().slice(0, length) : "");
    const message = text(input?.message, 4000);
    if (!message) {
        return false;
    }
    const [{ total }] = await R.knex("error_feedback").where({ project_id: projectId }).count({ total: "*" });
    if (Number(total) >= MAX_PER_PROJECT) {
        return false;
    }
    const eventId = text(input.associated_event_id, 36).replaceAll("-", "");
    const event = eventId
        ? await R.knex("error_event").where({ project_id: projectId, event_id: eventId }).first("issue_id")
        : null;
    await R.knex("error_feedback").insert({
        project_id: projectId,
        issue_id: event?.issue_id ?? null,
        name: text(input.name, 100),
        email: text(input.contact_email, 200),
        message: scrubText(message),
        url: scrubText(text(input.url, 500)),
        created_date: toSqlDateTime(now),
    });
    return true;
}

/**
 * @param {string} userId Owner
 * @param {object} filter Filter
 * @param {number} filter.issueId Only feedback on this issue
 * @returns {Promise<object[]>} Newest first, at most 100
 */
async function listFeedback(userId, { issueId } = {}) {
    const query = R.knex("error_feedback as f")
        .join("error_project as p", "p.id", "f.project_id")
        .where("p.user_id", userId)
        .orderBy("f.id", "desc")
        .limit(100)
        .select("f.*", "p.name as project_name");
    if (issueId) {
        query.where("f.issue_id", Number(issueId));
    }
    return (await query).map((row) => ({
        id: row.id,
        issueId: row.issue_id,
        projectName: row.project_name,
        name: row.name,
        email: row.email,
        message: row.message,
        url: row.url,
        time: row.created_date,
    }));
}

/**
 * @param {Date} now Time
 * @returns {Promise<void>}
 */
async function clearOldFeedback(now = new Date()) {
    const limit = toSqlDateTime(new Date(now.getTime() - KEEP_DAYS * 24 * 60 * 60 * 1000));
    await R.knex("error_feedback").where("created_date", "<", limit).delete();
}

module.exports = { clearOldFeedback, listFeedback, recordFeedback };
