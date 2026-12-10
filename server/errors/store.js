const crypto = require("node:crypto");
const { R } = require("redbean-node");
const { toSqlDateTime } = require("../mobile/time");
const { describeIssue } = require("./grouping");

const MAX_EVENTS_PER_ISSUE = 100;
// Together with the size cap this bounds one project to about 1 GB
const MAX_EVENTS_PER_PROJECT = 5000;
const MAX_EVENT_CHARS = 200 * 1000;
const MAX_ISSUES_PER_PROJECT = 2000;
const EVENT_KEEP_DAYS = 90;

const STATUSES = ["unresolved", "resolved", "ignored"];

/**
 * @param {object} user User block of an event
 * @returns {?string} Stable hash of who was affected, or null when the event names nobody
 */
function userHashOf(user) {
    const identity = user?.id || user?.email || user?.username || user?.ip_address;
    if (!identity || identity === "{{auto}}") {
        return null;
    }
    return crypto.createHash("sha256").update(String(identity)).digest("hex").slice(0, 32);
}

/**
 * @param {object} event Normalised event
 * @returns {string} The event as stored, without its bulkiest parts when it is very large
 */
function serialize(event) {
    const full = JSON.stringify(event);
    if (full.length <= MAX_EVENT_CHARS) {
        return full;
    }
    const exceptions = event.exceptions.map((exception) => ({
        ...exception,
        frames: exception.frames.map((frame) => ({ ...frame, vars: undefined, pre_context: [], post_context: [] })),
    }));
    const smaller = { ...event, exceptions, breadcrumbs: [], extra: {}, contexts: {}, request: null };
    return JSON.stringify(smaller);
}

/**
 * @param {object} trx Transaction
 * @param {number} projectId Project
 * @returns {Promise<boolean>} True when a new issue may be opened, after dropping the least useful one if full
 */
async function makeRoom(trx, projectId) {
    const [{ total }] = await trx("error_issue").where({ project_id: projectId }).count({ total: "*" });
    if (Number(total) < MAX_ISSUES_PER_PROJECT) {
        return true;
    }
    // A flood of unique junk must not stop real errors from opening issues
    const stale = await trx("error_issue")
        .where({ project_id: projectId })
        .andWhere((where) => where.where("event_count", 1).orWhereNot("status", "unresolved"))
        .orderBy("last_seen")
        .first("id");
    if (!stale) {
        return false;
    }
    await trx("error_issue").where({ id: stale.id }).delete();
    return true;
}

/**
 * @param {object} trx Transaction
 * @param {object} query Events to trim, newest are kept
 * @param {number} keep How many to keep
 * @returns {Promise<void>}
 */
async function trim(trx, query, keep) {
    const oldestKept = await trx("error_event")
        .where(query)
        .orderBy("id", "desc")
        .offset(keep - 1)
        .first("id");
    if (oldestKept) {
        await trx("error_event").where(query).andWhere("id", "<", oldestKept.id).delete();
    }
}

/**
 * Add one normalised event to its issue, creating the issue when this is the first of its kind. All or nothing.
 * Callers must not run this concurrently for the same project, see server/errors/ingest.js.
 * @param {number} projectId Project that received the event
 * @param {object} event Normalised event
 * @param {Date} now Time of arrival
 * @returns {Promise<?{issueId: number, title: string, culprit: string, change: ?("new"|"regressed")}>} The issue, or
 * null when the project already holds too many busy issues to open another
 */
