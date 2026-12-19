const { R } = require("redbean-node");

const FIVE_MIN_SEC = 300;
const ONE_HOUR_SEC = 3600;
const RAW_ROLLUP_LAG_SEC = 600;
const FIVE_MIN_ROLLUP_LAG_SEC = 7200;
const RAW_LOOKBACK_SEC = 6 * 3600;
const FIVE_MIN_LOOKBACK_SEC = 3 * 86400;

const KEEP_RAW_SEC = 48 * 3600;
const KEEP_5M_SEC = 30 * 86400;
const KEEP_1H_SEC = 365 * 86400;
const KEEP_EVENT_SEC = 90 * 86400;

/**
 * Roll up rows from `fromRes` into `toRes` buckets of `bucketSec` in `[startTs, cutoffTs)`.
 * @param {object} trx Knex transaction
 * @param {number} fromRes Source resolution
 * @param {number} toRes Target resolution
 * @param {number} bucketSec Bucket width in seconds
 * @param {number} startTs Inclusive lower timestamp bound
 * @param {number} cutoffTs Exclusive upper timestamp bound
 * @returns {Promise<number>} Number of newly inserted rollup rows
 */
async function rollupResolution(trx, fromRes, toRes, bucketSec, startTs, cutoffTs) {
    const beforeRow = await trx("server_metric").where({ res: toRes }).count({ total: "*" }).first();
    const beforeCount = Number(beforeRow?.total ?? 0);

    await trx.raw(
        `INSERT INTO server_metric (
            server_id, scope, res, ts,
            cpu, mem, io_read, io_write, net_rx, net_tx,
            load1, mem_total, swap_used, disk_used, disk_total
        )
        SELECT
            server_id,
            scope,
            ?,
            ts - (ts % ?),
            CAST(ROUND(AVG(cpu)) AS INTEGER),
            CAST(ROUND(AVG(mem)) AS INTEGER),
            CAST(ROUND(AVG(io_read)) AS INTEGER),
            CAST(ROUND(AVG(io_write)) AS INTEGER),
            CAST(ROUND(AVG(net_rx)) AS INTEGER),
            CAST(ROUND(AVG(net_tx)) AS INTEGER),
            AVG(load1),
            CAST(ROUND(AVG(mem_total)) AS INTEGER),
            CAST(ROUND(AVG(swap_used)) AS INTEGER),
            CAST(ROUND(AVG(disk_used)) AS INTEGER),
            CAST(ROUND(AVG(disk_total)) AS INTEGER)
        FROM server_metric
        WHERE res = ? AND ts >= ? AND ts < ?
        GROUP BY server_id, scope, ts - (ts % ?)
        ON CONFLICT(server_id, scope, res, ts) DO UPDATE SET
            cpu = excluded.cpu,
            mem = excluded.mem,
            io_read = excluded.io_read,
            io_write = excluded.io_write,
            net_rx = excluded.net_rx,
            net_tx = excluded.net_tx,
            load1 = excluded.load1,
            mem_total = excluded.mem_total,
            swap_used = excluded.swap_used,
            disk_used = excluded.disk_used,
            disk_total = excluded.disk_total`,
        [toRes, bucketSec, fromRes, startTs, cutoffTs, bucketSec]
    );

    const afterRow = await trx("server_metric").where({ res: toRes }).count({ total: "*" }).first();
    const afterCount = Number(afterRow?.total ?? 0);
    return Math.max(0, afterCount - beforeCount);
}

/**
 * Roll up raw 30s metrics into 5m and 1h buckets and prune expired retention windows.
 * @param {number} now Current unix timestamp in milliseconds
 * @returns {Promise<{rolled5m: number, rolled1h: number, deleted: number, deletedEvents: number}>} Counts of inserted and deleted rows
 */
async function rollupServerMetrics(now = Date.now()) {
    const nowSec = Math.floor(now / 1000);
    const cutoff5m = Math.floor((nowSec - RAW_ROLLUP_LAG_SEC) / FIVE_MIN_SEC) * FIVE_MIN_SEC;
    const cutoff1h = Math.floor((nowSec - FIVE_MIN_ROLLUP_LAG_SEC) / ONE_HOUR_SEC) * ONE_HOUR_SEC;

    return await R.knex.transaction(async (trx) => {
        const rolled5m = await rollupResolution(
            trx,
            0,
            1,
            FIVE_MIN_SEC,
            cutoff5m - RAW_LOOKBACK_SEC,
            cutoff5m
        );
        const rolled1h = await rollupResolution(
            trx,
            1,
            2,
            ONE_HOUR_SEC,
            cutoff1h - FIVE_MIN_LOOKBACK_SEC,
            cutoff1h
        );

        const delRaw = await trx("server_metric")
            .where({ res: 0 })
            .andWhere("ts", "<", nowSec - KEEP_RAW_SEC)
            .del();
        const del5m = await trx("server_metric")
            .where({ res: 1 })
            .andWhere("ts", "<", nowSec - KEEP_5M_SEC)
            .del();
        const del1h = await trx("server_metric")
            .where({ res: 2 })
            .andWhere("ts", "<", nowSec - KEEP_1H_SEC)
            .del();
        const deletedEvents = await trx("server_event")
            .where("ts", "<", nowSec - KEEP_EVENT_SEC)
            .del();

        return {
            rolled5m,
            rolled1h,
            deleted: Number(delRaw) + Number(del5m) + Number(del1h),
            deletedEvents: Number(deletedEvents),
        };
    });
}

module.exports = {
    rollupServerMetrics,
};
