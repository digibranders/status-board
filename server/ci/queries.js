const { R } = require("redbean-node");
const { zoneOffset } = require("../../src/util-zone");
const {
    USUAL_WINDOW,
    USUAL_MIN,
    SLOW_FACTOR,
    HEAVY_SHARE,
    WAIT_FLAG_SEC,
    STALE_SEC,
    PAGE_SIZE,
} = require("./constants");

const RESULTS = ["success", "failure", "cancelled", "running", "queued"];
const FLAGS = ["slow", "heavy", "waited"];
const DAY_SEC = 86400;

// Columns of the list and summary reads. samples and steps are large and only getRun reads them.
const LIST_COLUMNS = [
    "ci_run.id",
    "ci_run.server_id",
    "server.name as server_name",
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
    "ci_run.cpu_seconds",
    "ci_run.mem_peak",
    "ci_run.mem_total",
    "ci_run.metrics_final",
];

const TIME_SQL = "coalesce(ci_run.started_at, ci_run.queued_at)";
const SORTS = {
    time: TIME_SQL,
    duration: "(ci_run.completed_at - ci_run.started_at)",
    cpu: "ci_run.cpu_seconds",
    mem: "ci_run.mem_peak",
    wait: "(ci_run.started_at - ci_run.queued_at)",
};

/**
 * Median of a list of numbers.
 * @param {number[]} values Numbers, at least one
 * @returns {number} The median
 */
function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Median of the given durations, or null when there are too few to call anything usual.
 * @param {number[]} durations Durations in seconds
 * @returns {?number} The usual duration
 */
function usualFor(durations) {
    if (!Array.isArray(durations) || durations.length < USUAL_MIN) {
        return null;
    }
    return median(durations);
}

/**
 * The usual duration of a job.
 * @param {Array<{started_at: number, completed_at: number}>} history Successful runs of the job, oldest first, of any age
 * @returns {?number} Median of the last USUAL_WINDOW durations, null under USUAL_MIN runs
 */
function usualOfHistory(history) {
    return usualFor(history.slice(-USUAL_WINDOW).map((h) => span(h.completed_at, h.started_at)));
}

/**
 * Parse a JSON column that holds a list; null or broken text reads as an empty list.
 * @param {?string} text Column value
 * @returns {Array} The list
 */
function parseList(text) {
    try {
        const value = JSON.parse(text);
        return Array.isArray(value) ? value : [];
    } catch {
        return [];
    }
}

/**
 * Difference of two unix times, null when either is missing.
 * @param {?number} to End
 * @param {?number} from Start
 * @returns {?number} Seconds
 */
function span(to, from) {
    // GitHub can send an end before its start; a negative length would feed the medians and sums
    return Number.isFinite(to) && Number.isFinite(from) ? Math.max(0, to - from) : null;
}

/**
 * The viewer's clock, from a time zone name or, without a usable one, a fixed offset.
 * @param {?{timeZone?: *, offsetMinutes?: *}} options Options from a browser
 * @returns {(ts: number) => number} Minutes east of UTC at a unix time; always 0 when neither option is usable
 */
function cleanClock(options) {
    const offset = options?.offsetMinutes;
    const fixed = Number.isInteger(offset) && offset >= -720 && offset <= 840 ? offset : 0;
    return zoneOffset(options?.timeZone) ?? (() => fixed);
}

/**
 * The steps column as the steps rules read it.
 * @param {?string} text ci_run.steps
 * @returns {Array<{name: string, seconds: ?number}>} Steps with their length, null where it is unknown
 */
function readSteps(text) {
    return parseList(text).map((step) => ({ name: step?.name ?? "", seconds: span(step?.completedAt, step?.startedAt) }));
}

/**
 * One duration for each step name over a group of runs.
 * @param {Array<{steps?: Array<{name: string, seconds: ?number}>}>} runs Runs with their steps
 * @param {(seconds: number[]) => ?number} reduce Turns the values of one step into one, median or usualFor
 * @returns {Map<string, ?number>} Seconds by step name
 */
