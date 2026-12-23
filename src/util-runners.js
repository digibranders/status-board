/**
 * Pure view helpers for the Runners area. Labels are en.json keys, translate them with $t.
 */

import { formatBytes } from "./util-servers";
import { localDay, localDayStart } from "./util-zone";

export const RUNNER_PAGES = [
    { to: "/runners", label: "Overview" },
    { to: "/runners/runs", label: "Runs" },
    { to: "/runners/repos", label: "Repos" },
    { to: "/runners/workflows", label: "Workflows" },
    { to: "/runners/capacity", label: "Capacity" },
    { to: "/runners/machines", label: "Machines" },
];

const STATES = {
    queued: { key: "queued", tone: "pending", icon: "clock", label: "Waiting" },
    running: { key: "running", tone: "accent", icon: "play", label: "Running" },
    stale: { key: "stale", tone: "neutral", icon: "question-circle", label: "Unknown result" },
    passed: { key: "passed", tone: "up", icon: "check-circle", label: "Passed" },
    failed: { key: "failed", tone: "down", icon: "times-circle", label: "Failed" },
    cancelled: { key: "cancelled", tone: "neutral", icon: "ban", label: "Cancelled" },
    other: { key: "other", tone: "neutral", icon: "question-circle", label: "Other" },
};

export const RELOAD_DEBOUNCE_MS = 500;

// en.json keys, Monday first like the grid of foldHours
export const WEEKDAY_KEYS = [
    "weekdayShortMon",
    "weekdayShortTue",
    "weekdayShortWed",
    "weekdayShortThu",
    "weekdayShortFri",
    "weekdayShortSat",
    "weekdayShortSun",
];

// Memory above this percent of the machine is heavy; the server uses the same share
export const HEAVY_PERCENT = 80;

/**
 * @param {string} repo Full name, owner/name
 * @returns {string} Address of the repo's page
 */
export function repoTo(repo) {
    return `/runners/repos/${repo.split("/").map(encodeURIComponent).join("/")}`;
}

/**
 * @param {{repo: string, workflowName: string, jobName: string}} job A job, or a run of it
 * @returns {{path: string, query: object}} Address of the job's page
 */
export function workflowTo({ repo, workflowName, jobName }) {
    return { path: "/runners/workflows/view",
        query: { repo,
            workflow: workflowName,
            job: jobName } };
}

/**
 * Run a function once after a quiet period; each call restarts the wait.
 * @param {Function} fn Function to run
 * @param {number} ms Quiet period in milliseconds
 * @returns {Function} The debounced function; its cancel() drops a pending run
 */
export function debounce(fn, ms = RELOAD_DEBOUNCE_MS) {
    let timer = null;
    const debounced = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            timer = null;
            fn();
        }, ms);
    };
    debounced.cancel = () => {
        clearTimeout(timer);
        timer = null;
    };
    return debounced;
}

/**
 * Describe how a run should look.
 * @param {{status: string, conclusion?: ?string, stale?: boolean}} run Run from the server
 * @returns {{key: string, tone: string, icon: string, label: string}} State, a copy that is safe to mutate
 */
export function runState(run) {
    if (run.status === "queued") {
        return { ...(run.stale ? STATES.stale : STATES.queued) };
    }
    if (run.status === "in_progress") {
        return { ...(run.stale ? STATES.stale : STATES.running) };
    }
    if (run.conclusion === "success") {
        return { ...STATES.passed };
    }
    if (run.conclusion === "failure" || run.conclusion === "timed_out") {
        return { ...STATES.failed };
    }
    if (run.conclusion === "cancelled") {
        return { ...STATES.cancelled };
    }
    return { ...STATES.other };
}

/**
 * How many times longer a slow run took than usual.
 * @param {{slow?: boolean, durationSeconds?: ?number, usualSeconds?: ?number}} run Run from the server
 * @returns {?string} For example "2.3x", or null when the run is not slow
 */
export function slowRatio(run) {
    if (!run.slow || !Number.isFinite(run.durationSeconds) || !(run.usualSeconds > 0)) {
        return null;
    }
    return `${(run.durationSeconds / run.usualSeconds).toFixed(1)}x`;
}

/**
 * Average CPU cores busy over a run.
 * @param {?number} cpuSeconds Total CPU time
 * @param {?number} durationSeconds Run length
 * @returns {?number} Cores, or null when either is missing or the run took no time
 */
