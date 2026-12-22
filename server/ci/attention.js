const { USUAL_WINDOW, USUAL_MIN, SLOW_FACTOR, WAIT_FLAG_SEC } = require("./constants");
const { cleanOffset, LIST_COLUMNS, median, ownRuns, readSteps, toPublicRuns, usualFor } = require("./queries");

const DAY_SEC = 86400;
const WEEK_SEC = 7 * DAY_SEC;
const LOAD_SEC = 30 * DAY_SEC;
const LOAD_CAP = 5000;
const MAX_ITEMS = 5;
const RECENT = 4;
const FAIL_MIN_RUNS = 5;
const FAIL_MIN_FAILED = 2;
const FAIL_MIN_PERCENT = 10;
const QUEUE_MIN_WAITS = 5;
const KIND_ORDER = ["slower", "fails", "memory", "queue"];

/**
 * @param {object} run PublicRun
 * @returns {string} Key of the (repo, workflow, job) triple
 */
function jobOf(run) {
    return JSON.stringify([run.repo, run.workflowName, run.jobName]);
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
 * The step whose median over the recent runs grew most against the earlier runs.
 * @param {object[]} recent The recent runs
 * @param {object[]} earlier The runs before them
 * @returns {{step: ?string, stepRatio: ?number}} Step name and ratio, both null when no step can be compared
 */
function grownStep(recent, earlier) {
    const medians = (runs) => {
        const seconds = new Map();
        for (const run of runs) {
            for (const step of run.steps ?? []) {
                if (Number.isFinite(step?.seconds)) {
                    seconds.set(step.name, [...(seconds.get(step.name) ?? []), step.seconds]);
                }
            }
        }
        return new Map([...seconds].map(([name, list]) => [name, median(list)]));
    };
    const before = medians(earlier);
    let best = { step: null, stepRatio: null };
    for (const [name, now] of medians(recent)) {
        const usual = before.get(name);
        if (usual > 0 && (best.stepRatio === null || now / usual > best.stepRatio)) {
            best = { step: name, stepRatio: now / usual };
        }
    }
    return best;
}

/**
 * Jobs whose last runs take clearly longer than they used to.
 * Sees only runs started in the last LOAD_SEC, whoever calls it: the Overview and the workflow page share this one selection.
 * @param {object[]} runs Runs of any age
 * @param {number} nowSec Current unix time
 * @returns {object[]} Items
 */
function slowerItems(runs, nowSec) {
    const items = [];
    const weekStart = nowSec - WEEK_SEC;
    for (const group of groupBy(runs, jobOf).values()) {
        const ok = group
            .filter((r) => r.startedAt !== null && r.startedAt >= nowSec - LOAD_SEC)
            .filter((r) => r.status === "completed" && r.conclusion === "success" && r.startedAt !== null && r.durationSeconds !== null)
            .sort((a, b) => a.startedAt - b.startedAt || a.id - b.id);
        const recent = ok.slice(-RECENT);
        const earlier = ok.slice(-RECENT - USUAL_WINDOW, -RECENT);
        if (recent.length < RECENT || recent.at(-1).startedAt < weekStart) {
            continue;
        }
        const usualSeconds = usualFor(earlier.map((r) => r.durationSeconds));
        if (usualSeconds === null || usualSeconds <= 0 || earlier.length < USUAL_MIN) {
            continue;
        }
        const recentSeconds = median(recent.map((r) => r.durationSeconds));
        const value = recentSeconds / usualSeconds;
        if (value > SLOW_FACTOR) {
            const { repo, workflowName, jobName } = recent[0];
            items.push({ kind: "slower", repo, workflowName, jobName, value, detail: { usualSeconds, recentSeconds, ...grownStep(recent, earlier) } });
        }
    }
    return items;
}

/**
 * The slower rule applied to the runs of one job.
 * @param {object[]} runs PublicRuns of one job, of any age, with steps as {name, seconds}[]
 * @param {number} nowSec Current unix time
 * @returns {?{value: number, detail: object}} The ratio and its detail, null when the rule does not fire
 */
function slowerOf(runs, nowSec) {
    const [item] = slowerItems(runs, nowSec);
    return item ? { value: item.value, detail: item.detail } : null;
}

/**
 * Jobs that fail often.
 * @param {object[]} runs Runs of the week
 * @returns {object[]} Items
 */
function failsItems(runs) {
    const items = [];
    for (const group of groupBy(
        runs.filter((r) => r.status === "completed"),
        jobOf
    ).values()) {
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
    return [...groupBy(runs.filter((r) => r.heavy), (r) => r.repo)].map(([repo, group]) => ({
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
 * @param {number} shiftSec Seconds the viewer's clock is ahead of UTC, so the hours are the viewer's
 * @returns {object[]} Zero or one item
 */
function queueItems(runs, shiftSec) {
    const waits = runs.filter((r) => r.waitSeconds !== null && r.waitSeconds > WAIT_FLAG_SEC && r.queuedAt !== null);
    if (waits.length < QUEUE_MIN_WAITS) {
        return [];
    }
    const perHour = new Array(24).fill(0);
    for (const r of waits) {
        perHour[Math.floor((((r.queuedAt + shiftSec) % DAY_SEC) + DAY_SEC) % DAY_SEC / 3600)]++;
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
 * @param {number} offsetMinutes Minutes the viewer's clock is ahead of UTC; the queue hours are on that clock
 * @returns {object[]} Items
 */
function attentionItems(runs, nowSec, offsetMinutes = 0) {
    const weekStart = nowSec - WEEK_SEC;
    const week = runs.filter((r) => (r.startedAt ?? r.queuedAt) !== null && (r.startedAt ?? r.queuedAt) >= weekStart);
    const text = (value) => value ?? "";
    return [...slowerItems(runs, nowSec), ...failsItems(week), ...memoryItems(week), ...queueItems(week, offsetMinutes * 60)]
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
 * @param {{offsetMinutes?: number}} options offsetMinutes is the viewer's minutes east of UTC; anything unusable means 0
 * @returns {Promise<object[]>} Items
 */
async function getAttention(userId, nowSec, options) {
    // shortcut: reads up to 5000 runs of the last 30 days in memory, move the rules into SQL when a user has more.
    const rows = await ownRuns(userId)
        .where("ci_run.started_at", ">=", nowSec - LOAD_SEC)
        .select([...LIST_COLUMNS, "ci_run.steps"])
        .orderBy([
            { column: "ci_run.started_at", order: "desc" },
            { column: "ci_run.id", order: "desc" },
        ])
        .limit(LOAD_CAP);
    const runs = await toPublicRuns(userId, rows, nowSec);
    const withSteps = runs.map((run, i) => ({
        ...run,
        steps: readSteps(rows[i].steps),
    }));
    return attentionItems(withSteps, nowSec, cleanOffset(options));
}

module.exports = { attentionItems, getAttention, slowerOf };
