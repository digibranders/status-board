const { USUAL_WINDOW } = require("./constants");
const { slowerOf } = require("./attention");
const {
    cleanOffset,
    jobKey,
    LIST_COLUMNS,
    loadHistories,
    ownRuns,
    readSteps,
    TIME_SQL,
    toPublicRuns,
    usualFor,
    usualOfHistory,
} = require("./queries");

const HOUR_SEC = 3600;
const DAY_SEC = 86400;
const LOAD_CAP = 20000;
const TREND_RUNS = 20;
const RECENT_RUNS = 10;
const WORKFLOW_DAYS = [7, 30, 90];

/**
 * @param {*} options Options from a browser
 * @returns {number} 7 or 30; anything else is 7
 */
function cleanDays(options) {
    return options?.days === 30 ? 30 : 7;
}

/**
 * Runs that ended inside the window or are still open, as PublicRuns, oldest start first.
 * @param {string} userId Owner
 * @param {number} from Start of the window, unix seconds
 * @param {number} nowSec Current unix time
 * @returns {Promise<object[]>} PublicRuns that started and ended no earlier than from
 */
async function loadRuns(userId, from, nowSec) {
    // shortcut: reads up to 20000 runs of the window in memory, so the sums miss the oldest runs past that; move them into SQL when a user has more.
    const rows = await ownRuns(userId)
        .whereNotNull("ci_run.started_at")
        .where((q) => q.where("ci_run.completed_at", ">=", from).orWhereNull("ci_run.completed_at"))
        .select(LIST_COLUMNS)
        .orderBy([
            { column: "ci_run.started_at", order: "desc" },
            { column: "ci_run.id", order: "desc" },
        ])
        .limit(LOAD_CAP);
    // Newest first so the cap drops the oldest runs; the callers want oldest first
    return toPublicRuns(userId, rows.reverse(), nowSec);
}

/**
 * Completed runs with a duration that started in the last days, oldest first.
 * @param {string} userId Owner
 * @param {number} days 7 or 30
 * @param {number} nowSec Current unix time
 * @returns {Promise<object[]>} PublicRuns
 */
async function loadFinished(userId, days, nowSec) {
    const from = nowSec - days * DAY_SEC;
    const runs = await loadRuns(userId, from, nowSec);
    return runs.filter((r) => r.status === "completed" && r.durationSeconds !== null && r.startedAt >= from);
}

/**
 * @param {object[]} runs Finished PublicRuns, oldest first
 * @returns {?number} Median duration of the latest successes, null when there are too few
 */
function usualOf(runs) {
    const ok = runs.filter((r) => r.conclusion === "success");
    return usualFor(ok.slice(-USUAL_WINDOW).map((r) => r.durationSeconds));
}

/**
 * @param {object} run Finished PublicRun
 * @returns {boolean} True for a failed or timed out run; cancelled runs are not failures
 */
function isFailed(run) {
    return run.conclusion === "failure" || run.conclusion === "timed_out";
}

/**
 * @param {object[]} runs Finished PublicRuns
 * @returns {number} Percent of runs that failed or timed out; cancelled runs count in the total only
 */
function failedShareOf(runs) {
    return (runs.filter(isFailed).length / runs.length) * 100;
}

/**
 * @param {object[]} runs PublicRuns
 * @returns {?number} Highest memory peak, null when no run has one
 */
function memPeakOf(runs) {
    const peaks = runs.map((r) => r.memPeak).filter((peak) => peak !== null);
    return peaks.length ? Math.max(...peaks) : null;
}

/**
 * @param {object[]} runs Runs
 * @param {(run: object) => string} keyOf Grouping key
 * @returns {Map<string, object[]>} Runs by key, in input order
 */
function groupBy(runs, keyOf) {
    const groups = new Map();
    for (const run of runs) {
        const key = keyOf(run);
        const group = groups.get(key);
        if (group) {
            group.push(run);
        } else {
            groups.set(key, [run]);
        }
    }
    return groups;
}

/**
 * Per-repo rows of finished runs.
 * @param {object[]} runs Finished PublicRuns, oldest first
 * @returns {{totalSeconds: number, repos: object[]}} Repos, biggest first
 */
function repoRows(runs) {
    const totalSeconds = runs.reduce((sum, r) => sum + r.durationSeconds, 0);
    const repos = [...groupBy(runs, (r) => r.repo)].map(([repo, group]) => {
        const seconds = group.reduce((sum, r) => sum + r.durationSeconds, 0);
        return {
            repo,
            seconds,
            share: totalSeconds > 0 ? (seconds / totalSeconds) * 100 : 0,
            runs: group.length,
            usualSeconds: usualOf(group),
            failedShare: failedShareOf(group),
            memPeak: memPeakOf(group),
            heavy: group.filter((r) => r.heavy).length,
        };
    });
    repos.sort((a, b) => b.seconds - a.seconds || a.repo.localeCompare(b.repo));
    return { totalSeconds, repos };
}