export function avgCores(cpuSeconds, durationSeconds) {
    if (!Number.isFinite(cpuSeconds) || !(durationSeconds > 0)) {
        return null;
    }
    return cpuSeconds / durationSeconds;
}

/**
 * Peak memory as a share of the machine's memory.
 * @param {?number} memPeak Peak bytes used
 * @param {?number} memTotal Bytes installed
 * @returns {?number} 0 to 100, or null when either is missing
 */
export function memShare(memPeak, memTotal) {
    if (!Number.isFinite(memPeak) || !(memTotal > 0)) {
        return null;
    }
    return Math.min(100, (memPeak / memTotal) * 100);
}

/**
 * The address GitHub should send workflow_job events to.
 * @param {string} baseUrl Address of this Statusboard
 * @param {number} serverId Runner machine id
 * @returns {string} Webhook URL
 */
export function webhookUrl(baseUrl, serverId) {
    return `${baseUrl.replace(/\/+$/, "")}/api/github/webhook/${serverId}`;
}

/**
 * Place a bar on a lane, in percent of the lane width.
 * @param {number} start Bar start
 * @param {number} end Bar end
 * @param {number} from Lane start
 * @param {number} to Lane end
 * @returns {{left: number, width: number}} Percent values, width 0 when the bar lies outside the lane
 */
export function lanePosition(start, end, from, to) {
    const span = to - from;
    if (!(span > 0) || !Number.isFinite(start) || !Number.isFinite(end) || end < start || end < from || start > to) {
        return { left: 0, width: 0 };
    }
    const left = Math.max(0, ((start - from) / span) * 100);
    const right = Math.min(100, ((end - from) / span) * 100);
    const width = Math.max(0.4, right - left);
    return { left: Math.min(left, 100 - width), width };
}

/**
 * How far a running job is through its usual duration.
 * @param {number} elapsedSeconds Time the job has run
 * @param {?number} usualSeconds Usual duration of the job
 * @returns {?number} 0 to 100 rounded, or null without a usual time
 */
export function progressPercent(elapsedSeconds, usualSeconds) {
    if (!Number.isFinite(elapsedSeconds) || !(usualSeconds > 0)) {
        return null;
    }
    return Math.min(100, Math.max(0, Math.round((elapsedSeconds / usualSeconds) * 100)));
}

/**
 * A job duration: "58s", "3m 21s" or "1h 04m".
 * @param {?number} seconds Duration in seconds
 * @returns {string} Text, or "-" when the value is not a finite, non-negative number
 */
export function runDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) {
        return "-";
    }
    const total = Math.floor(seconds);
    const pad = (n) => String(n).padStart(2, "0");
    if (total < 60) {
        return `${total}s`;
    }
    if (total < 3600) {
        return `${Math.floor(total / 60)}m ${pad(total % 60)}s`;
    }
    return `${Math.floor(total / 3600)}h ${pad(Math.floor((total % 3600) / 60))}m`;
}

/**
 * @param {number|((ts: number) => number)} clock Minutes ahead of UTC, fixed or for a unix time
 * @returns {(ts: number) => number} Minutes ahead of UTC at a unix time
 */
function offsetOf(clock) {
    return typeof clock === "function" ? clock : () => clock;
}

/**
 * @param {number} ts Unix seconds
 * @param {number|((ts: number) => number)} clock Minutes the viewer's clock is ahead of UTC, fixed or for a unix time
 * @returns {Date} A date whose UTC fields read as the viewer's wall clock
 */
function wallClock(ts, clock) {
    return new Date((ts + offsetOf(clock)(ts) * 60) * 1000);
}

/**
 * Words for the busy time of one heatmap cell.
 * @param {number} seconds Busy seconds of the average machine
 * @param {number} days Days in the window, 7 or 30
 * @param {number} machines Runner machines the time is averaged over
 * @returns {[string, {min: number}]} En.json key and its params
 */
export function busyText(seconds, days, machines) {
    const params = { min: Math.round(seconds / 60) };
    if (days > 7) {
        return [ machines > 1 ? "busy {min} min per machine in total over the weeks shown" : "busy {min} min in total over the weeks shown", params ];
    }
    return [ machines > 1 ? "busy {min} of 60 min on average per machine" : "busy {min} of 60 min", params ];
}

