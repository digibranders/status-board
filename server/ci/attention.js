const { USUAL_WINDOW, SLOW_FACTOR, WAIT_FLAG_SEC } = require("./constants");
const { cleanClock, jobKey, LIST_COLUMNS, median, ownRuns, readSteps, stepSeconds, toPublicRuns, usualFor } = require("./queries");

const DAY_SEC = 86400;
const WEEK_SEC = 7 * DAY_SEC;
const LOAD_SEC = 30 * DAY_SEC;
const JOB_CAP = 500;
const MAX_ITEMS = 5;
const RECENT = 4;
const FAIL_MIN_RUNS = 5;
const FAIL_MIN_FAILED = 2;
const FAIL_MIN_PERCENT = 10;
const QUEUE_MIN_WAITS = 5;
const KIND_ORDER = ["slower", "fails", "memory", "queue"];

/**
 * The step whose median over the recent runs grew most against the earlier runs.
 * @param {object[]} recent The recent runs
 * @param {object[]} earlier The runs before them
 * @returns {{step: ?string, stepRatio: ?number}} Step name and ratio, both null when no step can be compared
 */
function grownStep(recent, earlier) {
    const before = stepSeconds(earlier, median);
    let best = { step: null, stepRatio: null };
    for (const [name, now] of stepSeconds(recent, median)) {
        const usual = before.get(name);
        if (usual > 0 && (best.stepRatio === null || now / usual > best.stepRatio)) {
            best = { step: name, stepRatio: now / usual };
        }
    }
    return best;
}

/**
 * Compare the last runs of one job with the runs before them.
 * Sees only runs started in the last LOAD_SEC, whoever calls it: the Overview and the workflow page share this one selection.
 * @param {object[]} runs PublicRuns of one job, of any age, optionally with steps as {name, seconds}[]
 * @param {number} nowSec Current unix time
 * @returns {?{value: number, detail: object, recent: object[], earlier: object[]}} The ratio, its detail and the runs compared; null when the job did not get slower
 */
function slowerOf(runs, nowSec) {
    const ok = runs
        .filter((r) => r.startedAt !== null && r.startedAt >= nowSec - LOAD_SEC)
        .filter((r) => r.status === "completed" && r.conclusion === "success" && r.durationSeconds !== null)
        .sort((a, b) => a.startedAt - b.startedAt || a.id - b.id);
    const recent = ok.slice(-RECENT);
    const earlier = ok.slice(-RECENT - USUAL_WINDOW, -RECENT);
    if (recent.length < RECENT || recent.at(-1).startedAt < nowSec - WEEK_SEC) {
        return null;
    }
    const usualSeconds = usualFor(earlier.map((r) => r.durationSeconds));
    if (usualSeconds === null || usualSeconds <= 0) {
        return null;
    }
    const recentSeconds = median(recent.map((r) => r.durationSeconds));
    const value = recentSeconds / usualSeconds;
    if (value <= SLOW_FACTOR) {
        return null;
    }
    return { value, detail: { usualSeconds, recentSeconds, ...grownStep(recent, earlier) }, recent, earlier };
}

/**
 * Jobs whose last runs take clearly longer than they used to.
 * @param {object[]} runs Runs of any age
 * @param {number} nowSec Current unix time
 * @returns {object[]} Items
 */
function slowerItems(runs, nowSec) {
    const items = [];
    for (const group of Map.groupBy(runs, jobKey).values()) {
        const slower = slowerOf(group, nowSec);
        if (slower) {
            const { repo, workflowName, jobName } = group[0];
            items.push({ kind: "slower", repo, workflowName, jobName, value: slower.value, detail: slower.detail });
        }
    }
    return items;
}

/**
 * Jobs that fail often.
 * @param {object[]} runs Runs of the week
 * @returns {object[]} Items
 */
function failsItems(runs) {
    const items = [];
    const completed = runs.filter((r) => r.status === "completed");
    for (const group of Map.groupBy(completed, jobKey).values()) {
        // Cancelled runs count in the total but never as a failure.
        const failed = group.filter((r) => r.conclusion === "failure" || r.conclusion === "timed_out").length;
        const percent = (failed / group.length) * 100;
        if (group.length >= FAIL_MIN_RUNS && failed >= FAIL_MIN_FAILED && percent >= FAIL_MIN_PERCENT) {
            const { repo, workflowName, jobName } = group[0];
            items.push({ kind: "fails", repo, workflowName, jobName, value: percent, detail: { failed, total: group.length } });
        }
    }
    return items;
}