async function recordEvent(projectId, event, now = new Date()) {
    const { fingerprint, title, culprit } = describeIssue(event);
    const time = toSqlDateTime(now);
    const latest = {
        title,
        culprit,
        level: event.level,
        platform: event.platform,
        environment: event.environment,
        last_release: event.release,
        last_seen: time,
    };

    return R.knex.transaction(async (trx) => {
        let issue = await trx("error_issue").where({ project_id: projectId, fingerprint }).first();
        let change = null;

        if (!issue) {
            if (!(await makeRoom(trx, projectId))) {
                return null;
            }
            const [id] = await trx("error_issue").insert({
                ...latest,
                project_id: projectId,
                fingerprint,
                first_release: event.release,
                first_seen: time,
                event_count: 1,
            });
            issue = { id };
            change = "new";
        } else {
            const update = { ...latest };
            if (issue.status === "resolved") {
                update.status = "unresolved";
                update.regressed = true;
                change = "regressed";
            }
            await trx("error_issue").where({ id: issue.id }).update(update).increment("event_count", 1);
        }

        await trx("error_event").insert({
            issue_id: issue.id,
            project_id: projectId,
            event_id: event.eventId,
            data: serialize(event),
            received_at: time,
        });
        await trim(trx, { issue_id: issue.id }, MAX_EVENTS_PER_ISSUE);
        await trim(trx, { project_id: projectId }, MAX_EVENTS_PER_PROJECT);

        const userHash = userHashOf(event.user);
        if (userHash) {
            await trx("error_issue_user")
                .insert({ issue_id: issue.id, user_hash: userHash })
                .onConflict(["issue_id", "user_hash"])
                .ignore();
        }

        return { issueId: issue.id, title, culprit, change };
    });
}

/**
 * @param {string} userId Owner
 * @returns {object} Query over the issues of the user's projects
 */
function ownedIssues(userId) {
    return R.knex("error_issue as i").join("error_project as p", "p.id", "i.project_id").where("p.user_id", userId);
}

/**
 * @param {object} row Joined issue row
 * @returns {object} Issue as the web app shows it
 */
function publicIssue(row) {
    return {
        id: row.id,
        projectId: row.project_id,
        projectName: row.project_name,
        title: row.title,
        culprit: row.culprit,
        level: row.level,
        platform: row.platform,
        environment: row.environment,
        status: row.status,
        regressed: Boolean(row.regressed),
        count: Number(row.event_count),
        users: Number(row.users ?? 0),
        firstSeen: row.first_seen,
        lastSeen: row.last_seen,
        firstRelease: row.first_release,
        lastRelease: row.last_release,
    };
}

/**
 * @param {string} userId Owner
 * @returns {object} Query that returns issues with their project name and user count
 */
function issueQuery(userId) {
    return ownedIssues(userId).select(
        "i.*",
        "p.name as project_name",
        R.knex.raw("(SELECT COUNT(*) FROM error_issue_user u WHERE u.issue_id = i.id) AS users")
    );
}

/**
 * @param {string} userId Owner
 * @param {object} filter Filter
 * @param {"unresolved"|"resolved"|"ignored"|"all"} filter.status State to show
 * @param {?number} filter.projectId Only this project
 * @param {?number} filter.monitorId Only projects linked to this monitor
 * @param {?string} filter.environment Only this environment
 * @param {string} filter.search Text in the title or location
 * @param {?number} filter.hours Only issues seen in the last this many hours
 * @returns {Promise<object[]>} Newest first, at most 200
 */
async function listIssues(
    userId,
    { status = "unresolved", projectId, monitorId, environment, search = "", hours } = {}
) {
    const query = issueQuery(userId).orderBy("i.last_seen", "desc").limit(200);
    if (STATUSES.includes(status)) {
        query.where("i.status", status);
    }
    if (projectId) {
        query.where("i.project_id", Number(projectId));
    }
    if (monitorId) {
        query.where("p.monitor_id", Number(monitorId));
    }
    if (environment) {
        query.where("i.environment", String(environment));
    }
    if (hours) {
        query.where("i.last_seen", ">=", toSqlDateTime(new Date(Date.now() - Number(hours) * 60 * 60 * 1000)));
    }
    const needle = String(search).trim().slice(0, 200);
    if (needle) {
        // "!" as the escape character: a backslash means different things to SQLite and MariaDB
        const like = `%${needle.replace(/[!%_]/g, "!$&")}%`;
        query.where((where) =>
            where.whereRaw("i.title LIKE ? ESCAPE '!'", [like]).orWhereRaw("i.culprit LIKE ? ESCAPE '!'", [like])
        );
    }
    return (await query).map(publicIssue);
}

