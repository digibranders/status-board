const { R } = require("redbean-node");
const { checkLogin } = require("../util-server");
const { log } = require("../../src/util");
const { VENDORS, loadVendor } = require("../monitor-types/vendor");
const { listRuns } = require("../heartbeats/runs");
const { listRegions } = require("../jobs/measure-regions");
const { addWebsites, bulkEdit, requireMonitor } = require("../monitors/manage");
const { optionsOf } = require("../monitors/options");
const { proposeChecks } = require("../monitors/propose");
const { tryMonitor } = require("../monitors/trial");

/**
 * @param {number} monitorId Monitor
 * @returns {Promise<?number>} Average response time over the last 7 days in milliseconds
 */
async function weekAverage(monitorId) {
    const since = Math.floor(Date.now() / 1000) - 7 * 24 * 60 * 60;
    const row = await R.knex("stat_hourly")
        .where("monitor_id", monitorId)
        .where("timestamp", ">", since)
        .where("up", ">", 0)
        .first(R.knex.raw("SUM(ping * up) / SUM(up) AS average"));
    return row?.average ? Math.round(Number(row.average)) : null;
}

/**
 * Events for the monitor form and for the newer parts of the monitor page.
 * @param {object} socket Socket.io socket
 * @returns {void}
 */
function monitorToolsSocketHandler(socket) {
    const handle = (event, work) => {
        socket.on(event, async (...args) => {
            const callback = args.pop();
            if (typeof callback !== "function") {
                return;
            }
            try {
                checkLogin(socket);
                callback({ ok: true, ...(await work(...args)) });
            } catch (e) {
                log.error("monitor", `${event}: ${e.message}`);
                callback({ ok: false, msg: e.message });
            }
        });
    };

    handle("testMonitor", (monitor) => tryMonitor(socket.userID, monitor));
    handle("bulkEditMonitors", (ids, changes) => bulkEdit(socket.userID, ids, changes));
    handle("addWebsites", (addresses, settings) => addWebsites(socket.userID, addresses, settings ?? {}));
    handle("proposeWebsite", (domain, owned) => proposeChecks(socket.userID, domain, owned));
    handle("getSlowSuggestion", async (monitorId) => {
        const monitor = await requireMonitor(socket.userID, monitorId);
        return { average: await weekAverage(monitor.id) };
    });
    handle("getVendors", async () => ({
        vendors: Object.entries(VENDORS).map(([id, { name }]) => ({ id, name })),
    }));
    handle("getVendorComponents", async (vendor, url) => {
        const { components } = await loadVendor(vendor, url);
        return { components: components.map(({ id, name }) => ({ id, name })) };
    });
    handle("getMonitorExtras", async (monitorId) => {
        const monitor = await requireMonitor(socket.userID, monitorId);
        const options = optionsOf(monitor);
        return {
            schedule: options.schedule ? { text: options.schedule, timezone: options.timezone, grace: options.grace } : null,
            runs: monitor.type === "push" ? await listRuns(monitor.id) : [],
            regions: options.regions ? await listRegions(monitor.id) : null,
        };
    });
}

module.exports = { monitorToolsSocketHandler };
