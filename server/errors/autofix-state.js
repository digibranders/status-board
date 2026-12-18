const { R } = require("redbean-node");
const { logActivity } = require("./store");

const NOTE_MAX = 2000;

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

module.exports = { claimAutofix, markAutofixFailed, markAutofixFired };
