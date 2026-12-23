const { R } = require("redbean-node");
const { STALE_SEC, HEAVY_SHARE, PAGE_SIZE } = require("./constants");
const { cleanOptions, getRun, isStale, ownRuns, TIME_SQL } = require("./queries");

// A job without a run id, which GitHub does not send today, stands for a run of its own
const KEY_SQL = "coalesce(ci_run.run_id, -ci_run.id)";
const FAILED = ["failure", "timed_out"];
const JOB_COLUMNS = [
    "ci_run.id",
    "ci_run.run_id",
    "ci_run.run_attempt",
    "ci_run.repo",
    "ci_run.workflow_name",
    "ci_run.job_name",
    "ci_run.head_branch",
    "ci_run.head_sha",
    "ci_run.html_url",
    "ci_run.status",
    "ci_run.conclusion",
    "ci_run.queued_at",
    "ci_run.started_at",
    "ci_run.completed_at",
    "ci_run.mem_peak",
    "ci_run.mem_total",
    "server.name as server_name",
];

/**
 * @param {Array<?number>} values Numbers, some of them unknown
 * @param {(...values: number[]) => number} pick Math.min or Math.max
 * @returns {?number} The picked number, or null when none is known
 */
function pickKnown(values, pick) {
    const known = values.filter(Number.isFinite);
    return known.length > 0 ? pick(...known) : null;
}

/**
 * @param {object} row ci_run row
 * @returns {number} Which try of the run the job belongs to
 */
function attemptOf(row) {
    return row.run_attempt ?? 1;
}

/**
 * The jobs of a run as GitHub shows them: after a re-run only the newest try of each job counts. Jobs of one try can
 * share a name, and then all of them count.
 * @param {object[]} rows ci_run rows of one run
 * @param {?number} openedId Row whose own try is shown even when a newer one exists, for the page of an old try
 * @returns {object[]} The jobs, in the order they started
 */
function latestJobs(rows, openedId = null) {
    const picked = [...Map.groupBy(rows, (row) => row.job_name).values()].flatMap((same) => {
        const opened = same.find((row) => row.id === openedId);
        const attempt = opened ? attemptOf(opened) : Math.max(...same.map(attemptOf));
        return same.filter((row) => attemptOf(row) === attempt);
    });
    return picked.sort((a, b) => (a.started_at ?? a.queued_at ?? 0) - (b.started_at ?? b.queued_at ?? 0) || a.id - b.id);
}

/**
 * State of a whole run. GitHub's word counts when it is about the newest try, because jobs on other machines are not
 * in `jobs`. Otherwise the jobs decide.
 * @param {object[]} jobs Newest try of each job
 * @param {?object} detail ci_workflow_run row
 * @returns {{status: string, conclusion: ?string}} State in the words of a job
 */
function stateOf(jobs, detail) {
    const attempt = Math.max(...jobs.map(attemptOf));
    const known = detail && detail.run_attempt >= attempt ? detail : null;
    if (known?.status === "completed") {
        return { status: "completed", conclusion: known.conclusion };
    }
    if (jobs.some((job) => job.status === "in_progress")) {
        return { status: "in_progress", conclusion: null };
    }
    if (known) {
        return { status: known.status, conclusion: null };
    }
    if (jobs.some((job) => job.status === "queued")) {
        return { status: "queued", conclusion: null };
    }
    const conclusions = jobs.map((job) => job.conclusion);
    const worst = conclusions.find((c) => FAILED.includes(c)) ?? conclusions.find((c) => c === "cancelled");
    return { status: "completed", conclusion: worst ?? (conclusions.includes("success") ? "success" : conclusions[0]) };
}

/**
 * What GitHub shows about a run besides its jobs.
 * @param {object[]} jobs Newest try of each job
 * @param {?object} detail ci_workflow_run row, missing for runs from before the webhook sent them
 * @param {number} nowSec Current unix time
 * @returns {object} Title, number, author, state and times
 */
