const { log } = require("../../src/util");
const { StatusboardServer } = require("../statusboard-server");
const { runBrandReports } = require("../reports/brand-reports");

/**
 * Hourly check for uptime promises at risk and monthly reports that are due.
 * @returns {Promise<void>}
 */
async function sendBrandReports() {
    try {
        await runBrandReports(await StatusboardServer.getInstance().getTimezone());
    } catch (error) {
        log.error("report", `Cannot send brand reports: ${error.message}`);
    }
}

module.exports = { sendBrandReports };