/**
 * @param {string} userId Owner
 * @returns {Promise<string[]>} Environment names seen in the user's issues
 */
async function listEnvironments(userId) {
    const rows = await ownedIssues(userId)
        .whereNot("i.environment", "")
        .distinct("i.environment")
        .orderBy("i.environment");
    return rows.map((row) => row.environment);
}

/**
 * @param {string} userId Owner
 * @param {number} issueId Issue
 * @returns {Promise<object>} The issue row
 * @throws {Error} When it does not exist or belongs to someone else
 */
async function requireIssue(userId, issueId) {
    const row = await issueQuery(userId)
        .where("i.id", Number(issueId) || 0)
        .first();
    if (!row) {
        throw new Error("Issue not found");
    }
    return row;
}

/**
 * @param {string} userId Owner
 * @param {number} issueId Issue
 * @param {?number} eventRowId Which stored event to show, the newest when empty
 * @returns {Promise<{issue: object, event: ?object, olderId: ?number, newerId: ?number}>} Issue with one event
 */
async function getIssue(userId, issueId, eventRowId = null) {
    const issue = publicIssue(await requireIssue(userId, issueId));
    const events = () => R.knex("error_event").where({ issue_id: issue.id });
    const row = eventRowId
        ? await events()
              .andWhere("id", Number(eventRowId) || 0)
              .first()
        : await events().orderBy("id", "desc").first();
    if (!row) {
        return { issue, event: null, olderId: null, newerId: null };
    }
    const older = await events().andWhere("id", "<", row.id).orderBy("id", "desc").first("id");
    const newer = await events().andWhere("id", ">", row.id).orderBy("id", "asc").first("id");
    return {
        issue,
        event: { ...JSON.parse(row.data), receivedAt: row.received_at },
        olderId: older?.id ?? null,
        newerId: newer?.id ?? null,
    };
}

/**
 * @param {string} userId Owner
 * @param {number} issueId Issue
 * @param {string} status New state
 * @returns {Promise<void>}
 */
async function setIssueStatus(userId, issueId, status) {
    if (!STATUSES.includes(status)) {
        throw new Error(`status must be one of ${STATUSES.join(", ")}`);
    }
    const issue = await requireIssue(userId, issueId);
    await R.knex("error_issue").where({ id: issue.id }).update({ status, regressed: false });
}

/**
 * @param {string} userId Owner
 * @param {number} issueId Issue
 * @returns {Promise<void>}
 */
async function deleteIssue(userId, issueId) {
    const issue = await requireIssue(userId, issueId);
    await R.knex("error_issue").where({ id: issue.id }).delete();
}

/**
 * Retention: old events go, issue totals stay until the issue itself has been quiet for the whole keep period.
 * @param {number} keepDays Keep period of Status Board, below 1 keeps issues forever. Events still expire.
 * @param {Date} now Current time
 * @returns {Promise<void>}
 */
async function clearOldErrors(keepDays, now = new Date()) {
    const before = (days) => toSqlDateTime(new Date(now.getTime() - days * 24 * 60 * 60 * 1000));
    const eventDays = keepDays < 1 ? EVENT_KEEP_DAYS : Math.min(keepDays, EVENT_KEEP_DAYS);
    await R.knex("error_event").where("received_at", "<", before(eventDays)).delete();
    if (keepDays >= 1) {
        await R.knex("error_issue").where("last_seen", "<", before(keepDays)).delete();
    }
}

module.exports = {
    recordEvent,
    listIssues,
    listEnvironments,
    getIssue,
    setIssueStatus,
    deleteIssue,
    clearOldErrors,
};