/**
 * Fold hourly busy time into a Monday-first week of the viewer's local hours.
 * @param {Array<[number, number, number]>} hours Hour start (unix seconds), busy seconds, waited count
 * @param {number|((ts: number) => number)} clock Minutes the viewer's clock is ahead of UTC, fixed or for a unix time
 * @returns {{grid: number[][], waited: boolean[][], peak: ?{day: number, hour: number, busySeconds: number}}} Busy seconds and waited flag per day and hour
 */
export function foldHours(hours, clock) {
    const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));
    const waited = Array.from({ length: 7 }, () => new Array(24).fill(false));
    for (const [ ts, busy, waitedCount ] of hours) {
        const local = wallClock(ts, clock);
        const day = (local.getUTCDay() + 6) % 7;
        const hour = local.getUTCHours();
        grid[day][hour] += busy;
        if (waitedCount > 0) {
            waited[day][hour] = true;
        }
    }
    let peak = null;
    for (let day = 0; day < 7; day++) {
        for (let hour = 0; hour < 24; hour++) {
            if (grid[day][hour] > 0 && (peak === null || grid[day][hour] > peak.busySeconds)) {
                peak = { day, hour, busySeconds: grid[day][hour] };
            }
        }
    }
    return { grid, waited, peak };
}

/**
 * Words, number and link for one needs-attention item.
 * @param {{kind: string, repo: ?string, workflowName: ?string, jobName: ?string, value: number, detail: object}} item Item from the server
 * @returns {{icon: string, tone: string, title: Array, detail: Array, value: string, to: string}} Title and detail are [en.json key, params]
 */
export function attentionText(item) {
    const query = new URLSearchParams();
    const job = () => {
        query.set("repo", item.repo);
        query.set("workflow", item.workflowName);
        query.set("job", item.jobName);
    };
    const link = () => {
        const text = query.toString();
        return text ? `/runners/runs?${text}` : "/runners/runs";
    };
    const d = item.detail || {};
    if (item.kind === "slower") {
        job();
        return {
            icon: "clock",
            tone: "pending",
            title: [ "{repo}: {job} got slower", { repo: item.repo, job: item.jobName } ],
            detail: d.step && Number.isFinite(d.stepRatio)
                ? [ "Usual {usual}, recent runs about {recent}. The {step} step grew {ratio}x.", { usual: runDuration(d.usualSeconds), recent: runDuration(d.recentSeconds), step: d.step, ratio: d.stepRatio.toFixed(1) } ]
                : [ "Usual {usual}, recent runs about {recent}.", { usual: runDuration(d.usualSeconds), recent: runDuration(d.recentSeconds) } ],
            value: `${item.value.toFixed(1)}x`,
            to: link(),
        };
    }
    if (item.kind === "fails") {
        job();
        query.set("result", "failure");
        return {
            icon: "times-circle",
            tone: "down",
            title: [ "{repo}: {job} fails often", { repo: item.repo, job: item.jobName } ],
            detail: [ "{failed} of {total} runs failed", { failed: d.failed, total: d.total } ],
            value: `${Math.round(item.value)}%`,
            to: link(),
        };
    }
    if (item.kind === "memory") {
        if (item.repo) {
            query.set("repo", item.repo);
        }
        query.set("flag", "heavy");
        return {
            icon: "exclamation-triangle",
            tone: "down",
            title: item.repo ? [ "{repo}: memory near the limit", { repo: item.repo } ] : [ "Memory near the limit", {} ],
            detail: [ "Runs that came close to the memory limit: {count}", { count: d.count } ],
            value: formatBytes(item.value),
            to: link(),
        };
    }
    query.set("flag", "waited");
    return {
        icon: "stream",
        tone: "pending",
        title: [ "Jobs queue up", {} ],
        detail: [ "Jobs that waited over 2 minutes: {count}, mostly {from} to {to}", { count: d.count, from: hourClock(d.fromHour), to: hourClock(d.toHour) } ],
        value: runDuration(item.value),
        to: link(),
    };
}

/**
 * A percent for display.
 * @param {?number} value Percent, not yet rounded
 * @returns {string} Whole percent, "<1%" for a small positive value, "-" when unknown
 */
export function percentText(value) {
    if (!Number.isFinite(value)) {
        return "-";
    }
    return value > 0 && value < 1 ? "<1%" : `${Math.round(value)}%`;
}

/**
 * @param {number} hour 0 to 23
 * @returns {string} "HH:00"
 */
function hourClock(hour) {
    return `${String(hour).padStart(2, "0")}:00`;
}