function describeRun(jobs, detail, nowSec) {
    const [first] = jobs;
    const state = stateOf(jobs, detail);
    // A job that passed in an earlier try stays in the list, but the re-run did not start or end with it
    const attempt = Math.max(...jobs.map(attemptOf));
    const current = jobs.filter((job) => attemptOf(job) === attempt);
    const latest = pickKnown(jobs.flatMap((job) => [job.queued_at, job.started_at, job.completed_at]), Math.max);
    return {
        runId: first.run_id === null ? null : Number(first.run_id),
        repo: first.repo,
        workflowName: first.workflow_name,
        title: detail?.title || null,
        number: detail?.run_number ?? null,
        event: detail?.event || null,
        actor: detail?.actor || null,
        prNumber: detail?.pr_number ?? null,
        branch: first.head_branch ?? null,
        sha: first.head_sha ?? null,
        ...state,
        stale: state.status !== "completed" && latest !== null && latest < nowSec - STALE_SEC,
        queuedAt: pickKnown(current.map((job) => job.queued_at), Math.min),
        startedAt: pickKnown(current.map((job) => job.started_at), Math.min),
        completedAt: state.status === "completed" ? pickKnown(current.map((job) => job.completed_at), Math.max) : null,
    };
}

/**
 * One line of the runs list.
 * @param {object[]} rows ci_run rows of one run
 * @param {?object} detail ci_workflow_run row
 * @param {number} nowSec Current unix time
 * @returns {object} The run, and the job its page opens on: a failed one first, then a running one
 */
function toListItem(rows, detail, nowSec) {
    const jobs = latestJobs(rows);
    const run = describeRun(jobs, detail, nowSec);
    const open =
        jobs.find((job) => FAILED.includes(job.conclusion)) ?? jobs.find((job) => job.status === "in_progress") ?? jobs[0];
    const heaviest = jobs.reduce((top, job) => ((job.mem_peak ?? -1) > (top.mem_peak ?? -1) ? job : top));
    return {
        ...run,
        id: open.id,
        jobCount: jobs.length,
        durationSeconds:
            run.completedAt !== null && run.startedAt !== null ? Math.max(0, run.completedAt - run.startedAt) : null,
        memPeak: heaviest.mem_peak ?? null,
        memTotal: heaviest.mem_total ?? null,
        heavy: jobs.some((job) => job.mem_peak !== null && job.mem_total !== null && job.mem_peak >= HEAVY_SHARE * job.mem_total),
    };
}

/**
 * @param {string} userId Owner
 * @param {number[]} runIds GitHub run ids
 * @returns {Promise<Map<number, object>>} ci_workflow_run rows by run id, the newest try of each
 */
async function loadDetails(userId, runIds) {
    const rows = await R.knex("ci_workflow_run")
        .join("server", "server.id", "ci_workflow_run.server_id")
        .where("server.user_id", userId)
        .whereIn("ci_workflow_run.run_id", runIds)
        .select("ci_workflow_run.*")
        .orderBy([{ column: "ci_workflow_run.run_attempt" }, { column: "ci_workflow_run.id" }]);
    return new Map(rows.map((row) => [Number(row.run_id), row]));
}

/**
 * Load whole runs and shape them for the list.
 * @param {string} userId Owner
 * @param {number[]} keys Values of KEY_SQL, in the order to return them
 * @param {number} nowSec Current unix time
 * @returns {Promise<object[]>} Runs
 */
async function loadRuns(userId, keys, nowSec) {
    const runs = [];
    // In blocks, because a database limits how many values one query may have
    for (let i = 0; i < keys.length; i += 500) {
        const block = keys.slice(i, i + 500);
        const runIds = block.filter((key) => key > 0);
        const rows = await ownRuns(userId)
            .where((q) =>
                q.whereIn("ci_run.run_id", runIds).orWhere((lone) =>
                    lone.whereNull("ci_run.run_id").whereIn(
                        "ci_run.id",
                        block.filter((key) => key < 0).map((key) => -key)
                    )
                )
            )
            .select(JOB_COLUMNS);
        const details = await loadDetails(userId, runIds);
        const byKey = Map.groupBy(rows, (row) => (row.run_id === null ? -row.id : Number(row.run_id)));
        for (const key of block) {
            // A run can be cleared between the two queries
            if (byKey.has(key)) {
                runs.push(toListItem(byKey.get(key), details.get(key) ?? null, nowSec));
            }
        }
    }
    return runs;
}

