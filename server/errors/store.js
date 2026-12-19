const crypto = require("node:crypto");
const { R } = require("redbean-node");
const { toSqlDateTime } = require("../mobile/time");
const { describeIssue } = require("./grouping");
const { countEvent, series, clearOldStats } = require("./stats");

const MAX_EVENTS_PER_ISSUE = 100;
// Together with the size cap this bounds one project to about 1 GB
const MAX_EVENTS_PER_PROJECT = 5000;
const MAX_EVENT_CHARS = 200 * 1000;
const MAX_ISSUES_PER_PROJECT = 2000;
const EVENT_KEEP_DAYS = 90;

const STATUSES = ["unresolved", "resolved", "ignored"];
const SORTS = { lastSeen: "i.last_seen", firstSeen: "i.first_seen", events: "i.event_count", users: "users" };
const MAX_BULK = 200;
const TAG_VALUES_SHOWN = 5;
// Parsing events blocks the process that also runs the uptime checks, so only the newest are read for tags
const TAG_SAMPLE = 20;

/**
 * @param {object} trx Transaction or database
 * @param {number} issueId Issue
 * @param {string} kind What happened
 * @param {string} note Text that goes with it
 * @param {Date} now Time
 * @returns {Promise<void>}
 */
async function logActivity(trx, issueId, kind, note = "", now = new Date()) {
    await trx("error_activity").insert({ issue_id: issueId, kind, note, created_date: toSqlDateTime(now) });
}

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
        error_type: (event.exceptions.at(-1)?.type ?? "").slice(0, 200),
        error_value: (event.exceptions.at(-1)?.value || event.message).split("\n")[0].slice(0, 500),
        handled: event.exceptions.every((exception) => exception.handled),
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
            await logActivity(trx, id, "first_seen", event.release, now);
        } else {
            const update = { ...latest };
            if (issue.status === "resolved") {
                update.status = "unresolved";
                update.regressed = true;
                change = "regressed";
                await logActivity(trx, issue.id, "regressed", event.release, now);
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
        await countEvent(trx, issue.id, now);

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
        type: row.error_type || row.title,
        // A message has no type, its title already is the message
        value: row.error_type ? row.error_value : "",
        handled: Boolean(row.handled),
        culprit: row.culprit,
        projectPlatform: row.project_platform,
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
        "p.platform as project_platform",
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
 * @param {"lastSeen"|"firstSeen"|"events"|"users"} filter.sort Order, largest or newest first
 * @param {"24h"|"14d"} filter.trend Span of the little chart of each issue
 * @returns {Promise<object[]>} At most 200 issues
 */
async function listIssues(
    userId,
    { status = "unresolved", projectId, monitorId, environment, search = "", hours, sort, trend = "24h" } = {}
) {
    const query = issueQuery(userId)
        .orderBy(SORTS[sort] ?? SORTS.lastSeen, "desc")
        .orderBy("i.id", "desc")
        .limit(MAX_BULK);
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
    const issues = (await query).map(publicIssue);
    const [buckets, width] = trend === "14d" ? [14, 24] : [24, 1];
    const trends = await series(
        issues.map((issue) => issue.id),
        "issue",
        buckets,
        width
    );
    return issues.map((issue) => ({ ...issue, trend: trends.get(issue.id) }));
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
 * @param {object[]} events Stored events
 * @returns {{key: string, values: {value: string, count: number}[], total: number}[]} How often each tag value occurs
 */
function tagSummary(events) {
    const tags = new Map();
    for (const event of events) {
        const all = {
            ...event.tags,
            environment: event.environment,
            release: event.release,
            transaction: event.transaction,
            url: event.request?.url,
        };
        for (const [key, value] of Object.entries(all)) {
            if (value) {
                const values = tags.get(key) ?? new Map();
                values.set(String(value), (values.get(String(value)) ?? 0) + 1);
                tags.set(key, values);
            }
        }
    }
    return [...tags].map(([key, values]) => ({
        key,
        total: [...values.values()].reduce((sum, count) => sum + count, 0),
        values: [...values]
            .sort((a, b) => b[1] - a[1])
            .slice(0, TAG_VALUES_SHOWN)
            .map(([value, count]) => ({ value, count })),
    }));
}

/**
 * @param {string} userId Owner
 * @param {number} issueId Issue
 * @param {?number} eventRowId Which stored event to show, the newest when empty
 * @returns {Promise<object>} The issue, one event, its neighbours, charts, tags and activity
 */
async function getIssue(userId, issueId, eventRowId = null) {
    const issue = publicIssue(await requireIssue(userId, issueId));
    const events = () => R.knex("error_event").where({ issue_id: issue.id });
    const row = eventRowId
        ? await events()
              .andWhere("id", Number(eventRowId) || 0)
              .first()
        : await events().orderBy("id", "desc").first();

    const daily = await series([issue.id], "issue", 30, 24);
    const activity = await R.knex("error_activity").where({ issue_id: issue.id }).orderBy("id", "desc").limit(100);
    const stored = await events().orderBy("id", "desc").limit(TAG_SAMPLE).select("data");
    const result = {
        issue,
        daily: daily.get(issue.id),
        activity: activity.map((entry) => ({
            id: entry.id,
            kind: entry.kind,
            note: entry.note,
            time: entry.created_date,
        })),
        tags: tagSummary(stored.map((item) => JSON.parse(item.data))),
        event: null,
        firstId: null,
        olderId: null,
        newerId: null,
        latestId: null,
    };
    if (!row) {
        return result;
    }
    const older = await events().andWhere("id", "<", row.id).orderBy("id", "desc").first("id");
    const newer = await events().andWhere("id", ">", row.id).orderBy("id", "asc").first("id");
    const first = await events().orderBy("id", "asc").first("id");
    const latest = await events().orderBy("id", "desc").first("id");
    return {
        ...result,
        event: { ...JSON.parse(row.data), receivedAt: row.received_at },
        firstId: older ? first.id : null,
        olderId: older?.id ?? null,
        newerId: newer?.id ?? null,
        latestId: newer ? latest.id : null,
    };
}

/**
 * Change the state of several issues, or delete them. All must belong to the user.
 * @param {string} userId Owner
 * @param {number[]} issueIds Issues
 * @param {"unresolved"|"resolved"|"ignored"|"delete"} action What to do
 * @returns {Promise<void>}
 */
async function updateIssues(userId, issueIds, action) {
    if (action !== "delete" && !STATUSES.includes(action)) {
        throw new Error(`action must be delete or one of ${STATUSES.join(", ")}`);
    }
    const wanted = [...new Set((Array.isArray(issueIds) ? issueIds : []).map(Number))].slice(0, MAX_BULK);
    const owned = await ownedIssues(userId).whereIn("i.id", wanted).select("i.id");
    if (owned.length === 0 || owned.length !== wanted.length) {
        throw new Error("Issue not found");
    }
    if (action === "delete") {
        await R.knex("error_issue").whereIn("id", wanted).delete();
        return;
    }
    await R.knex.transaction(async (trx) => {
        await trx("error_issue").whereIn("id", wanted).update({ status: action, regressed: false });
        for (const id of wanted) {
            await logActivity(trx, id, action);
        }
    });
}

/**
 * @param {string} userId Owner
 * @param {number} issueId Issue
 * @param {string} text Note
 * @returns {Promise<void>}
 */
async function addNote(userId, issueId, text) {
    const note = String(text ?? "").trim();
    if (!note || note.length > 2000) {
        throw new Error("A note needs 1 to 2000 characters");
    }
    const issue = await requireIssue(userId, issueId);
    await logActivity(R.knex, issue.id, "note", note);
}

/**
 * Retention: old events go, issue totals stay until the issue itself has been quiet for the whole keep period.
 * @param {number} keepDays Keep period of Status Board, below 1 keeps issues forever. Events still expire.
 * @param {Date} now Current time
 * @returns {Promise<void>}
 */
async function clearOldErrors(keepDays, now = new Date()) {
    await clearOldStats(EVENT_KEEP_DAYS, now);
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
    updateIssues,
    addNote,
    logActivity,
    requireIssue,
    clearOldErrors,
};
