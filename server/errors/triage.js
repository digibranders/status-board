const { R } = require("redbean-node");
const { toSqlDateTime } = require("../mobile/time");
const { hourOf } = require("./stats");

const PRIORITIES = ["high", "medium", "low"];
const ESCALATE_MIN_EVENTS = 20;
const ESCALATE_FACTOR = 5;
const BASELINE_HOURS = 7 * 24;

/**
 * @param {string} level Event level
 * @returns {"high"|"medium"|"low"} Priority a new issue starts with
 */
function priorityOf(level) {
    return level === "fatal" ? "high" : level === "error" ? "medium" : "low";
}

/**
 * Compare this hour with the usual rate of the same issue. An issue younger than a day has no usual rate yet.
 * @param {object} trx Transaction, after the event was counted
 * @param {object} issue Issue row
 * @param {Date} now Time
 * @returns {Promise<boolean>} True while the issue happens far more often than usual
 */
async function isEscalating(trx, issue, now) {
    const hour = hourOf(now);
    const age = hour - hourOf(new Date(`${issue.first_seen.replace(" ", "T")}Z`));
    if (age < 24) {
        return false;
    }
    const rows = await trx("error_stat")
        .where({ issue_id: issue.id })
        .where("hour", ">=", hour - BASELINE_HOURS)
        .select("hour", "events");
    const current = Number(rows.find((row) => row.hour === hour)?.events ?? 0);
    const before = rows.filter((row) => row.hour !== hour).reduce((sum, row) => sum + Number(row.events), 0);
    const usual = before / Math.min(age, BASELINE_HOURS);
    // Once raised it stays raised until the rate has clearly dropped, so it does not flip at the edge
    const factor = issue.escalating ? ESCALATE_FACTOR / 2 : ESCALATE_FACTOR;
    const least = issue.escalating ? ESCALATE_MIN_EVENTS / 2 : ESCALATE_MIN_EVENTS;
    return current >= least && current >= usual * factor;
}

/**
 * An issue resolved "in the next release" may still happen in the versions that were already out.
 * @param {object} trx Transaction
 * @param {object} issue Issue row
 * @param {string} release Release of the event
 * @returns {Promise<boolean>} True when the event comes from a version without the fix
 */
async function isBeforeFix(trx, issue, release) {
    if (issue.status !== "resolved" || !issue.resolved_release) {
        return false;
    }
    if (!release || release === issue.resolved_release) {
        return true;
    }
    const rows = await trx("error_release")
        .where({ project_id: issue.project_id })
        .whereIn("version", [release, issue.resolved_release])
        .select("id", "version");
    const known = rows.find((row) => row.version === release);
    const last = rows.find((row) => row.version === issue.resolved_release);
    return Boolean(known && last && known.id <= last.id);
}

/**
 * Decide what another event does to an issue.
 * @param {object} issue Issue row before this event
 * @param {object} state What is known about the event
 * @param {boolean} state.escalating Is the issue escalating now?
 * @param {boolean} state.beforeFix Does the event come from a version without the fix?
 * @param {Date} now Time
 * @returns {?("regressed"|"escalating"|"woken")} What changed, or null
 */
function changeOf(issue, { escalating, beforeFix }, now) {
    if (issue.status === "resolved") {
        return beforeFix ? null : "regressed";
    }
    const rising = escalating && !issue.escalating;
    if (issue.status === "ignored") {
        if (issue.ignore_until && issue.ignore_until <= toSqlDateTime(now)) {
            return "woken";
        }
        if (issue.ignore_at_count && issue.event_count + 1 >= issue.ignore_at_count) {
            return "woken";
        }
        return issue.ignore_until_escalating && rising ? "escalating" : null;
    }
    return rising ? "escalating" : null;
}

/**
 * Columns that end every "until" of an issue.
 * @returns {object} Columns
 */
