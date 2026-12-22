const { USUAL_WINDOW } = require("./constants");
const { jobKey, LIST_COLUMNS, loadHistories, ownRuns, toPublicRuns, usualFor, usualOfHistory } = require("./queries");

const HOUR_SEC = 3600;
const DAY_SEC = 86400;
const LOAD_CAP = 20000;
const TREND_RUNS = 20;

/**
 * @param {*} options Options from a browser
 * @returns {number} 7 or 30; anything else is 7
 */
function cleanDays(options) {
    return options?.days === 30 ? 30 : 7;
}

/**
 * @param {*} options Options from a browser
 * @returns {number} Minutes east of UTC, an integer from -720 to 840; anything else is 0
 */
function cleanOffset(options) {
    const offset = options?.offsetMinutes;
    return Number.isInteger(offset) && offset >= -720 && offset <= 840 ? offset : 0;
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
 * @param {object[]} runs Finished PublicRuns
 * @returns {number} Percent of runs that failed or timed out; cancelled runs count in the total only
 */
function failedShareOf(runs) {
    const failed = runs.filter((r) => r.conclusion === "failure" || r.conclusion === "timed_out").length;
    return (failed / runs.length) * 100;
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
 * Where the runner time of the last days went, by repo.
 * @param {string} userId Owner
 * @param {{days?: number}} options days is 7 or 30, anything else means 7
 * @param {number} nowSec Current unix time
 * @returns {Promise<{totalSeconds: number, totalRuns: number, repos: object[]}>} Repos, biggest first
 */
async function getRepos(userId, options, nowSec) {
    const runs = await loadFinished(userId, cleanDays(options), nowSec);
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
    return { totalSeconds, totalRuns: runs.length, repos };
}

/**
 * Every job (repo, workflow, job name) that ran in the last days.
 * @param {string} userId Owner
 * @param {{days?: number}} options days is 7 or 30, anything else means 7
 * @param {number} nowSec Current unix time
 * @returns {Promise<{jobs: object[]}>} Jobs by repo, workflow and job name
 */
async function getWorkflows(userId, options, nowSec) {
    const runs = await loadFinished(userId, cleanDays(options), nowSec);
    const groups = [...groupBy(runs, (r) => JSON.stringify([r.repo, r.workflowName, r.jobName])).values()];
    const histories = await loadHistories(
        userId,
        groups.map((g) => ({ repo: g[0].repo, workflow_name: g[0].workflowName, job_name: g[0].jobName }))
    );
    const jobs = groups.map((group) => ({
        repo: group[0].repo,
        workflowName: group[0].workflowName,
        jobName: group[0].jobName,
        runs: group.length,
        // The job's own usual, as on its run page: its last successes of any age, not only those in the range
        usualSeconds: usualOfHistory(histories.get(jobKey({ repo: group[0].repo, workflow_name: group[0].workflowName, job_name: group[0].jobName }))),
        worstSeconds: Math.max(...group.map((r) => r.durationSeconds)),
        failedShare: failedShareOf(group),
        memPeak: memPeakOf(group),
        trend: group.slice(-TREND_RUNS).map((r) => r.durationSeconds),
    }));
    jobs.sort((a, b) => a.repo.localeCompare(b.repo) || a.workflowName.localeCompare(b.workflowName) || a.jobName.localeCompare(b.jobName));
    return { jobs };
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

module.exports = { cleanOffset, getCapacity, getRepos, getWorkflows };
