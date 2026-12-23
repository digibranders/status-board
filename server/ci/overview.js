const { R } = require("redbean-node");
const { RANGES, getSeries } = require("../servers/metrics");
const { LIST_COLUMNS, cpuCountOf, isStale, ownRuns, toPublicRuns } = require("./queries");

const OVERVIEW_RANGES = ["1h", "6h", "24h"];
const DEFAULT_RANGE = "6h";
// The agent reports every 30 seconds; a newer-than-this sample still counts as live
const LIVE_SAMPLE_SEC = 60;

/**
 * When each waiting job is expected to start, given the running job and the queue order.
 * @param {?{elapsedSeconds: number, usualSeconds: ?number}} running The running job, or null
 * @param {{id: number, usualSeconds: ?number}[]} queue Waiting jobs, oldest first
 * @returns {{id: number, startsInSeconds: ?number}[]} Estimates in queue order; null once a usual time is missing
 */
function startEstimates(running, queue) {
    let next = 0;
    if (running) {
        next = Number.isFinite(running.usualSeconds) ? Math.max(0, running.usualSeconds - running.elapsedSeconds) : null;
    }
    return queue.map((job) => {
        const startsInSeconds = next;
        next = next !== null && Number.isFinite(job.usualSeconds) ? next + job.usualSeconds : null;
        return { id: job.id, startsInSeconds };
    });
}

/**
 * Group runs into one lane per repo, busiest first; repos past `max` share a last lane.
 * @param {object[]} runs PublicRuns
 * @param {number} max Most repo lanes before the "Other" lane
 * @returns {{label: string, runs: object[]}[]} Lanes
 */
function foldLanes(runs, max = 6) {
    const byRepo = new Map();
    for (const run of runs) {
        const lane = byRepo.get(run.repo) ?? { label: run.repo, runs: [], total: 0 };
        lane.runs.push(run);
        lane.total += (run.completedAt ?? run.startedAt ?? 0) - (run.startedAt ?? 0);
        byRepo.set(run.repo, lane);
    }
    const sorted = [...byRepo.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
    const lanes = sorted.slice(0, max).map(({ label, runs: laneRuns }) => ({ label, runs: laneRuns }));
    if (sorted.length > max) {
        lanes.push({ label: "Other", runs: sorted.slice(max).flatMap((lane) => lane.runs) });
    }
    return lanes;
}

/**
 * The running job, the queue, the host series and the timeline lanes of the user's runner machine.
 * @param {string} userId Owner
 * @param {{range?: string}} options Range: 1h, 6h or 24h; anything else reads as 6h
 * @param {number} nowSec Current unix time
 * @returns {Promise<object>} Overview; empty when the user has no runner machine
 */
async function getOverview(userId, options, nowSec) {
    const range = OVERVIEW_RANGES.includes(options?.range) ? options.range : DEFAULT_RANGE;
    const window = { from: nowSec - RANGES[range], to: nowSec };
    const empty = { running: null, queue: [], idleSince: null, range: window, series: [], lanes: [], load1: null, cpuCount: null };

    // shortcut: one machine on the overview, add a machine picker when a second runner exists.
    const machine = await R.knex("server")
        .where("user_id", userId)
        .whereNotNull("runner_name")
        .orderBy([{ column: "name", order: "asc" }, { column: "id", order: "asc" }])
        .first("id", "facts");
    if (!machine) {
        return empty;
    }

    const open = await ownRuns(userId)
        .where("ci_run.server_id", machine.id)
        .whereIn("ci_run.status", ["in_progress", "queued"])
        .select(LIST_COLUMNS);
    const live = open.filter((row) => !isStale(row, nowSec));
    const runningRow = live
        .filter((row) => row.status === "in_progress")
        .sort((a, b) => b.started_at - a.started_at || b.id - a.id)[0];
    const queueRows = live
        .filter((row) => row.status === "queued")
        .sort((a, b) => (a.queued_at ?? Infinity) - (b.queued_at ?? Infinity) || a.id - b.id);

    const overlapping = await ownRuns(userId)
        .where("ci_run.server_id", machine.id)
        .whereIn("ci_run.status", ["in_progress", "completed"])
        .where("ci_run.started_at", "<", window.to)
        .where((q) => q.whereNull("ci_run.completed_at").orWhere("ci_run.completed_at", ">=", window.from))
        .select(LIST_COLUMNS);
    const laneRows = overlapping.filter((row) => !isStale(row, nowSec));
    const [publicRuns, publicQueue] = [
        await toPublicRuns(userId, laneRows, nowSec),
        await toPublicRuns(userId, queueRows, nowSec),
    ];

    const { points } = await getSeries(userId, machine.id, { scope: 0, range }, nowSec);
    const last = points[points.length - 1] ?? null;
    // An agent that stopped reporting leaves an old sample, which must not read as the live load
    const newest = last && nowSec - last.ts <= LIVE_SAMPLE_SEC ? last : null;
    const cpuCount = cpuCountOf(machine.facts);

    let running = null;
    if (runningRow) {
        const run = publicRuns.find((r) => r.id === runningRow.id) ?? (await toPublicRuns(userId, [runningRow], nowSec))[0];
        running = {
            ...run,
            elapsedSeconds: Math.max(0, nowSec - runningRow.started_at),
            cpuMillicores: newest?.cpu ?? null,
            memBytes: newest?.mem ?? null,
            cpuCount,
        };
    }

    const estimates = startEstimates(
        running,
        publicQueue.map((run) => ({ id: run.id, usualSeconds: run.usualSeconds }))
    );
    const queue = publicQueue.map((run, i) => ({
        ...run,
        waitedSeconds: run.queuedAt === null ? null : Math.max(0, nowSec - run.queuedAt),
        startsInSeconds: estimates[i].startsInSeconds,
    }));

    let idleSince = null;
    if (!running) {
        const last = await ownRuns(userId)
            .where({ "ci_run.server_id": machine.id, "ci_run.status": "completed" })
            .max({ at: "ci_run.completed_at" })
            .first();
        idleSince = last?.at ?? null;
    }

    return {
        running,
        queue,
        idleSince,
        range: window,
        series: points.map((p) => ({ ts: p.ts, cpu: p.cpu, mem: p.mem, memTotal: p.memTotal })),
        lanes: foldLanes(publicRuns),
        load1: newest?.load1 ?? null,
        cpuCount,
    };
}

module.exports = { foldLanes, getOverview, startEstimates };
