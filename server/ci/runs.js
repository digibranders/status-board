const { R } = require("redbean-node");
const { parseLabels, labelsMatch } = require("./runners");

const STATUS_ORDER = ["queued", "in_progress", "completed"];
const MAX_STEPS = 100;

/**
 * @param {unknown} value Any payload field
 * @param {number} max Longest allowed text
 * @returns {?string} The text cut to max, or null when it is not a string
 */
function text(value, max) {
    return typeof value === "string" ? value.slice(0, max) : null;
}

/**
 * @param {unknown} value ISO time from the payload
 * @returns {?number} Unix seconds, or null when missing or unparseable
 */
function toSeconds(value) {
    if (typeof value !== "string") {
        return null;
    }
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
}

/**
 * @param {unknown} value Any payload field
 * @returns {?number} The value when it is a safe integer, else null
 */
function toInt(value) {
    return Number.isSafeInteger(value) ? value : null;
}

/**
 * @param {unknown} steps The `steps` array of a workflow_job
 * @returns {?string} JSON of the capped step list, or null when there are no steps
 */
function serializeSteps(steps) {
    if (!Array.isArray(steps) || steps.length === 0) {
        return null;
    }
    return JSON.stringify(
        steps.slice(0, MAX_STEPS).map((s) => ({
            name: text(s?.name, 200) ?? "",
            number: toInt(s?.number),
            conclusion: text(s?.conclusion, 20),
            startedAt: toSeconds(s?.started_at),
            completedAt: toSeconds(s?.completed_at),
        }))
    );
}

/**
 * @param {string} labels Comma-joined labels column
 * @returns {string[]} Labels, empty when none are stored or they are unusable
 */
function runnerLabelsOf(labels) {
    try {
        return parseLabels(labels);
    } catch {
        return [];
    }
}

/**
 * Turn one workflow_job webhook payload into an insert, update or delete of a ci_run row.
 * The payload is untrusted: every field may be missing or the wrong type.
 * @param {object} serverRow Raw server row of the runner machine
 * @param {unknown} payload Parsed webhook body
 * @returns {Promise<"stored" | "deleted" | "ignored">} What happened
 */
async function applyWorkflowJob(serverRow, payload) {
    const job = payload?.workflow_job;
    const repo = payload?.repository?.full_name;
    const jobId = job?.id;
    if (!Number.isSafeInteger(jobId) || jobId <= 0 || typeof repo !== "string") {
        return "ignored";
    }
    const action = payload.action;
    if (!STATUS_ORDER.includes(action)) {
        return "ignored";
    }

    if (action === "queued") {
        if (!labelsMatch(job.labels, runnerLabelsOf(serverRow.runner_labels))) {
            return "ignored";
        }
    } else if (!serverRow.runner_name || job.runner_name !== serverRow.runner_name) {
        const removed = await R.knex("ci_run").where({ server_id: serverRow.id, job_id: jobId }).del();
        return removed > 0 ? "deleted" : "ignored";
    }

    const incoming = {
        repo: repo.slice(0, 200),
        workflow_name: text(job.workflow_name, 200),
        job_name: text(job.name, 200),
        run_id: toInt(job.run_id),
        run_attempt: toInt(job.run_attempt),
        head_branch: text(job.head_branch, 255),
        head_sha: text(job.head_sha, 40),
        html_url:
            typeof job.html_url === "string" && job.html_url.length <= 500 && job.html_url.startsWith("https://github.com/")
                ? job.html_url
                : null,
        queued_at: toSeconds(job.created_at),
        status: action,
    };
    if (action !== "queued") {
        incoming.started_at = toSeconds(job.started_at);
    }
    if (action === "completed") {
        incoming.conclusion = text(job.conclusion, 20);
        incoming.completed_at = toSeconds(job.completed_at);
        incoming.steps = serializeSteps(job.steps);
    }

    const existing = await R.knex("ci_run").where({ server_id: serverRow.id, job_id: jobId }).first();
    const merged = { ...incoming };
    if (existing) {
        for (const [key, value] of Object.entries(incoming)) {
            if (value === null || (key === "status" && STATUS_ORDER.indexOf(value) < STATUS_ORDER.indexOf(existing.status))) {
                delete merged[key];
            }
        }
    }
    // Defaults only satisfy NOT NULL on insert; the merge list keeps stored values on conflict.
    const row = { server_id: serverRow.id, job_id: jobId, ...merged };
    row.workflow_name ??= "";
    row.job_name ??= "";
    row.status ??= action;
    await R.knex("ci_run").insert(row).onConflict(["server_id", "job_id"]).merge(Object.keys(merged));
    return "stored";
}

module.exports = { applyWorkflowJob };
