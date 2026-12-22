/**
 * Pure view helpers for the Runners area. Labels are en.json keys, translate them with $t.
 */

import { formatBytes } from "./util-servers";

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
 * Fold hourly busy time into a Monday-first week of the viewer's local hours.
 * @param {Array<[number, number, number]>} hours Hour start (unix seconds), busy seconds, waited count
 * @param {number} offsetMinutes Minutes the viewer's clock is ahead of UTC
 * @returns {{grid: number[][], waited: boolean[][], peak: ?{day: number, hour: number, busySeconds: number}}} Busy seconds and waited flag per day and hour
 */
export function foldHours(hours, offsetMinutes) {
    const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));
    const waited = Array.from({ length: 7 }, () => new Array(24).fill(false));
    for (const [ ts, busy, waitedCount ] of hours) {
        // Shifting the timestamp and reading it as UTC gives the viewer's wall clock
        const local = new Date((ts + offsetMinutes * 60) * 1000);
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
function firstString(value) {
    const one = Array.isArray(value) ? value[0] : value;
    return typeof one === "string" ? one : null;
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
    const serverId = Number.parseInt(firstString(query.server), 10);
    const page = Number.parseInt(firstString(query.page), 10);
    return {
        repo: repo || null,
        result: RESULTS.includes(result) ? result : null,
        serverId: Number.isInteger(serverId) && serverId > 0 ? serverId : null,
        flag: FLAGS.includes(flag) ? flag : null,
        // A job needs all three names; GitHub can send an empty workflow name, which is still a name
        job: repo && workflow !== null && jobName ? { workflow, job: jobName } : null,
        sort: SORTS.includes(sort) ? sort : "time",
        dir: firstString(query.dir) === "asc" ? "asc" : "desc",
        page: Number.isInteger(page) && page > 0 ? page : 1,
    };
}

/**
 * Write list options as an address query, leaving out defaults.
 * @param {object} options Options as parseQuery returns them
 * @returns {object} Route query
 */
export function toQuery(options) {
    const query = {};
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