export const SORTS = [ "time", "duration", "cpu", "mem", "wait" ];
export const FLAGS = [ "slow", "heavy", "waited" ];
export const RESULTS = [ "success", "failure", "cancelled", "running", "queued" ];

/**
 * @param {*} value A query value, which may be repeated in the address
 * @returns {?string} The first value when it is a string
 */
export function firstString(value) {
    const one = Array.isArray(value) ? value[0] : value;
    return typeof one === "string" ? one : null;
}

/**
 * @param {*} value A query value, which may be repeated in the address
 * @returns {?number} A positive whole number, or null for anything else
 */
export function wholeNumber(value) {
    const text = firstString(value);
    const number = /^\d+$/.test(text) ? Number(text) : 0;
    return Number.isSafeInteger(number) && number > 0 ? number : null;
}

/**
 * Read the address query, which is untrusted input, into list options.
 * @param {object} query Route query
 * @returns {{repo: ?string, result: ?string, serverId: ?number, flag: ?string, job: ?{workflow: string, job: string}, sort: string, dir: string, page: number}} Clean options
 */
export function parseQuery(query) {
    const repo = firstString(query.repo);
    const result = firstString(query.result);
    const sort = firstString(query.sort);
    const flag = firstString(query.flag);
    const workflow = firstString(query.workflow);
    const jobName = firstString(query.job);
    const options = {
        repo: repo || null,
        result: RESULTS.includes(result) ? result : null,
        serverId: wholeNumber(query.server),
        flag: FLAGS.includes(flag) ? flag : null,
        // A job needs all three names; GitHub can send an empty workflow name, which is still a name
        job: repo && workflow !== null && jobName ? { workflow, job: jobName } : null,
        sort: SORTS.includes(sort) ? sort : "time",
        dir: firstString(query.dir) === "asc" ? "asc" : "desc",
        page: wholeNumber(query.page) ?? 1,
    };
    // Flags, a chosen job and sorting are about single jobs, so an address with one of them shows the jobs
    return { ...options, view: firstString(query.view) === "jobs" || aboutJobs(options) ? "jobs" : "runs" };
}

/**
 * @param {object} options Options of the runs screen
 * @returns {boolean} True when one of them only makes sense for single jobs
 */
function aboutJobs(options) {
    return Boolean(options.flag || options.job) || options.sort !== "time" || options.dir !== "desc";
}

/**
 * Write list options as an address query, leaving out defaults.
 * @param {object} options Options as parseQuery returns them
 * @returns {object} Route query
 */
export function toQuery(options) {
    const query = {};
    if (options.view === "jobs" && !aboutJobs(options)) {
        query.view = "jobs";
    }
    if (options.repo) {
        query.repo = options.repo;
    }
    if (options.result) {
        query.result = options.result;
    }
    if (options.serverId) {
        query.server = String(options.serverId);
    }
    if (options.flag) {
        query.flag = options.flag;
    }
    if (options.job && options.repo) {
        query.workflow = options.job.workflow;
        query.job = options.job.job;
    }
    if (options.sort !== "time") {
        query.sort = options.sort;
    }
    if (options.dir !== "desc") {
        query.dir = options.dir;
    }
    if (options.page > 1) {
        query.page = String(options.page);
    }
    return query;
}

// A step is slow when it takes this many times its usual time; the server uses the same factor
export const SLOW_FACTOR = 1.5;

const DAY_SECONDS = 86400;
// The bar of a step change fills its cell at this many times the earlier time
const GROWTH_FULL = 8;
const DURATION_STEPS = [ 60, 120, 300, 600, 900, 1200, 1800, 3600, 7200, 14400, 28800, DAY_SECONDS ];
// The duration axis of a job never rises above this many times its usual time
const AXIS_USUAL_TIMES = 4;
const FAILED_CONCLUSIONS = [ "failure", "timed_out" ];

/**
 * @param {number} ts Unix seconds
 * @param {number|((ts: number) => number)} clock Minutes the viewer's clock is ahead of UTC, fixed or for a unix time
 * @returns {number} Unix seconds of the viewer's midnight at or before ts
 */
export function localMidnight(ts, clock) {
    const offset = offsetOf(clock);
    return localDayStart(localDay(ts, offset), offset);
}

