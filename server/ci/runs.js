const { R } = require("redbean-node");
const { parseLabels, labelsMatch } = require("./runners");

const STATUS_ORDER = ["queued", "in_progress", "completed"];
const MAX_STEPS = 100;
const INT32_MAX = 2147483647;
const MAX_GONE = 5000;
// Jobs another runner took, oldest first. GitHub can deliver their queued event last, and nothing would remove that row again.
// shortcut: kept in memory, so a restart between the two events forgets them; the row then goes stale after 6 hours.
const goneJobs = new Set();

/**
 * @param {string} key Server and job of a run that is not on this runner
 * @returns {void}
 */
function rememberGone(key) {
    goneJobs.add(key);
    if (goneJobs.size > MAX_GONE) {
        goneJobs.delete(goneJobs.values().next().value);
    }
}

/**
 * @param {unknown} value Any payload field
 * @param {number} max Longest allowed text
 * @returns {?string} The text cut to max without splitting a character, or null when it is not a string
 */
function text(value, max) {
    return typeof value === "string" ? value.slice(0, max).replace(/[\uD800-\uDBFF]$/, "") : null;
}

/**
 * @param {unknown} value ISO time from the payload
 * @returns {?number} Unix seconds, or null when missing or unparseable
 */
function toSeconds(value) {
    if (typeof value !== "string") {
        return null;
    }
    const seconds = Math.floor(Date.parse(value) / 1000);
    // the columns are 32-bit integers, so anything outside 1970 to 2038 is dropped
    return seconds >= 0 && seconds <= INT32_MAX ? seconds : null;
}

/**
 * @param {unknown} value Any payload field
 * @param {number} max Largest allowed value
 * @returns {?number} The value when it is an integer from 0 to max, else null
 */
function toInt(value, max = Number.MAX_SAFE_INTEGER) {
    return Number.isSafeInteger(value) && value >= 0 && value <= max ? value : null;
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
 * Store what a workflow_run webhook says about a whole run. It can come before the first job of the run, and GitHub also
 * sends it for runs on other machines, so it says nothing about whether this runner took part.
 * @param {object} serverRow Raw server row of the runner machine
 * @param {unknown} payload Parsed webhook body, untrusted
 * @returns {Promise<"stored" | "ignored">} What happened
 */
async function applyRunUnlocked(serverRow, payload) {
    const run = payload?.workflow_run;
    const repo = text(payload?.repository?.full_name, 200);
    // GitHub calls the first action "requested"
    const status = payload?.action === "requested" ? "queued" : payload?.action;
    if (!Number.isSafeInteger(run?.id) || run.id <= 0 || repo === null || !STATUS_ORDER.includes(status)) {
        return "ignored";
    }
    const attempt = toInt(run.run_attempt, INT32_MAX) || 1;
    const key = { server_id: serverRow.id, run_id: run.id };
    const existing = await R.knex("ci_workflow_run").where(key).first();
    // Events can arrive out of order: an older attempt or an earlier state never replaces a newer one
    const late =
        existing &&
        (attempt < existing.run_attempt ||
            (attempt === existing.run_attempt && STATUS_ORDER.indexOf(status) < STATUS_ORDER.indexOf(existing.status)));
    if (late) {
        return "ignored";
    }
    const row = {
        run_attempt: attempt,
        repo,
        title: text(run.display_title, 500),
        run_number: toInt(run.run_number, INT32_MAX),
        event: text(run.event, 50),
        actor: text((run.triggering_actor ?? run.actor)?.login, 100),
        pr_number: toInt(run.pull_requests?.[0]?.number, INT32_MAX),
        status,
        conclusion: status === "completed" ? text(run.conclusion, 20) : null,
        created_at: toSeconds(run.created_at) ?? Math.floor(Date.now() / 1000),
    };
    await R.knex("ci_workflow_run").insert({ ...key, ...row }).onConflict(Object.keys(key)).merge(Object.keys(row));
    return "stored";
}

/**
 * Apply one workflow_job webhook payload into an insert, update or delete of a ci_run row.
 * The payload is untrusted: every field may be missing or the wrong type.
 * @param {object} serverRow Raw server row of the runner machine
 * @param {unknown} payload Parsed webhook body
 * @returns {Promise<"stored" | "deleted" | "ignored">} What happened
 */
async function applyUnlocked(serverRow, payload) {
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

    const jobRef = `${serverRow.id}:${jobId}`;
    if (action === "queued") {
        if (!labelsMatch(job.labels, runnerLabelsOf(serverRow.runner_labels))) {
            return "ignored";
        }
        if (goneJobs.has(jobRef)) {
            return "ignored";
        }
    } else if (!serverRow.runner_name || job.runner_name !== serverRow.runner_name) {
        rememberGone(jobRef);
        const removed = await R.knex("ci_run").where({ server_id: serverRow.id, job_id: jobId }).del();
        return removed > 0 ? "deleted" : "ignored";
    }

    const incoming = {
        repo: text(repo, 200),
        workflow_name: text(job.workflow_name, 200),
        job_name: text(job.name, 200),
        run_id: toInt(job.run_id),
        run_attempt: toInt(job.run_attempt, INT32_MAX),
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
    if (action === "queued") {
        // Without a queue time the row would never go stale or be cleared
        row.queued_at ??= Math.floor(Date.now() / 1000);
    }
    await R.knex("ci_run").insert(row).onConflict(["server_id", "job_id"]).merge(Object.keys(merged));
    return "stored";
}

const tails = new Map();

/**
 * Run work for one server after the work before it, so the read and the upsert of two events never interleave.
 * @template T
 * @param {number} key Server ID
 * @param {() => Promise<T>} work What to do
 * @returns {Promise<T>} Its result
 */
function inTurn(key, work) {
    const result = (tails.get(key) ?? Promise.resolve()).then(work);
    const tail = result.catch(() => {});
    tails.set(key, tail);
    tail.then(() => {
        if (tails.get(key) === tail) {
            tails.delete(key);
        }
    });
    return result;
}

/**
 * Turn one workflow_job webhook payload into an insert, update or delete of a ci_run row.
 * @param {object} serverRow Raw server row of the runner machine
 * @param {unknown} payload Parsed webhook body
 * @returns {Promise<"stored" | "deleted" | "ignored">} What happened
 */
function applyWorkflowJob(serverRow, payload) {
    return inTurn(serverRow?.id, () => applyUnlocked(serverRow, payload));
}

/**
 * Turn one workflow_run webhook payload into an insert or update of a ci_workflow_run row.
 * @param {object} serverRow Raw server row of the runner machine
 * @param {unknown} payload Parsed webhook body
 * @returns {Promise<"stored" | "ignored">} What happened
 */
function applyWorkflowRun(serverRow, payload) {
    return inTurn(serverRow?.id, () => applyRunUnlocked(serverRow, payload));
}

module.exports = { applyWorkflowJob, applyWorkflowRun, toInt, toSeconds };
