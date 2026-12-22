const dayjs = require("dayjs");
const { R } = require("redbean-node");
const { log, DOWN } = require("../../src/util");
const { Settings } = require("../settings");
const { createOutageEngine } = require("./engine");
const { askOtherLocations, traceRoute } = require("./confirm");
const { keepScreenshot } = require("./evidence");

const MAX_GROUP_WAIT_SECONDS = 300;

let engine = null;
let emitter = () => {};

/**
 * @returns {Promise<{groupWaitSeconds: number, confirm: boolean}>} Alert settings with their defaults
 */
async function alertSettings() {
    const wait = Number((await Settings.get("alertGroupWait")) ?? 30);
    return {
        groupWaitSeconds: Number.isFinite(wait) ? Math.min(Math.max(wait, 0), MAX_GROUP_WAIT_SECONDS) : 30,
        confirm: (await Settings.get("alertConfirmation")) === true,
    };
}

/**
 * Send the normal Down message of a monitor.
 * @param {number} monitorId Monitor
 * @param {object} outage Outage it is about
 * @param {object[]} channels Channels to use
 * @returns {Promise<void>}
 */
async function sendDown(monitorId, outage, channels) {
    const Monitor = require("../model/monitor");
    const monitor = await R.findOne("monitor", " id = ? ", [monitorId]);
    let beat = await R.findOne("heartbeat", " monitor_id = ? AND time = ? ", [monitorId, outage.started_at]);
    if (!beat) {
        // The first alert can go out before the check that caused it is stored
        beat = R.dispense("heartbeat");
        Object.assign(beat, { monitor_id: monitorId, status: DOWN, time: outage.started_at, msg: outage.cause });
        beat.important = true;
    }
    await Monitor.sendNotification(false, monitor, beat, channels);
}

/**
 * @returns {ReturnType<typeof createOutageEngine>} The process-wide engine
 */
function getOutageEngine() {
    engine ??= createOutageEngine({
        sendDown,
        sendText: async (channels, message, meta) => {
            const { Notification } = require("../notification");
            await Notification.sendAll(channels, message, null, null, meta);
        },
        confirm: askOtherLocations,
        trace: traceRoute,
        settings: alertSettings,
        clock: async () => {
            const { StatusboardServer } = require("../statusboard-server");
            return dayjs()
                .tz(await StatusboardServer.getInstance().getTimezone())
                .format("HH:mm");
        },
        changed: (userId) => emitter(userId),
    });
    return engine;
}

/**
 * Handle a change between up and down. If outages cannot be stored the alert goes out the plain way.
 * @param {object} monitor Monitor
 * @param {object} bean Heartbeat that caused the change
 * @param {boolean} isFirstBeat Is this the first beat of the monitor?
 * @param {?object} evidence What a failed check saw
 * @returns {Promise<void>}
 */
async function onStateChange(monitor, bean, isFirstBeat, evidence) {
    const Monitor = require("../model/monitor");
    const down = bean.status === DOWN;
    let result = { announce: true, channels: null };
    try {
        if (down) {
            const outage = await getOutageEngine().open(monitor, { time: bean.time, cause: bean.msg, evidence });
            await keepScreenshot(monitor.id, outage);
            return;
        }
        result = await getOutageEngine().resolve(monitor, { time: bean.time, message: bean.msg });
    } catch (e) {
        log.error("outage", `[${monitor.name}] Cannot store the outage: ${e.message}`);
    }
    if (result.announce) {
        await Monitor.sendNotification(isFirstBeat, monitor, bean, result.channels);
    }
}

/**
 * @param {(userId: string) => void} fn Called when a user's outages change
 * @returns {void}
 */
function setOutageEmitter(fn) {
    emitter = fn;
}

/**
 * @param {string} userId Whose open pages should load their incidents again
 * @returns {void}
 */
function tellBrowsers(userId) {
    emitter(userId);
}

/**
 * @param {number} intervalMs Time between rounds
 * @returns {NodeJS.Timeout} Timer that never keeps the process alive
 */
function startOutageTick(intervalMs = 5000) {
    const timer = setInterval(() => getOutageEngine().tick(), intervalMs);
    timer.unref();
    return timer;
}

module.exports = { getOutageEngine, onStateChange, setOutageEmitter, startOutageTick, tellBrowsers };