/**
 * @param {number} ts Unix seconds
 * @param {number|((ts: number) => number)} clock Minutes the viewer's clock is ahead of UTC, fixed or for a unix time
 * @param {string} locale Language tag for the weekday and month names; English when it is not valid
 * @param {boolean} withMonth Day and short month ("23 Sep") for a long range, weekday and day ("Thu 17") otherwise
 * @returns {string} Label for the day
 */
export function dayLabel(ts, clock, locale = "en-US", withMonth = false) {
    const local = wallClock(ts, clock);
    const name = (tag) => {
        const part = withMonth ? { month: "short" } : { weekday: "short" };
        return local.toLocaleDateString(tag, { ...part,
            timeZone: "UTC" });
    };
    let word;
    try {
        word = name(locale);
    } catch (e) {
        word = name("en-US");
    }
    return withMonth ? `${local.getUTCDate()} ${word}` : `${word} ${local.getUTCDate()}`;
}

/**
 * @param {number} ts Unix seconds
 * @param {number|((ts: number) => number)} clock Minutes the viewer's clock is ahead of UTC, fixed or for a unix time
 * @returns {string} "HH:mm" on the viewer's clock
 */
export function clockText(ts, clock) {
    const local = wallClock(ts, clock);
    return `${String(local.getUTCHours()).padStart(2, "0")}:${String(local.getUTCMinutes()).padStart(2, "0")}`;
}

/**
 * @param {number} ts Time
 * @param {number} from Axis start
 * @param {number} to Axis end
 * @returns {number} Position in percent, held between 0 and 100
 */
export function timeShare(ts, from, to) {
    const span = to - from;
    return span > 0 ? Math.max(0, Math.min(100, ((ts - from) / span) * 100)) : 0;
}

/**
 * Day marks for a time axis: one per local day the window touches, thinned to fit.
 * @param {number} from Window start, unix seconds
 * @param {number} to Window end, unix seconds
 * @param {number|((ts: number) => number)} clock Minutes the viewer's clock is ahead of UTC, fixed or for a unix time
 * @param {number} maxLabels Most marks the axis can hold
 * @param {string} locale Language tag for the weekday and month names
 * @param {boolean} withMonth Label days with their short month
 * @returns {Array<{ts: number, pos: number, mid: number, label: string}>} pos is where the day starts and mid the middle of its part inside the window, both in percent
 */
export function dayTicks(from, to, clock, maxLabels, locale = "en-US", withMonth = false) {
    if (!(to - from > 0)) {
        return [];
    }
    const offset = offsetOf(clock);
    const first = localDay(from, offset);
    const last = localDay(to - 1, offset);
    const step = Math.max(1, Math.ceil((last - first + 1) / Math.max(1, maxLabels)));
    const ticks = [];
    for (let day = first; day <= last; day += step) {
        const t = localDayStart(day, offset);
        const start = Math.max(t, from);
        const end = Math.min(localDayStart(day + 1, offset), to);
        ticks.push({
            ts: t,
            pos: timeShare(t, from, to),
            mid: timeShare((start + end) / 2, from, to),
            label: dayLabel(start, clock, locale, withMonth),
        });
    }
    return ticks;
}

/**
 * @param {number} count Number of day bars
 * @returns {number} Label every n-th bar so about eight labels fit
 */
export function labelEvery(count) {
    return Math.max(1, Math.ceil(count / 8));
}

/**
 * Whether a day bar prints its count: always on a short range, only on days with failures on a long one.
 * @param {number} count Number of day bars
 * @param {number} failed Failed runs of this day
 * @returns {boolean} True when the count is printed above the bar
 */
export function barCountVisible(count, failed) {
    return count <= 8 || failed > 0;
}

/**
 * @param {?number} runs Runs in the window
 * @param {number} days Days in the window
 * @returns {?number} Runs a day, rounded, or null below one a day
 */
export function perDay(runs, days) {
    if (!Number.isFinite(runs) || !(days > 0)) {
        return null;
    }
    const n = Math.round(runs / days);
    return n >= 1 ? n : null;
}

/**
 * @param {Array<[number, number, number]>} days Day buckets [dayStart, runs, failed]
 * @returns {number} Failed runs over all buckets
 */
export function failedFromDays(days) {
    return days.reduce((sum, day) => sum + day[2], 0);
}

/**
 * @param {{conclusion: ?string, slow: boolean}} point One run of one job
 * @returns {"failed"|"slow"|"passed"} Mark kind; any other conclusion counts as passed
 */