function stepSeconds(runs, reduce) {
    const seconds = new Map();
    for (const run of runs) {
        // One value per run and name: a name repeated inside a run counts as the sum of its occurrences
        const perName = new Map();
        for (const step of run.steps ?? []) {
            if (Number.isFinite(step?.seconds)) {
                perName.set(step.name, (perName.get(step.name) ?? 0) + step.seconds);
            }
        }
        for (const [name, total] of perName) {
            const list = seconds.get(name);
            if (list) {
                list.push(total);
            } else {
                seconds.set(name, [total]);
            }
        }
    }
    return new Map([...seconds].map(([name, list]) => [name, reduce(list)]));
}

/**
 * Tell repeated step names of one run apart, so each occurrence is compared with the same one of other runs.
 * @param {Array<{name: string, seconds: ?number}>} steps Steps of one run
 * @returns {Array<{name: string, seconds: ?number}>} Steps whose name carries its occurrence
 */
function numberSteps(steps) {
    const seen = new Map();
    return steps.map((step) => {
        const nth = (seen.get(step.name) ?? 0) + 1;
        seen.set(step.name, nth);
        return { ...step, name: JSON.stringify([step.name, nth]) };
    });
}

/**
 * Whether a job that has not finished has been in that state for too long to be trusted.
 * @param {object} row ci_run row
 * @param {number} nowSec Current unix time
 * @returns {boolean} True when stale
 */
function isStale(row, nowSec) {
    if (row.status === "in_progress") {
        return row.started_at !== null && row.started_at < nowSec - STALE_SEC;
    }
    if (row.status === "queued") {
        return row.queued_at !== null && row.queued_at < nowSec - STALE_SEC;
    }
    return false;
}

/**
 * Successful runs of each distinct job among the rows, oldest first. One query per job.
 * @param {string} userId Owner
 * @param {object[]} rows ci_run rows
 * @param {boolean} withSteps Also load the steps column
 * @returns {Promise<Map<string, object[]>>} History by job key
 */
async function loadHistories(userId, rows, withSteps = false) {
    const jobs = new Map();
    for (const row of rows) {
        jobs.set(jobKey(row), row);
    }
    const histories = new Map();
    for (const [key, row] of jobs) {
        const columns = ["ci_run.id", "ci_run.started_at", "ci_run.completed_at"];
        if (withSteps) {
            columns.push("ci_run.steps");
        }
        histories.set(
            key,
            await R.knex("ci_run")
                .join("server", "server.id", "ci_run.server_id")
                .where("server.user_id", userId)
                .where({
                    "ci_run.repo": row.repo,
                    "ci_run.workflow_name": row.workflow_name,
                    "ci_run.job_name": row.job_name,
                    "ci_run.status": "completed",
                    "ci_run.conclusion": "success",
                })
                .whereNotNull("ci_run.started_at")
                .whereNotNull("ci_run.completed_at")
                .select(columns)
                .orderBy([
                    { column: "ci_run.started_at", order: "asc" },
                    { column: "ci_run.id", order: "asc" },
                ])
        );
    }
    return histories;
}

/**
 * @param {object} job ci_run row or PublicRun
 * @returns {string} Key of the (repo, workflow, job) triple
 */
function jobKey(job) {
    return JSON.stringify([job.repo, job.workflow_name ?? job.workflowName, job.job_name ?? job.jobName]);
}

/**
 * The USUAL_WINDOW successful runs that started before a run.
 * @param {object[]} history Successful runs of the job, oldest first
 * @param {object} row The run
 * @returns {object[]} Those runs, oldest first
 */
function runsBefore(history, row) {
    if (row.started_at === null || row.started_at === undefined) {
        return [];
    }
    let low = 0;
    let high = history.length;
    while (low < high) {
        const mid = (low + high) >> 1;
        if (history[mid].started_at < row.started_at) {
            low = mid + 1;
        } else {
            high = mid;
        }
    }
    return history.slice(Math.max(0, low - USUAL_WINDOW), low);
}

/**
 * Shape a row as a PublicRun.
 * @param {object} row ci_run row joined with server_name
 * @param {?number} usualSeconds Usual duration of the job
 * @param {number} nowSec Current unix time
 * @returns {object} PublicRun
 */
