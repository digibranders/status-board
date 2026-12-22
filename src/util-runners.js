/**
 * Pure view helpers for the Runners area. Labels are en.json keys, translate them with $t.
 */

export const RUNNER_PAGES = [
    { to: "/runners", label: "Overview" },
    { to: "/runners/runs", label: "Runs" },
    { to: "/runners/machines", label: "Machines" },
];

const STATES = {
    queued: { key: "queued", tone: "pending", icon: "clock", label: "Waiting" },
    running: { key: "running", tone: "accent", icon: "play", label: "Running" },
    stale: { key: "stale", tone: "neutral", icon: "question-circle", label: "Unknown result" },
    passed: { key: "passed", tone: "up", icon: "check-circle", label: "Passed" },
    failed: { key: "failed", tone: "down", icon: "times-circle", label: "Failed" },
    cancelled: { key: "cancelled", tone: "neutral", icon: "ban", label: "Cancelled" },
};

/**
 * Describe how a run should look.
 * @param {{status: string, conclusion?: ?string, stale?: boolean}} run Run from the server
 * @returns {{key: string, tone: string, icon: string, label: string}} State, a copy that is safe to mutate
 */
export function runState(run) {
    if (run.status === "queued") {
        return { ...STATES.queued };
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
    return { ...STATES.cancelled };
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