export function pointKind(point) {
    if (FAILED_CONCLUSIONS.includes(point.conclusion)) {
        return "failed";
    }
    return point.slow ? "slow" : "passed";
}

/**
 * @param {?number} seconds Longest duration to show
 * @returns {number} Axis end: the next round duration at or above it
 */
export function niceMax(seconds) {
    if (!(seconds > 0)) {
        return DURATION_STEPS[0];
    }
    return DURATION_STEPS.find((step) => step >= seconds) ?? Math.ceil(seconds / DAY_SECONDS) * DAY_SECONDS;
}

/**
 * Top of the duration axis. One run that hung for hours must not flatten the normal ones, so with a usual time
 * the axis stops at 4 times it; a longer run is drawn on the top line.
 * @param {number} longest Longest duration in the window, 0 without runs
 * @param {?number} usualSeconds Usual duration, the value the reference line shows
 * @returns {number} Axis end
 */
export function axisTop(longest, usualSeconds) {
    if (!(usualSeconds > 0)) {
        return niceMax(longest);
    }
    return niceMax(Math.min(Math.max(longest, usualSeconds), usualSeconds * AXIS_USUAL_TIMES));
}

/**
 * @param {?number} usualSeconds Usual duration of the whole window
 * @param {?{detail: {usualSeconds: number}}} slower The slower finding of the job
 * @returns {?number} The usual the page shows: the baseline of the "slower" sentence when there is one
 */
export function usualShown(usualSeconds, slower) {
    return slower ? slower.detail.usualSeconds : usualSeconds;
}

/**
 * Roving focus on the scatter.
 * @param {number} count Number of runs
 * @param {number} index Run that has focus, or -1 for none
 * @param {string} key Key pressed
 * @returns {number} Index to move to; -1 without runs, the same index for any other key
 */
export function markStep(count, index, key) {
    if (count <= 0) {
        return -1;
    }
    const last = count - 1;
    const at = Math.min(Math.max(index, 0), last);
    switch (key) {
        case "ArrowLeft":
            return Math.max(at - 1, 0);
        case "ArrowRight":
            return Math.min(at + 1, last);
        case "Home":
            return 0;
        case "End":
            return last;
        default:
            return at;
    }
}

/**
 * @param {?number} value Value of one bar
 * @param {number} max Largest value on the lane
 * @returns {?number} Height in percent held at 100, or null when the value or the scale is missing
 */
export function barPercent(value, max) {
    if (!Number.isFinite(value) || !(max > 0)) {
        return null;
    }
    return Math.max(0, Math.min(100, (value / max) * 100));
}

/**
 * @param {number} growth Times the earlier duration
 * @returns {number} Bar width in percent of its cell, never below 2
 */
export function growthBar(growth) {
    return Math.max(2, Math.min(100, (growth / GROWTH_FULL) * 100));
}

/**
 * @param {string[]} labels Axis labels, set in a monospace font
 * @param {number} labelPx Font size of the labels in pixels
 * @returns {number} Width in pixels the left gutter needs: the longest label plus room on both sides
 */
export function axisGutter(labels, labelPx) {
    const longest = Math.max(0, ...labels.map((l) => l.length));
    return Math.ceil(longest * 0.6 * labelPx) + 14;
}

/**
 * @param {number} percent Position on the time axis, 0 to 100
 * @param {number} left Left end of the plot area in pixels
 * @param {number} right Right end of the plot area in pixels
 * @returns {number} Position in pixels
 */
export function plotX(percent, left, right) {
    return left + (percent / 100) * (right - left);
}

/**
 * Where a bar sits when the plot area is split into one equal slot per bar.
 * @param {number} index Bar number, from 0
 * @param {number} count Number of bars
 * @param {number} left Left end of the plot area in pixels
 * @param {number} right Right end of the plot area in pixels
 * @param {number} maxWidth Widest a bar may be, in pixels
 * @returns {{x: number, width: number}} Left edge and width in pixels
 */
export function barLayout(index, count, left, right, maxWidth) {
    if (!(count > 0)) {
        return { x: left,
            width: 0 };
    }
    const slot = (right - left) / count;
    const width = Math.min(maxWidth, slot * 0.64);
    return { x: left + slot * index + (slot - width) / 2,
        width };
}

/**
 * @param {number} most Largest count to show
 * @returns {{max: number, ticks: number[]}} Top of the scale, a multiple of 4 so the half is whole, and the grid values
 */