function toPublicRun(row, usualSeconds, nowSec) {
    const waitSeconds = span(row.started_at, row.queued_at);
    const durationSeconds = row.status === "completed" ? span(row.completed_at, row.started_at) : null;
    const memPeak = row.mem_peak ?? null;
    const memTotal = row.mem_total ?? null;
    return {
        id: row.id,
        serverId: row.server_id,
        serverName: row.server_name,
        repo: row.repo,
        workflowName: row.workflow_name,
        jobName: row.job_name,
        branch: row.head_branch ?? null,
        sha: row.head_sha ?? null,
        htmlUrl: row.html_url ?? null,
        status: row.status,
        conclusion: row.conclusion ?? null,
        stale: isStale(row, nowSec),
        queuedAt: row.queued_at ?? null,
        startedAt: row.started_at ?? null,
        completedAt: row.completed_at ?? null,
        waitSeconds,
        durationSeconds,
        cpuSeconds: row.cpu_seconds ?? null,
        memPeak,
        memTotal,
        metricsFinal: Boolean(row.metrics_final),
        usualSeconds,
        slow: durationSeconds !== null && usualSeconds !== null && durationSeconds > SLOW_FACTOR * usualSeconds,
        heavy: memPeak !== null && memTotal !== null && memPeak >= HEAVY_SHARE * memTotal,
        waited: waitSeconds !== null && waitSeconds > WAIT_FLAG_SEC,
    };
}

/**
 * Shape rows as PublicRuns, loading each job's history once.
 * @param {string} userId Owner
 * @param {object[]} rows ci_run rows joined with server_name
 * @param {number} nowSec Current unix time
 * @param {?Map<string, object[]>} loaded Histories of all these jobs, when the caller already has them
 * @returns {Promise<object[]>} PublicRuns in the same order
 */
async function toPublicRuns(userId, rows, nowSec, loaded = null) {
    const histories = loaded ?? (await loadHistories(userId, rows));
    return rows.map((row) => {
        return toPublicRun(row, usualOfHistory(runsBefore(histories.get(jobKey(row)), row)), nowSec);
    });
}

/**
 * Read list options that came from a browser; anything unusable becomes its default.
 * @param {*} options Raw options
 * @returns {{serverId: ?number, repo: ?string, result: ?string, sort: string, dir: string, page: number, job: ?{repo: string, workflowName: string, jobName: string}, flag: ?string}} Clean options
 */
function cleanOptions(options) {
    const o = options && typeof options === "object" ? options : {};
    const serverId = Number.isInteger(o.serverId) && o.serverId > 0 ? o.serverId : null;
    const repo = typeof o.repo === "string" && o.repo !== "" ? o.repo : null;
    const result = RESULTS.includes(o.result) ? o.result : null;
    const sort = Object.hasOwn(SORTS, o.sort) ? o.sort : "time";
    const dir = o.dir === "asc" ? "asc" : "desc";
    const page = Number.isFinite(o.page) && o.page >= 1 ? Math.floor(o.page) : 1;
    const j = o.job && typeof o.job === "object" ? o.job : {};
    const job =
        typeof j.repo === "string" && typeof j.workflowName === "string" && typeof j.jobName === "string"
            ? { repo: j.repo, workflowName: j.workflowName, jobName: j.jobName }
            : null;
    const flag = FLAGS.includes(o.flag) ? o.flag : null;
    return { serverId, repo, result, sort, dir, page, job, flag };
}

/**
 * @param {string} userId Owner
 * @returns {object} knex query over the user's runs with the server name
 */
function ownRuns(userId) {
    return R.knex("ci_run").join("server", "server.id", "ci_run.server_id").where("server.user_id", userId);
}

/**
 * One page of runs, newest first by default, with the filters of the Runs screen.
 * @param {string} userId Owner
 * @param {object} options serverId, repo, result, sort, dir, page, job, flag; all optional
 * @param {number} nowSec Current unix time
 * @returns {Promise<{runs: object[], total: number, repos: string[]}>} The page, the count of all matches and every repo
 */