/**
 * @param {object[]} group Finished PublicRuns of one job, oldest first, at least one
 * @param {object[]} history Successful runs of the job of any age, oldest first
 * @returns {object} The job's row
 */
function jobRow(group, history) {
    return {
        repo: group[0].repo,
        workflowName: group[0].workflowName,
        jobName: group[0].jobName,
        runs: group.length,
        // The job's own usual, as on its run page: its last successes of any age, not only those in the range
        usualSeconds: usualOfHistory(history),
        worstSeconds: Math.max(...group.map((r) => r.durationSeconds)),
        failedShare: failedShareOf(group),
        memPeak: memPeakOf(group),
        trend: group.slice(-TREND_RUNS).map((r) => r.durationSeconds),
    };
}

/**
 * Per-job rows of finished runs.
 * @param {string} userId Owner
 * @param {object[]} runs Finished PublicRuns, oldest first
 * @returns {Promise<object[]>} Jobs by repo, workflow and job name
 */
async function jobRows(userId, runs) {
    const groups = [...groupBy(runs, (r) => JSON.stringify([r.repo, r.workflowName, r.jobName])).values()];
    const histories = await loadHistories(
        userId,
        groups.map((g) => ({ repo: g[0].repo, workflow_name: g[0].workflowName, job_name: g[0].jobName }))
    );
    const jobs = groups.map((group) =>
        jobRow(
            group,
            histories.get(
                jobKey({ repo: group[0].repo, workflow_name: group[0].workflowName, job_name: group[0].jobName })
            )
        )
    );
    jobs.sort(
        (a, b) =>
            a.repo.localeCompare(b.repo) ||
            a.workflowName.localeCompare(b.workflowName) ||
            a.jobName.localeCompare(b.jobName)
    );
    return jobs;
}

/**
 * Where the runner time of the last days went, by repo.
 * @param {string} userId Owner
 * @param {{days?: number}} options days is 7 or 30, anything else means 7
 * @param {number} nowSec Current unix time
 * @returns {Promise<{totalSeconds: number, totalRuns: number, repos: object[]}>} Repos, biggest first
 */
async function getRepos(userId, options, nowSec) {
    const runs = await loadFinished(userId, cleanDays(options), nowSec);
    return { ...repoRows(runs), totalRuns: runs.length };
}

/**
 * Every job (repo, workflow, job name) that ran in the last days.
 * @param {string} userId Owner
 * @param {{days?: number}} options days is 7 or 30, anything else means 7
 * @param {number} nowSec Current unix time
 * @returns {Promise<{jobs: object[]}>} Jobs by repo, workflow and job name
 */
async function getWorkflows(userId, options, nowSec) {
    return { jobs: await jobRows(userId, await loadFinished(userId, cleanDays(options), nowSec)) };
}

/**
 * The newest runs matching a filter, in any state and of any age.
 * @param {string} userId Owner
 * @param {object} where ci_run column filters
 * @param {number} nowSec Current unix time
 * @returns {Promise<object[]>} PublicRuns, newest first
 */
async function recentRuns(userId, where, nowSec) {
    const rows = await ownRuns(userId)
        .where(where)
        .select(LIST_COLUMNS)
        .orderByRaw(`${TIME_SQL} desc`)
        .orderBy("ci_run.id", "desc")
        .limit(RECENT_RUNS);
    return toPublicRuns(userId, rows, nowSec);
}

/**
 * @param {string} userId Owner
 * @param {object} where ci_run column filters
 * @returns {Promise<boolean>} True when the user owns at least one run matching the filter
 */
async function hasRuns(userId, where) {
    return Boolean(await ownRuns(userId).where(where).first("ci_run.id"));
}

/**
 * One bucket per local calendar day the window touches, oldest first, ending with the day that holds now.
 * @param {object[]} runs Finished PublicRuns that started inside the window
 * @param {number} from Start of the window, unix seconds
 * @param {number} shiftSec Seconds the viewer's clock is ahead of UTC
 * @param {number} nowSec Current unix time
 * @returns {Array<[number, number, number]>} [local midnight in unix seconds, runs, failed]; the first day is partial when the window starts mid-day
 */
function dayBuckets(runs, from, shiftSec, nowSec) {
    const first = Math.floor((from + shiftSec) / DAY_SEC);
    // The instant of a local midnight still belongs to the day that just ended, so a window of whole days gives exactly that many buckets
    const last = Math.floor((nowSec - 1 + shiftSec) / DAY_SEC);
    const buckets = Array.from({ length: last - first + 1 }, (_, i) => [(first + i) * DAY_SEC - shiftSec, 0, 0]);
    for (const run of runs) {
        // A start after now (clock skew) lands in the last day, so no counted run goes missing
        const bucket = buckets[Math.min(Math.floor((run.startedAt + shiftSec) / DAY_SEC) - first, buckets.length - 1)];
        bucket[1]++;
        bucket[2] += isFailed(run) ? 1 : 0;
    }
    return buckets;
}