export function countScale(most) {
    const max = Math.max(4, Math.ceil(most / 4) * 4);
    return { max,
        ticks: [ 0, max / 2, max ] };
}

/**
 * @param {number} count A number of things
 * @param {string} one en.json key worded for exactly one
 * @param {string} many en.json key worded for any other number
 * @returns {string} The key to use
 */
export function pluralKey(count, one, many) {
    return count === 1 ? one : many;
}

const EVENT_LABELS = {
    push: "Push",
    pull_request: "Pull request",
    workflow_dispatch: "Manual run",
    schedule: "Schedule",
};

/**
 * What started a workflow run.
 * @param {?string} event Event name from GitHub
 * @returns {string} en.json key for the common events, the name in words for the rest, empty when unknown
 */
export function eventLabel(event) {
    return EVENT_LABELS[event] ?? (event || "").replaceAll("_", " ");
}

/**
 * Steps for the run page: what GitHub says now when it can be asked, with the usual times from the stored steps.
 * @param {object[]} stored Steps of the stored job, empty until it ends
 * @param {object[]} live Steps from GitHub, empty without a token
 * @param {number} nowSec Current unix time
 * @returns {object[]} Steps with status, seconds, usualSeconds and slow
 */
export function mergeSteps(stored, live, nowSec) {
    if (live.length === 0) {
        return stored.map((step) => ({ ...step, status: "completed" }));
    }
    const byNumber = new Map(stored.map((step) => [ step.number, step ]));
    return live.map((step) => {
        const known = byNumber.get(step.number);
        const end = step.status === "in_progress" ? nowSec : step.completedAt;
        return {
            ...step,
            seconds: Number.isFinite(step.startedAt) && Number.isFinite(end) ? Math.max(0, end - step.startedAt) : null,
            usualSeconds: known?.usualSeconds ?? null,
            slow: known?.slow ?? false,
        };
    });
}

/**
 * How a step, or a job in the list of a run, should look.
 * @param {{status: string, conclusion: ?string, stale?: boolean}} step Step from mergeSteps, or a job
 * @returns {{icon: string, tone: string, label: string}} Icon, tone and en.json key
 */
export function stepState(step) {
    if (step.stale) {
        const { icon, tone, label } = runState(step);
        return { icon, tone, label };
    }
    if (step.status === "in_progress") {
        return { icon: "spinner", tone: "accent", label: "Running" };
    }
    if (step.status !== "completed") {
        return { icon: "clock", tone: "neutral", label: "Waiting" };
    }
    if (step.conclusion === "skipped") {
        return { icon: "ban", tone: "neutral", label: "Skipped" };
    }
    const { icon, tone, label } = runState(step);
    return { icon, tone, label };
}

export const MAX_MATCHES = 200;

/**
 * Find a text in every step of a log, ignoring case.
 * @param {Array<{number: number, lines: Array<{text: string}>}>} steps Steps of the log
 * @param {string} query What to look for
 * @returns {Map<number, {count: number, lines: object[]}>} For each step with a match, how many lines match and the first MAX_MATCHES
 */
export function searchLog(steps, query) {
    const wanted = query.trim().toLowerCase();
    const found = new Map();
    if (wanted === "") {
        return found;
    }
    for (const step of steps) {
        const lines = step.lines.filter((line) => line.text.toLowerCase().includes(wanted));
        if (lines.length > 0) {
            found.set(step.number, { count: lines.length, lines: lines.slice(0, MAX_MATCHES) });
        }
    }
    return found;
}

/**
 * Cut a line around the matches of a search, so they can be marked.
 * @param {string} text Line
 * @param {string} query What was searched
 * @returns {Array<{text: string, hit: boolean}>} Pieces that together are the line
 */
export function markMatches(text, query) {
    const wanted = query.trim().toLowerCase();
    const lower = text.toLowerCase();
    // A few letters change length in lower case, and the pieces would be cut in the wrong place
    if (wanted === "" || lower.length !== text.length) {
        return [{ text, hit: false }];
    }
    const pieces = [];
    let from = 0;
    for (let at = lower.indexOf(wanted); at !== -1; at = lower.indexOf(wanted, from)) {
        if (at > from) {
            pieces.push({ text: text.slice(from, at), hit: false });
        }
        from = at + wanted.length;
        pieces.push({ text: text.slice(at, from), hit: true });
    }
    if (from < text.length) {
        pieces.push({ text: text.slice(from), hit: false });
    }
    return pieces;
}
