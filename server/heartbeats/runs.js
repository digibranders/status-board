const { R } = require("redbean-node");

const KEEP_RUNS = 200;
// A start older than this belongs to a run that died
const MAX_RUN_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * @param {number} ms Time
 * @returns {string} Time as the database stores it
 */
const toSql = (ms) => new Date(ms).toISOString().slice(0, 23).replace("T", " ");

/**
 * @param {?string} time Time from the database
 * @returns {?number} Milliseconds
 */
const fromSql = (time) => (time ? new Date(`${String(time).replace(" ", "T")}Z`).getTime() : null);

/**
 * Note that a job has started.
 * @param {number} monitorId Monitor
 * @param {number} now Current time
 * @returns {Promise<void>}
 */
async function startRun(monitorId, now = Date.now()) {
    await R.knex("job_run").insert({ monitor_id: monitorId, status: "running", started_at: toSql(now) });
    const oldest = await R.knex("job_run")
        .where({ monitor_id: monitorId })
        .orderBy("id", "desc")
        .offset(KEEP_RUNS)
        .first("id");
    if (oldest) {
        await R.knex("job_run").where({ monitor_id: monitorId }).where("id", "<=", oldest.id).del();
    }
}

/**
 * Note that a job has finished.
 * @param {number} monitorId Monitor
 * @param {object} result What the job said
 * @param {boolean} result.ok True when it worked
 * @param {string} result.message Message
 * @param {?number} result.durationMs Run time, when the job measured it
 * @param {number} now Current time
 * @returns {Promise<?number>} Run time in milliseconds, or null when nobody knows
 */
async function finishRun(monitorId, { ok, message, durationMs }, now = Date.now()) {
    const run = await R.knex("job_run")
        .where({ monitor_id: monitorId, status: "running" })
        .where("started_at", ">", toSql(now - MAX_RUN_MS))
        .orderBy("id", "desc")
        .first();
    if (!run && !durationMs) {
        return null;
    }
    const duration = durationMs ?? now - fromSql(run.started_at);
    const values = {
        status: ok ? "ok" : "failed",
        finished_at: toSql(now),
        duration_ms: Math.round(duration),
        message: String(message ?? "").slice(0, 500),
    };
    if (run) {
        await R.knex("job_run").where({ id: run.id }).update(values);
    } else {
        await startRun(monitorId, now - duration);
        await R.knex("job_run")
            .where({ monitor_id: monitorId })
            .orderBy("id", "desc")
            .limit(1)
            .first("id")
            .then(({ id }) => R.knex("job_run").where({ id }).update(values));
    }
    return Math.round(duration);
}

/**
 * @param {number} monitorId Monitor
 * @returns {Promise<object[]>} The last 50 runs, newest first
 */
async function listRuns(monitorId) {
    const rows = await R.knex("job_run").where({ monitor_id: monitorId }).orderBy("id", "desc").limit(50);
    return rows.map((row) => ({
        id: row.id,
        status: row.status,
        startedAt: fromSql(row.started_at),
        finishedAt: fromSql(row.finished_at),
        durationMs: row.duration_ms === null ? null : Number(row.duration_ms),
        message: row.message,
    }));
}

module.exports = { finishRun, listRuns, startRun };