/**
 * One repo: its totals for the window, a bucket per local day the window touches, its jobs and its newest runs.
 * @param {string} userId Owner
 * @param {string} repo Repo name
 * @param {{days?: number, offsetMinutes?: number}} options days is 7 or 30, anything else means 7; offsetMinutes is the viewer's minutes east of UTC
 * @param {number} nowSec Current unix time
 * @returns {Promise<object>} runs, seconds, share, failedShare, usualSeconds, days, jobs, recent
 * @throws {Error} Repo not found, when the user has no run of the repo at all
 */
async function getRepo(userId, repo, options, nowSec) {
    if (!(await hasRuns(userId, { "ci_run.repo": repo }))) {
        throw new Error("Repo not found");
    }
    const days = cleanDays(options);
    const finished = await loadFinished(userId, days, nowSec);
    const own = finished.filter((r) => r.repo === repo);
    const row = repoRows(finished).repos.find((r) => r.repo === repo) ?? {
        seconds: 0,
        share: 0,
        runs: 0,
        usualSeconds: null,
        failedShare: 0,
    };
    return {
        runs: row.runs,
        seconds: row.seconds,
        share: row.share,
        failedShare: row.failedShare,
        usualSeconds: row.usualSeconds,
        days: dayBuckets(own, nowSec - days * DAY_SEC, cleanOffset(options) * 60, nowSec),
        jobs: await jobRows(userId, own),
        recent: await recentRuns(userId, { "ci_run.repo": repo }, nowSec),
    };
}

/**
 * Median of each step name over a group of runs.
 * @param {object[]} runs PublicRuns with steps as {name, seconds}[]
 * @returns {Map<string, ?number>} Usual seconds by step name, null when under USUAL_MIN runs have the step
 */
function stepUsuals(runs) {
    const seconds = new Map();
    for (const run of runs) {
        // One value per run and name: a name repeated inside a run counts as the sum of its occurrences
        const perName = new Map();
        for (const step of run.steps) {
            if (Number.isFinite(step.seconds)) {
                perName.set(step.name, (perName.get(step.name) ?? 0) + step.seconds);
            }
        }
        for (const [name, total] of perName) {
            seconds.set(name, [...(seconds.get(name) ?? []), total]);
        }
    }
    return new Map([...seconds].map(([name, list]) => [name, usualFor(list)]));
}

/**
 * Each step of a job against the same step in the runs before.
 * @param {object[]} runs The latest successes of the job, oldest first, with steps; the newest USUAL_WINDOW against the USUAL_WINDOW before them
 * @returns {object[]} {name, usualSeconds, earlierSeconds, growth}, the most grown first, steps without a growth last
 */
function stepGrowth(runs) {
    const now = stepUsuals(runs.slice(-USUAL_WINDOW));
    const before = stepUsuals(runs.slice(-2 * USUAL_WINDOW, -USUAL_WINDOW));
    return [...new Set([...now.keys(), ...before.keys()])]
        .map((name) => {
            const usualSeconds = now.get(name) ?? null;
            const earlierSeconds = before.get(name) ?? null;
            const growth =
                usualSeconds !== null && earlierSeconds
                    ? Math.round((usualSeconds / earlierSeconds) * 100) / 100
                    : null;
            return { name, usualSeconds, earlierSeconds, growth };
        })
        .sort((a, b) => (b.growth ?? -Infinity) - (a.growth ?? -Infinity) || a.name.localeCompare(b.name));
}

/**
 * One job: its numbers for the window, a point per run, its steps against the runs before and its newest runs.
 * @param {string} userId Owner
 * @param {{repo: string, workflowName: string, jobName: string, days?: number}} options days is 7, 30 or 90, anything else means 30
 * @param {number} nowSec Current unix time
 * @returns {Promise<object>} usualSeconds, worstSeconds, runs, failedShare, slower, points, steps, recent
 * @throws {Error} Workflow not found, when the user has no run of the job at all
 */