/**
 * Repos with runs that came close to the RAM limit.
 * @param {object[]} runs Runs of the week
 * @returns {object[]} Items
 */
function memoryItems(runs) {
    return [...Map.groupBy(runs.filter((r) => r.heavy), (r) => r.repo)].map(([repo, group]) => ({
        kind: "memory",
        repo,
        workflowName: null,
        jobName: null,
        value: Math.max(...group.map((r) => r.memPeak)),
        detail: { count: group.length },
    }));
}

/**
 * One item when many runs waited long for the runner.
 * @param {object[]} runs Runs of the week
 * @param {(ts: number) => number} clock Minutes the viewer's clock is ahead of UTC at a unix time, so the hours are the viewer's
 * @returns {object[]} Zero or one item
 */
function queueItems(runs, clock) {
    const waits = runs.filter((r) => r.waitSeconds !== null && r.waitSeconds > WAIT_FLAG_SEC && r.queuedAt !== null);
    if (waits.length < QUEUE_MIN_WAITS) {
        return [];
    }
    const perHour = new Array(24).fill(0);
    for (const r of waits) {
        perHour[new Date((r.queuedAt + clock(r.queuedAt) * 60) * 1000).getUTCHours()]++;
    }
    const fromHour = perHour.indexOf(Math.max(...perHour)); // the first hit is the earlier hour on a tie
    return [
        {
            kind: "queue",
            repo: null,
            workflowName: null,
            jobName: null,
            value: Math.max(...waits.map((r) => r.waitSeconds)),
            detail: { count: waits.length, fromHour, toHour: (fromHour + 1) % 24 },
        },
    ];
}

/**
 * The needs-attention list: at most 5 items, kinds in a fixed order, the worst first inside a kind.
 * @param {object[]} runs PublicRuns, optionally with steps as {name, seconds}[]
 * @param {number} nowSec Current unix time
 * @param {(ts: number) => number} clock Minutes the viewer's clock is ahead of UTC at a unix time; the queue hours are on that clock
 * @returns {object[]} Items
 */
function attentionItems(runs, nowSec, clock = () => 0) {
    const weekStart = nowSec - WEEK_SEC;
    const week = runs.filter((r) => (r.startedAt ?? r.queuedAt) !== null && (r.startedAt ?? r.queuedAt) >= weekStart);
    const text = (value) => value ?? "";
    return [...slowerItems(runs, nowSec), ...failsItems(week), ...memoryItems(week), ...queueItems(week, clock)]
        .sort(
            (a, b) =>
                KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
                b.value - a.value ||
                text(a.repo).localeCompare(text(b.repo)) ||
                text(a.jobName).localeCompare(text(b.jobName))
        )
        .slice(0, MAX_ITEMS);
}

/**
 * The needs-attention items of a user's recent runs.
 * @param {string} userId Owner
 * @param {number} nowSec Current unix time
 * @param {{timeZone?: string, offsetMinutes?: number}} options The viewer's time zone, or minutes east of UTC; anything unusable means UTC
 * @returns {Promise<object[]>} Items
 */
async function getAttention(userId, nowSec, options) {
    const since = nowSec - LOAD_SEC;
    const jobs = await ownRuns(userId)
        .where("ci_run.started_at", ">=", since)
        .distinct("ci_run.repo", "ci_run.workflow_name", "ci_run.job_name");
    const rows = [];
    for (const job of jobs) {
        // shortcut: the newest 500 runs of each job, so a busier job is judged on those; move the rules into SQL when that is too few.
        const own = await ownRuns(userId)
            .where({
                "ci_run.repo": job.repo,
                "ci_run.workflow_name": job.workflow_name,
                "ci_run.job_name": job.job_name,
            })
            .where("ci_run.started_at", ">=", since)
            .select([...LIST_COLUMNS, "ci_run.steps"])
            .orderBy([
                { column: "ci_run.started_at", order: "desc" },
                { column: "ci_run.id", order: "desc" },
            ])
            .limit(JOB_CAP);
        rows.push(...own);
    }
    const runs = await toPublicRuns(userId, rows, nowSec);
    const withSteps = runs.map((run, i) => ({
        ...run,
        steps: readSteps(rows[i].steps),
    }));
    return attentionItems(withSteps, nowSec, cleanClock(options));
}

module.exports = { attentionItems, getAttention, slowerOf };
