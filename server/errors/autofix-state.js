const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { logActivity, requireIssue } = require("./store");
const { defuse, sendToChannels } = require("./alerts");

const NOTE_MAX = 2000;
const SUMMARY_MAX = 1500;
// Segments start with a letter, digit or underscore, so ".." and "." cannot form a path
const PR_URL = /^https:\/\/github\.com\/(\w[\w.-]*\/\w[\w.-]*)\/pull\/\d+$/;

/**
 * @param {?string} json A notification row's config
 * @returns {?object} The parsed config, or null when it is not valid JSON
 */
function parseConfig(json) {
    try {
        return JSON.parse(json);
    } catch (_) {
        return null;
    }
}

/**
 * Reserves the one auto-fix dispatch an issue gets until it is resolved.
 * The newest activity (by id, since timestamps can tie) of kind autofix or resolved decides.
 * @param {number} issueId Issue
 * @param {object} options Options
 * @param {boolean} options.force Claim even when a dispatch is already waiting (manual dispatch)
 * @returns {Promise<?number>} Id of the new autofix activity, or null when one is already waiting
 */
async function claimAutofix(issueId, { force = false } = {}) {
    // Read-then-insert is race-safe only because SQLite serialises write transactions; MariaDB would need a lock or a unique constraint
    return R.knex.transaction(async (trx) => {
        if (!force) {
            const latest = await trx("error_activity")
                .where({ issue_id: issueId })
                .whereIn("kind", ["autofix", "resolved"])
                .orderBy("id", "desc")
                .first();
            if (latest?.kind === "autofix") {
                return null;
            }
        }
        await logActivity(trx, issueId, "autofix");
        const newest = await trx("error_activity").where({ issue_id: issueId }).max({ id: "id" }).first();
        return newest.id;
    });
}

/**
 * Releases a claim so a later dispatch can go ahead.
 * @param {number} activityId Activity returned by claimAutofix
 * @param {string} message Why it failed
 * @returns {Promise<number>} Rows changed: 0 when the id is unknown or is not a waiting autofix
 */
async function markAutofixFailed(activityId, message) {
    return R.knex("error_activity")
        .where({ id: activityId, kind: "autofix" })
        .update({ kind: "autofix_failed", note: String(message).slice(0, NOTE_MAX) });
}

/**
 * Records the cloud session a claim started.
 * @param {number} activityId Activity returned by claimAutofix
 * @param {string} sessionUrl Cloud session that was started
 * @returns {Promise<number>} Rows changed: 0 when the id is unknown or is not a waiting autofix
 */
async function markAutofixFired(activityId, sessionUrl) {
    return R.knex("error_activity")
        .where({ id: activityId, kind: "autofix" })
        .update({ note: String(sessionUrl).slice(0, NOTE_MAX) });
}

/**
 * Records what the cloud session found and tells the owner. One report is accepted per dispatch.
 * @param {string} userId Owner
 * @param {number} issueId Issue
 * @param {object} input What the session reports
 * @param {"pr_opened"|"no_fix"} input.outcome Whether a pull request was opened
 * @param {?string} input.prUrl The GitHub pull request, required for pr_opened
 * @param {string} input.summary What was done or why there is no code fix
 * @returns {Promise<{notified: boolean}>} Whether the owner's channels were sent the message
 * @throws {Error} When the issue is not the owner's, no dispatch is waiting, or prUrl is not a pull request in a repository of one of the owner's auto-fix channels
 */
async function reportAutofix(userId, issueId, { outcome, prUrl, summary }) {
    const issue = await requireIssue(userId, issueId);
    if (outcome !== "pr_opened" && outcome !== "no_fix") {
        throw new Error("outcome must be pr_opened or no_fix");
    }
    if (typeof summary !== "string" || summary.length < 1 || summary.length > SUMMARY_MAX) {
        throw new Error("summary is required, 1 to 1500 characters");
    }
    const opened = outcome === "pr_opened";
    const repo = opened && typeof prUrl === "string" ? PR_URL.exec(prUrl)?.[1] : null;
    if (opened && !repo) {
        throw new Error("prUrl must be a GitHub pull request URL");
    }
    // A prompt-injected session could name any repository, so the link must be one the owner set up.
    // A repository on the project wins; without one, the repositories of the owner's auto-fix channels count.
    if (opened) {
        const project = await R.knex("error_project").where({ id: issue.project_id }).first("github_repo");
        let allowed;
        if (project?.github_repo) {
            allowed = [project.github_repo.toLowerCase()];
        } else {
            const rows = await R.knex("notification").where({ user_id: userId, active: true });
            allowed = rows
                .map((row) => parseConfig(row.config))
                .filter((config) => config?.type === "aiAgentAutofix")
                .map((config) => String(config.autofixGithubRepo ?? "").trim().toLowerCase());
        }
        if (!allowed.includes(repo.toLowerCase())) {
            throw new Error(
                project?.github_repo
                    ? "prUrl must be a pull request in the repository set on this project"
                    : "prUrl must be a pull request in a repository set on one of your auto-fix channels"
            );
        }
    }

    await R.knex.transaction(async (trx) => {
        const latest = await trx("error_activity")
            .where({ issue_id: issue.id })
            .whereIn("kind", ["autofix", "autofix_pr", "autofix_none"])
            .orderBy("id", "desc")
            .first();
        if (latest?.kind !== "autofix") {
            throw new Error("No auto-fix is waiting for a report on this issue");
        }
        const note = opened ? `${prUrl}\n${summary}` : summary;
        await logActivity(trx, issue.id, opened ? "autofix_pr" : "autofix_none", note.slice(0, NOTE_MAX));
    });

    const title = defuse(issue.title);
    const message = opened
        ? `[${issue.project_name}] Fix PR ready for review: ${title}\n${prUrl}`
        : `[${issue.project_name}] Auto-fix found no code fix: ${title}`;
    try {
        const project = await R.knex("error_project").where({ id: issue.project_id }).first();
        const channels = await R.knex("notification")
            .where({ user_id: userId, active: true })
            .whereIn("id", JSON.parse(project.notification_ids || "[]"));
        const targets = channels.filter((row) => {
            const config = parseConfig(row.config);
            return config !== null && config.type !== "aiAgentAutofix";
        });
        if (targets.length === 0) {
            return { notified: false };
        }
        await sendToChannels(targets, message, {
            kind: "error",
            issueId: issue.id,
            monitorId: null,
            monitorName: issue.project_name,
        });
        return { notified: true };
    } catch (error) {
        log.error("errors", `Cannot send auto-fix report for issue ${issue.id}: ${error.message}`);
        return { notified: false };
    }
}

module.exports = { claimAutofix, markAutofixFailed, markAutofixFired, reportAutofix };