async function getWorkflow(userId, { repo, workflowName, jobName, days }, nowSec) {
    const where = { "ci_run.repo": repo, "ci_run.workflow_name": workflowName, "ci_run.job_name": jobName };
    if (!(await hasRuns(userId, where))) {
        throw new Error("Workflow not found");
    }
    const from = nowSec - (WORKFLOW_DAYS.includes(days) ? days : 30) * DAY_SEC;
    // shortcut: reads up to 20000 runs of the window in memory, so the points miss the oldest runs past that; thin them out in SQL when a job has more.
    const rows = await ownRuns(userId)
        .where(where)
        .where("ci_run.status", "completed")
        .where("ci_run.started_at", ">=", from)
        .select(LIST_COLUMNS)
        .orderBy([
            { column: "ci_run.started_at", order: "desc" },
            { column: "ci_run.id", order: "desc" },
        ])
        .limit(LOAD_CAP);
    const runs = (await toPublicRuns(userId, rows.reverse(), nowSec)).filter((r) => r.durationSeconds !== null);

    const key = { repo, workflow_name: workflowName, job_name: jobName };
    const history = (await loadHistories(userId, [key])).get(jobKey(key));
    // Only the steps of the runs the comparison reads, not of the job's whole history
    const latest = await ownRuns(userId)
        .whereIn(
            "ci_run.id",
            history.slice(-2 * USUAL_WINDOW).map((h) => h.id)
        )
        .select([...LIST_COLUMNS, "ci_run.steps"])
        .orderBy([
            { column: "ci_run.started_at", order: "asc" },
            { column: "ci_run.id", order: "asc" },
        ]);
    const withSteps = (await toPublicRuns(userId, latest, nowSec)).map((run, i) => ({
        ...run,
        steps: readSteps(latest[i].steps),
    }));
    const row = runs.length > 0 ? jobRow(runs, history) : null;

    return {
        usualSeconds: usualOfHistory(history),
        worstSeconds: row?.worstSeconds ?? 0,
        runs: runs.length,
        failedShare: row?.failedShare ?? 0,
        slower: slowerOf(withSteps, nowSec),
        points: runs.map((r) => ({
            id: r.id,
            startedAt: r.startedAt,
            durationSeconds: r.durationSeconds,
            conclusion: r.conclusion,
            slow: r.slow,
            cpuSeconds: r.cpuSeconds,
            memPeak: r.memPeak,
            memTotal: r.memTotal,
            heavy: r.heavy,
        })),
        steps: stepGrowth(withSteps),
        recent: await recentRuns(userId, where, nowSec),
    };
}

/**
 * How busy the runner was, hour by hour.
 * @param {string} userId Owner
 * @param {{days?: number, offsetMinutes?: number}} options days is 7 or 30, anything else means 7; offsetMinutes is the viewer's minutes east of UTC and aligns the hours to the viewer's clock
 * @param {number} nowSec Current unix time
 * @returns {Promise<object>} Totals and hours as [hourStartTs, busySeconds, waitedCount]
 */
async function getCapacity(userId, options, nowSec) {
    const days = cleanDays(options);
    const count = days * 24;
    const shift = cleanOffset(options) * 60;
    // Buckets are the viewer's clock hours, so their UTC starts can sit on :30 or :15
    const end = (Math.floor((nowSec + shift) / HOUR_SEC) + 1) * HOUR_SEC - shift;
    const start = end - count * HOUR_SEC;
    const busy = new Array(count).fill(0);
    const waited = new Array(count).fill(0);
    let totalRuns = 0;
    let longestWaitSeconds = 0;

    // shortcut: sums busy time across machines, so busy percent is only right with one runner machine; split per machine when a second one is in use.
    for (const run of await loadRuns(userId, start, nowSec)) {
        if (run.stale) {
            continue;
        }
        if (run.startedAt >= start && run.startedAt < end) {
            totalRuns++;
        }
        const wait = run.waitSeconds;
        if (wait !== null && wait > 0 && run.queuedAt >= start && run.queuedAt < end) {
            longestWaitSeconds = Math.max(longestWaitSeconds, wait);
        }
        if (run.waited && run.queuedAt >= start && run.queuedAt < end) {
            waited[Math.floor((run.queuedAt - start) / HOUR_SEC)]++;
        }
        const stop = run.status === "completed" ? run.completedAt : nowSec;
        const from = Math.max(run.startedAt, start);
        const to = Math.min(stop, end);
        for (let i = Math.floor((from - start) / HOUR_SEC); i < count && start + i * HOUR_SEC < to; i++) {
            busy[i] += Math.min(to, start + (i + 1) * HOUR_SEC) - Math.max(from, start + i * HOUR_SEC);
        }
    }

    return {
        busySeconds: busy.reduce((sum, b) => sum + b, 0),
        windowSeconds: days * DAY_SEC,
        waitedCount: waited.reduce((sum, w) => sum + w, 0),
        totalRuns,
        longestWaitSeconds,
        hours: busy.map((busySeconds, i) => [start + i * HOUR_SEC, busySeconds, waited[i]]),
    };
}

module.exports = { cleanOffset, getCapacity, getRepo, getRepos, getWorkflow, getWorkflows };
