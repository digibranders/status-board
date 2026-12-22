const { R } = require("redbean-node");
const { SAMPLE_CAP, LATE_SEC } = require("./constants");

// A stored host row with bucket ts covers [ts - HALF, ts + HALF)
const HALF = 15;

/**
 * @param {number[][]} samples Samples in time order
 * @returns {number[][]} At most SAMPLE_CAP samples, evenly spread, keeping the first and last
 */
function thin(samples) {
    if (samples.length <= SAMPLE_CAP) {
        return samples;
    }
    const last = samples.length - 1;
    return Array.from({ length: SAMPLE_CAP }, (_, i) => samples[Math.round((i * last) / (SAMPLE_CAP - 1))]);
}

/**
 * @param {{ started_at: ?number, completed_at: ?number }} run The run window in unix seconds
 * @param {{ ts: number, cpu: number, mem: number, mem_total: ?number }[]} rows Host rows, cpu in millicores, in ts order
 * @returns {?{ cpuSeconds: number, memPeak: number, memTotal: ?number, samples: number[][] }} Totals, or null when no row overlaps the run
 */
function computeTotals(run, rows) {
    if (run.started_at === null || run.completed_at === null) {
        return null;
    }
    let cpuSeconds = 0;
    let memPeak = 0;
    let memTotal = null;
    const samples = [];
    for (const row of rows) {
        const overlap = Math.min(run.completed_at, row.ts + HALF) - Math.max(run.started_at, row.ts - HALF);
        if (overlap <= 0) {
            continue;
        }
        cpuSeconds += (row.cpu / 1000) * overlap;
        memPeak = Math.max(memPeak, Number(row.mem));
        if (row.mem_total !== null && row.mem_total !== undefined) {
            memTotal = Number(row.mem_total);
        }
        samples.push([row.ts, row.cpu, Number(row.mem)]);
    }
    if (samples.length === 0) {
        return null;
    }
    return { cpuSeconds, memPeak, memTotal, samples: thin(samples) };
}

/**
 * Writes totals onto the completed runs of one server whose host series is complete (or too old to wait for).
 * @param {number} serverId Server row id
 * @param {number} nowSec Current time in unix seconds
 * @returns {Promise<number>} How many runs were finalised
 */
async function finalizeRuns(serverId, nowSec = Math.floor(Date.now() / 1000)) {
    const server = await R.knex("server").where({ id: serverId }).first("last_seq");
    if (!server) {
        return 0;
    }
    const lastSeq = Number(server.last_seq ?? 0);
    const runs = await R.knex("ci_run").where({ server_id: serverId, status: "completed", metrics_final: false });
    let finalised = 0;
    for (const run of runs) {
        // A run with no end has no series to wait for, so it is finalised with null totals
        if (run.completed_at !== null && lastSeq < run.completed_at && run.completed_at >= nowSec - LATE_SEC) {
            continue;
        }
        const rows =
            run.started_at === null || run.completed_at === null
                ? []
                : await R.knex("server_metric")
                      .where({ server_id: serverId, scope: 0, res: 0 })
                      .whereBetween("ts", [run.started_at - HALF, run.completed_at + HALF])
                      .orderBy("ts")
                      .select("ts", "cpu", "mem", "mem_total");
        const totals = computeTotals(run, rows);
        // The guard keeps a second pass that read the same run from counting it again
        const changed = await R.knex("ci_run")
            .where({ id: run.id, metrics_final: false })
            .update({
                cpu_seconds: totals?.cpuSeconds ?? null,
                mem_peak: totals?.memPeak ?? null,
                mem_total: totals?.memTotal ?? null,
                samples: totals ? JSON.stringify(totals.samples) : null,
                metrics_final: true,
            });
        if (changed > 0) {
            finalised++;
        }
    }
    return finalised;
}

/**
 * @param {number} nowSec Current time in unix seconds
 * @returns {Promise<void>}
 */
async function finalizeAllRunners(nowSec = Math.floor(Date.now() / 1000)) {
    const runners = await R.knex("server").whereNotNull("runner_name").select("id");
    for (const { id } of runners) {
        await finalizeRuns(id, nowSec);
    }
}

module.exports = { computeTotals, finalizeRuns, finalizeAllRunners };