async function listRuns(userId, options, nowSec = Math.floor(Date.now() / 1000)) {
    const { serverId, repo, result, sort, dir, page, job, flag } = cleanOptions(options);
    const filtered = () => {
        const query = ownRuns(userId);
        if (serverId !== null) {
            query.where("ci_run.server_id", serverId);
        }
        if (repo !== null) {
            query.where("ci_run.repo", repo);
        }
        if (result === "running") {
            query.where("ci_run.status", "in_progress");
        } else if (result === "queued") {
            query.where("ci_run.status", "queued");
        } else if (result === "failure") {
            // A timed out job counts as failed, as in the summary.
            query.where("ci_run.status", "completed").whereIn("ci_run.conclusion", ["failure", "timed_out"]);
        } else if (result !== null) {
            query.where({ "ci_run.status": "completed", "ci_run.conclusion": result });
        }
        if (job !== null) {
            query.where({ "ci_run.repo": job.repo, "ci_run.workflow_name": job.workflowName, "ci_run.job_name": job.jobName });
        }
        // These two flags are the same tests as toPublicRun, so SQL paging and totals stay exact.
        if (flag === "heavy") {
            query.whereNotNull("ci_run.mem_peak").whereNotNull("ci_run.mem_total").whereRaw("ci_run.mem_peak >= ? * ci_run.mem_total", [HEAVY_SHARE]);
        } else if (flag === "waited") {
            query.whereNotNull("ci_run.started_at").whereNotNull("ci_run.queued_at").whereRaw("ci_run.started_at - ci_run.queued_at > ?", [WAIT_FLAG_SEC]);
        }
        return query;
    };

    const sortSql = SORTS[sort];
    const ordered = () =>
        filtered()
            .select(LIST_COLUMNS)
            .orderByRaw(`${sortSql} is null`)
            .orderByRaw(`${sortSql} ${dir}`)
            .orderBy("ci_run.id", dir);
    const repoRows = await ownRuns(userId).distinct("ci_run.repo").orderBy("ci_run.repo");
    const repos = repoRows.map((r) => r.repo);

    if (flag === "slow") {
        // shortcut: slow depends on each run's history, so a slow filter derives every matching run in memory before it pages, move it into SQL when a user has tens of thousands of runs.
        const all = (await toPublicRuns(userId, await ordered(), nowSec)).filter((r) => r.slow);
        return { runs: all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: all.length, repos };
    }

    const { count } = await filtered().count({ count: "*" }).first();
    const rows = await ordered()
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE);

    return {
        runs: await toPublicRuns(userId, rows, nowSec),
        total: Number(count),
        repos,
    };
}

/**
 * One run with its steps, samples and the last runs of the same job.
 * @param {string} userId Owner
 * @param {number} runId ci_run id
 * @param {number} nowSec Current unix time
 * @returns {Promise<{run: object}>} The run in detail
 * @throws {Error} Run not found
 */
async function getRun(userId, runId, nowSec = Math.floor(Date.now() / 1000)) {
    const row = await ownRuns(userId)
        .where("ci_run.id", Number.isInteger(runId) ? runId : -1)
        .select([
            ...LIST_COLUMNS,
            "ci_run.run_id",
            "ci_run.run_attempt",
            "ci_run.samples",
            "ci_run.steps",
            "server.facts",
        ])
        .first();
    if (!row) {
        throw new Error("Run not found");
    }

    const histories = await loadHistories(userId, [row], true);
    const before = runsBefore(histories.get(jobKey(row)), row);
    const usualSeconds = usualOfHistory(before);

    const stepUsual = stepSeconds(
        before.map((h) => ({ steps: numberSteps(readSteps(h.steps)) })),
        usualFor
    );
    const numbered = numberSteps(readSteps(row.steps));
    const steps = parseList(row.steps).map((step, i) => {
        const { name, seconds } = numbered[i];
        const usual = stepUsual.get(name) ?? null;
        return {
            name: step?.name ?? "",
            number: step?.number ?? null,
            conclusion: step?.conclusion ?? null,
            startedAt: Number.isFinite(step?.startedAt) ? step.startedAt : null,
            completedAt: Number.isFinite(step?.completedAt) ? step.completedAt : null,
            seconds,
            usualSeconds: usual,
            slow: seconds !== null && usual !== null && seconds > SLOW_FACTOR * usual,
        };
    });

    let history = [];
    if (row.started_at !== null) {
        const rows = await ownRuns(userId)
            .where({
                "ci_run.repo": row.repo,
                "ci_run.workflow_name": row.workflow_name,
                "ci_run.job_name": row.job_name,
            })
            .whereNotNull("ci_run.started_at")
            .where((q) =>
                q
                    .where("ci_run.started_at", "<", row.started_at)
                    .orWhere((same) => same.where("ci_run.started_at", row.started_at).where("ci_run.id", "<=", row.id))
            )
            .select(["ci_run.id", "ci_run.started_at", "ci_run.completed_at", "ci_run.status", "ci_run.conclusion"])
            .orderBy([
                { column: "ci_run.started_at", order: "desc" },
                { column: "ci_run.id", order: "desc" },
            ])
            .limit(USUAL_WINDOW);
        history = rows.reverse().map((h) => ({
            id: h.id,
            startedAt: h.started_at,
            durationSeconds: h.status === "completed" ? span(h.completed_at, h.started_at) : null,
            conclusion: h.conclusion ?? null,
        }));
    }

    return {
        run: {
            ...toPublicRun(row, usualSeconds, nowSec),
            runId: row.run_id ?? null,
            runAttempt: row.run_attempt ?? null,
            cpuCount: cpuCountOf(row.facts),
            samples: parseList(row.samples),
            steps,
            history,
        },
    };
}

