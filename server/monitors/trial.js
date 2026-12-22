const { R } = require("redbean-node");
const { UP } = require("../../src/util");
const { applyMonitorForm } = require("./form");

const NOT_TESTABLE = ["push", "group", "manual", "server-agent", "server-project"];
const MAX_TIMEOUT_SECONDS = 30;

/**
 * Run the check of a monitor once without saving anything.
 * @param {string} userId User, who owns the remote browser the monitor may use
 * @param {object} form Monitor as the form holds it
 * @returns {Promise<{up: boolean, message: string, ping: ?number}>} Result
 * @throws {Error} When this type cannot be tried
 */
async function tryMonitor(userId, form) {
    if (NOT_TESTABLE.includes(form?.type)) {
        throw new Error("This type of monitor cannot be tested");
    }
    const bean = R.dispense("monitor");
    applyMonitorForm(bean, form);
    bean.user_id = userId;
    bean.validate();
    // Not a real id, so nothing is stored for it
    bean.id = 0;
    bean.timeout = Math.min(Number(bean.timeout) || MAX_TIMEOUT_SECONDS, MAX_TIMEOUT_SECONDS);

    const heartbeat = R.dispense("heartbeat");
    try {
        await bean.check(heartbeat);
        const up = (heartbeat.status === UP) !== bean.isUpsideDown();
        return { up, message: String(heartbeat.msg ?? ""), ping: heartbeat.ping ? Math.round(heartbeat.ping) : null };
    } catch (e) {
        return { up: bean.isUpsideDown(), message: e.message, ping: null };
    }
}

module.exports = { tryMonitor };