function clearedConditions() {
    return { ignore_until: null, ignore_at_count: null, ignore_until_escalating: false, resolved_release: null };
}

/**
 * Columns for ignoring an issue until something happens.
 * @param {object} issue Issue row
 * @param {object} until Condition
 * @param {number} until.hours Until this many hours from now
 * @param {number} until.events Until this many more events
 * @param {boolean} until.escalating Until it escalates
 * @param {Date} now Time
 * @returns {object} Columns
 * @throws {Error} When a number is out of range
 */
function ignoreColumns(issue, { hours, events, escalating } = {}, now = new Date()) {
    const columns = { ...clearedConditions(), status: "ignored", ignore_until_escalating: Boolean(escalating) };
    if (hours !== undefined) {
        if (!Number.isInteger(hours) || hours < 1 || hours > 24 * 365) {
            throw new Error("hours must be a whole number from 1 to 8760");
        }
        columns.ignore_until = toSqlDateTime(new Date(now.getTime() + hours * 60 * 60 * 1000));
    }
    if (events !== undefined) {
        if (!Number.isInteger(events) || events < 1 || events > 1000000) {
            throw new Error("events must be a whole number from 1 to 1000000");
        }
        columns.ignore_at_count = Number(issue.event_count) + events;
    }
    return columns;
}

/**
 * Note that a release exists.
 * @param {object} trx Transaction or database
 * @param {number} projectId Project
 * @param {string} version Release name
 * @param {object} options Options
 * @param {Date} options.now Time
 * @param {boolean} options.deployed Was it deployed just now?
 * @param {string} options.commit Commit it was built from
 * @returns {Promise<void>}
 */
async function recordRelease(trx, projectId, version, { now = new Date(), deployed = false, commit = "" } = {}) {
    if (!version) {
        return;
    }
    const time = toSqlDateTime(now);
    const extra = { ...(deployed && { deployed_at: time }), ...(commit && { commit_sha: commit }) };
    const insert = trx("error_release")
        .insert({ project_id: projectId, version, first_seen: time, ...extra })
        .onConflict(["project_id", "version"]);
    await (Object.keys(extra).length > 0 ? insert.merge(extra) : insert.ignore());
}

/**
 * @param {string} userId Owner
 * @param {number} projectId Only this project, 0 for all
 * @returns {Promise<object[]>} The newest 100 releases with how many issues each brought
 */
async function listReleases(userId, projectId = 0) {
    const query = R.knex("error_release as r")
        .join("error_project as p", "p.id", "r.project_id")
        .where("p.user_id", userId)
        .orderBy("r.first_seen", "desc")
        .orderBy("r.id", "desc")
        .limit(100)
        .select(
            "r.*",
            "p.name as project_name",
            "p.github_repo",
            R.knex.raw(
                "(SELECT COUNT(*) FROM error_issue i WHERE i.project_id = r.project_id AND i.first_release = r.version) AS new_issues"
            ),
            R.knex.raw(
                "(SELECT COUNT(*) FROM error_issue i WHERE i.project_id = r.project_id AND i.last_release = r.version AND i.status = 'unresolved') AS open_issues"
            )
        );
    if (projectId) {
        query.where("r.project_id", Number(projectId));
    }
    return (await query).map((row) => ({
        id: row.id,
        projectId: row.project_id,
        projectName: row.project_name,
        version: row.version,
        commit: row.commit_sha,
        commitUrl: row.commit_sha && row.github_repo ? `https://github.com/${row.github_repo}/commit/${row.commit_sha}` : "",
        firstSeen: row.first_seen,
        deployedAt: row.deployed_at,
        newIssues: Number(row.new_issues),
        openIssues: Number(row.open_issues),
    }));
}

module.exports = {
    PRIORITIES,
    changeOf,
    clearedConditions,
    ignoreColumns,
    isBeforeFix,
    isEscalating,
    listReleases,
    priorityOf,
    recordRelease,
};