/**
 * CPU count a server's agent reported.
 * @param {?string} facts The server.facts JSON text
 * @returns {?number} Count, or null when missing or unreadable
 */
function cpuCountOf(facts) {
    try {
        const count = Number(JSON.parse(facts)?.cpu_count);
        return count > 0 ? count : null;
    } catch {
        return null;
    }
}

/**
 * Counts for the Servers screen and the Runners overview.
 * @param {string} userId Owner
 * @param {number} nowSec Current unix time
 * @returns {Promise<{running: number, queued: number, today: {runs: number, failed: number}, recent: object[]}>} Summary
 */
async function getSummary(userId, nowSec = Math.floor(Date.now() / 1000)) {
    const open = await ownRuns(userId)
        .whereIn("ci_run.status", ["in_progress", "queued"])
        .select(["ci_run.status", "ci_run.started_at", "ci_run.queued_at"]);
    const live = open.filter((row) => !isStale(row, nowSec));

    const since = nowSec - DAY_SEC;
    const today = await ownRuns(userId)
        .whereRaw(`${TIME_SQL} >= ?`, [since])
        .select({ failed: R.knex.raw("coalesce(sum(case when ci_run.conclusion in ('failure', 'timed_out') then 1 else 0 end), 0)") })
        .count({ runs: "*" })
        .first();

    const rows = await ownRuns(userId)
        .select(LIST_COLUMNS)
        .orderByRaw(`${TIME_SQL} is null`)
        .orderByRaw(`${TIME_SQL} desc`)
        .orderBy("ci_run.id", "desc")
        .limit(5);

    return {
        running: live.filter((row) => row.status === "in_progress").length,
        queued: live.filter((row) => row.status === "queued").length,
        today: { runs: Number(today.runs), failed: Number(today.failed) },
        recent: await toPublicRuns(userId, rows, nowSec),
    };
}

/**
 * Delete runs whose latest known time is older than the retention period.
 * @param {number} keepDays Days to keep; below 1 keeps everything
 * @returns {Promise<void>}
 */
async function clearOldCiRuns(keepDays) {
    if (keepDays >= 1) {
        const limit = Math.floor(Date.now() / 1000) - keepDays * DAY_SEC;
        await R.knex("ci_run").whereRaw("coalesce(completed_at, started_at, queued_at) < ?", [limit]).delete();
        await R.knex("ci_workflow_run").where("created_at", "<", limit).delete();
    }
}

module.exports = {
    cleanClock,
    cleanOptions,
    clearOldCiRuns,
    cpuCountOf,
    getRun,
    getSummary,
    isStale,
    jobKey,
    listRuns,
    LIST_COLUMNS,
    loadHistories,
    median,
    ownRuns,
    parseList,
    readSteps,
    stepSeconds,
    TIME_SQL,
    toPublicRuns,
    usualFor,
    usualOfHistory,
};
