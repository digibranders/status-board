const { checkLogin } = require("../util-server");
const { log } = require("../../src/util");
const { StatusboardServer } = require("../statusboard-server");
const { listOutagesBetween } = require("../outages/queries");
const reports = require("../reports/brand-reports");

/**
 * Events for the Reports screen and the report tab of a brand.
 * @param {object} socket Socket.io socket
 * @returns {void}
 */
function reportSocketHandler(socket) {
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
                log.error("report", `${event}: ${e.message}`);
                callback({ ok: false, msg: e.message });
            }
        });
    };

    handle("getOutageReport", (from, to) => listOutagesBetween(socket.userID, Number(from), Number(to)));
    handle("getBrandReports", async () => ({
        reports: await reports.listBrandReports(
            socket.userID,
            await StatusboardServer.getInstance().getTimezone()
        ),
    }));
    handle("saveBrandReport", async (input) => ({ report: await reports.saveBrandReport(socket.userID, input) }));
    handle("renewBrandReportLink", (id) => reports.renewLink(socket.userID, id));
    handle("deleteBrandReport", async (id) => {
        await reports.deleteBrandReport(socket.userID, id);
        return {};
    });
}

module.exports = { reportSocketHandler };