/**
 * Whether a run has the result chosen in the filter.
 * @param {{status: string, conclusion: ?string}} run Run
 * @param {string} result One of the results of cleanOptions
 * @returns {boolean} True when it does
 */
function hasResult(run, result) {
    if (result === "running" || result === "queued") {
        return run.status === (result === "running" ? "in_progress" : "queued");
    }
    return run.status === "completed" && (result === "failure" ? FAILED.includes(run.conclusion) : run.conclusion === result);
}

/**
 * One page of workflow runs, the last active first.
 * @param {string} userId Owner
 * @param {object} options serverId, repo, result and page, all optional
 * @param {number} nowSec Current unix time
 * @returns {Promise<{runs: object[], total: number, repos: string[]}>} The page, the count of all matches and every repo
 */
async function listWorkflowRuns(userId, options, nowSec = Math.floor(Date.now() / 1000)) {
    const { serverId, repo, result, page } = cleanOptions(options);
    const filtered = () => {
        const query = ownRuns(userId);
        if (serverId !== null) {
            query.where("ci_run.server_id", serverId);
        }
        if (repo !== null) {
            query.where("ci_run.repo", repo);
        }
        return query;
    };
    const keysQuery = filtered()
        .select(R.knex.raw(`${KEY_SQL} as run_key`))
        .groupByRaw(KEY_SQL)
        .orderByRaw(`max(${TIME_SQL}) desc`)
        .orderByRaw(`${KEY_SQL} desc`);
    const repos = (await ownRuns(userId).distinct("ci_run.repo").orderBy("ci_run.repo")).map((row) => row.repo);
    const offset = (page - 1) * PAGE_SIZE;

    if (result !== null) {
        // shortcut: the result of a run comes from all its jobs, so this filter reads every run before it pages, store the result on ci_workflow_run when a user has tens of thousands of runs.
        const keys = (await keysQuery).map((row) => Number(row.run_key));
        const all = (await loadRuns(userId, keys, nowSec)).filter((run) => hasResult(run, result));
        return { runs: all.slice(offset, offset + PAGE_SIZE), total: all.length, repos };
    }
    const { count } = await filtered().select(R.knex.raw(`count(distinct ${KEY_SQL}) as count`)).first();
    const keys = (await keysQuery.limit(PAGE_SIZE).offset(offset)).map((row) => Number(row.run_key));
    return { runs: await loadRuns(userId, keys, nowSec), total: Number(count), repos };
}

/**
 * One job in detail, with the workflow run it belongs to and the other jobs of that run on the owner's runners.
 * @param {string} userId Owner
 * @param {number} id ci_run id
 * @param {number} nowSec Current unix time
 * @returns {Promise<{run: object, workflow: object, jobs: object[]}>} The job, its run and all jobs
 * @throws {Error} Run not found
 */
async function getRunPage(userId, id, nowSec = Math.floor(Date.now() / 1000)) {
    const { run } = await getRun(userId, id, nowSec);
    const rows = await ownRuns(userId)
        .where(run.runId === null ? { "ci_run.id": id } : { "ci_run.run_id": run.runId })
        .select(JOB_COLUMNS);
    const details = run.runId === null ? new Map() : await loadDetails(userId, [Number(run.runId)]);
    const jobs = latestJobs(rows, id);
    return {
        run,
        workflow: describeRun(latestJobs(rows), details.get(Number(run.runId)) ?? null, nowSec),
        jobs: jobs.map((job) => ({
            id: job.id,
            jobName: job.job_name,
            serverName: job.server_name,
            status: job.status,
            conclusion: job.conclusion ?? null,
            stale: isStale(job, nowSec),
            startedAt: job.started_at ?? null,
            completedAt: job.completed_at ?? null,
        })),
    };
}

module.exports = { getRunPage, listWorkflowRuns };
