const { createAlarmEngine } = require("./alarm-engine");
const { getDefaultPushSender } = require("./push-sender");
const { recordDelivery } = require("./delivery");
const { phonesOf } = require("../team/oncall");

let engine = null;
let emitter = () => {};

/**
 * @returns {ReturnType<typeof createAlarmEngine>} The process-wide engine, created on first use with the default sender
 */
function getAlarmEngine() {
    engine ??= createAlarmEngine({
        sender: getDefaultPushSender(),
        phonesOf,
        recordDelivery,
        emitState: (userId, state) => emitter(userId, state),
    });
    return engine;
}

/**
 * @param {(userId: string, state: object) => void} fn Called on every alarm state change
 * @returns {void}
 */
function setAlarmEmitter(fn) {
    emitter = fn;
}

/**
 * Starts the tick that keeps the ring ladder running. The timer is unref'd so it never keeps the process alive.
 * @param {number} intervalMs Time between ticks
 * @returns {NodeJS.Timeout} The timer
 */
function startAlarmTick(intervalMs = 5000) {
    const timer = setInterval(() => {
        getAlarmEngine().tick();
    }, intervalMs);
    timer.unref();
    return timer;
}

module.exports = {
    getAlarmEngine,
    setAlarmEmitter,
    startAlarmTick,
};
