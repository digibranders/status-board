const dayjs = require("dayjs");
const { R } = require("redbean-node");
const { UP, MAINTENANCE, DOWN, PENDING, flipStatus, log } = require("../../src/util");
const Monitor = require("../model/monitor");
const { Prometheus } = require("../prometheus");
const { UptimeCalculator } = require("../uptime-calculator");
const { getOutageEngine, onStateChange } = require("../outages");
const { optionsOf } = require("../monitors/options");
const { finishRun, startRun } = require("./runs");

/**
 * Determines the status of the next beat in the push route handling.
 * @param {string} status - The reported new status.
 * @param {object} previousHeartbeat - The previous heartbeat object.
 * @param {number} maxretries - The maximum number of retries allowed.
 * @param {boolean} isUpsideDown - Indicates if the monitor is upside down.
 * @param {object} bean - The new heartbeat object.
 * @param {boolean} isExplicitDown - If status=down was explicitly pushed, bypass retries.
 * @returns {void}
 */
function determineStatus(status, previousHeartbeat, maxretries, isUpsideDown, bean, isExplicitDown) {
    if (isUpsideDown) {
        status = flipStatus(status);
    }

    // If status=down was explicitly pushed, bypass retry logic and go directly to DOWN
    if (isExplicitDown && status === DOWN) {
        bean.retries = 0;
        bean.status = DOWN;
        return;
    }

    if (previousHeartbeat) {
        if (previousHeartbeat.status === UP && status === DOWN) {
            // Going Down
            if (maxretries > 0 && previousHeartbeat.retries < maxretries) {
                // Retries available
                bean.retries = previousHeartbeat.retries + 1;
                bean.status = PENDING;
            } else {
                // No more retries
                bean.retries = 0;
                bean.status = DOWN;
            }
        } else if (previousHeartbeat.status === PENDING && status === DOWN && previousHeartbeat.retries < maxretries) {
            // Retries available
            bean.retries = previousHeartbeat.retries + 1;
            bean.status = PENDING;
        } else {
            // No more retries or not pending
            if (status === DOWN) {
                bean.retries = previousHeartbeat.retries + 1;
                bean.status = status;
            } else {
                bean.retries = 0;
                bean.status = status;
            }
        }
    } else {
        // First beat?
        if (status === DOWN && maxretries > 0) {
            // Retries available
            bean.retries = 1;
            bean.status = PENDING;
        } else {
            // Retires not enabled
            bean.retries = 0;
            bean.status = status;
        }
    }
}

/**
 * Take in one report of a job.
 * @param {object} monitor Heartbeat monitor
 * @param {object} report What the job sent
 * @param {"start"|"up"|"down"|"other"} report.state "other" is a failure that may still be retried
 * @param {string} report.msg Message
 * @param {?number} report.ping Milliseconds
 * @param {object} io Socket.io server
 * @returns {Promise<void>}
 */
async function recordReport(monitor, { state, msg, ping }, io) {
    if (state === "start") {
        await startRun(monitor.id);
        return;
    }
    const duration = await finishRun(monitor.id, { ok: state === "up", message: msg, durationMs: ping });
    const previousHeartbeat = await Monitor.getPreviousHeartbeat(monitor.id);
    const isFirstBeat = !previousHeartbeat;

    const bean = R.dispense("heartbeat");
    bean.time = R.isoDateTimeMillis(dayjs.utc());
    bean.monitor_id = monitor.id;
    bean.ping = ping ?? duration;
    bean.msg = msg;
    bean.downCount = previousHeartbeat?.downCount || 0;

    if (previousHeartbeat) {
        bean.duration = dayjs(bean.time).diff(dayjs(previousHeartbeat.time), "second");
    }

    if (await Monitor.isUnderMaintenance(monitor.id)) {
        bean.msg = "Monitor under maintenance";
        bean.status = MAINTENANCE;
    } else {
        determineStatus(
            state === "up" ? UP : DOWN,
            previousHeartbeat,
            monitor.maxretries,
            monitor.isUpsideDown(),
            bean,
            state === "down"
        );
    }

    const uptimeCalculator = await UptimeCalculator.getUptimeCalculator(monitor.id);
    const endTimeDayjs = await uptimeCalculator.update(bean.status, parseFloat(bean.ping));
    bean.end_time = R.isoDateTimeMillis(endTimeDayjs);

    bean.important = Monitor.isImportantBeat(isFirstBeat, previousHeartbeat?.status, bean.status);

    if (Monitor.isImportantForNotification(isFirstBeat, previousHeartbeat?.status, bean.status)) {
        bean.downCount = 0;
        await onStateChange(monitor, bean, isFirstBeat, null);
    } else if (bean.important && (bean.status === UP || bean.status === MAINTENANCE)) {
        await getOutageEngine().resolve(monitor, { time: bean.time, message: bean.msg, silent: true });
    } else if (bean.status === DOWN && monitor.resendInterval > 0) {
        ++bean.downCount;
        if (bean.downCount >= monitor.resendInterval) {
            if (await getOutageEngine().remindable(monitor.id)) {
                await Monitor.sendNotification(isFirstBeat, monitor, bean);
            }
            bean.downCount = 0;
        }
    }

    await R.store(bean);
    io.to(monitor.user_id).emit("heartbeat", bean.toJSON());
    Monitor.sendStats(io, monitor.id, monitor.user_id);

    try {
        new Prometheus(monitor, await monitor.getTags()).update(bean, undefined);
    } catch (e) {
        log.error("prometheus", `Prometheus update error: ${e.message}`);
    }
}

const CHECK_IN_STATES = { in_progress: "start", ok: "up", error: "down" };

/**
 * Take in a check-in that a Sentry SDK sent to an error project.
 * Only a name that the owner put on a monitor counts: the key of a project is public, so it may not create monitors.
 * @param {object} project Error project row
 * @param {object} payload Decoded `check_in` item
 * @param {object} io Socket.io server
 * @returns {Promise<boolean>} True when a monitor took it
 */
async function recordCheckIn(project, payload, io) {
    const state = CHECK_IN_STATES[payload?.status];
    if (!state || typeof payload.monitor_slug !== "string") {
        return false;
    }
    // shortcut: reads every heartbeat monitor of the user, give the name its own column beyond a few hundred
    const monitors = await R.find("monitor", " type = 'push' AND active = 1 AND user_id = ? ", [project.user_id]);
    const monitor = monitors.find((entry) => {
        const { checkInSlug, checkInProjectId } = optionsOf(entry);
        return checkInSlug === payload.monitor_slug && checkInProjectId === project.id;
    });
    if (!monitor) {
        return false;
    }
    const seconds = Number(payload.duration);
    await recordReport(
        monitor,
        {
            state,
            msg: state === "down" ? "The job reported an error" : "OK",
            ping: seconds > 0 && seconds < 1e8 ? Math.round(seconds * 1000) : null,
        },
        io
    );
    return true;
}

module.exports = { recordCheckIn, recordReport };
