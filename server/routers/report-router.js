const express = require("express");
const dayjs = require("dayjs");
const { log } = require("../../src/util");
const { StatusboardServer } = require("../statusboard-server");
const { buildReport, findByToken } = require("../reports/brand-reports");

/**
 * The page a client opens from the secret link. The token is the only key, so nothing here may be cached or indexed.
 * @returns {object} Express router
 */
function createReportRouter() {
    const router = express.Router();

    // The page itself is the web app, which the last route of the server sends
    router.get("/report/:token", (_req, res, next) => {
        res.set("X-Robots-Tag", "noindex");
        next();
    });

    router.get("/api/brand-report/:token", async (req, res) => {
        res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" });
        try {
            const row = await findByToken(req.params.token);
            if (!row) {
                res.status(404).json({ ok: false, msg: "This report link no longer works" });
                return;
            }
            const timezone = await StatusboardServer.getInstance().getTimezone();
            const month = String(req.query.month ?? dayjs().tz(timezone).format("YYYY-MM"));
            res.json({ ok: true, report: await buildReport(row, month, timezone) });
        } catch (error) {
            log.error("report", error.message);
            res.status(400).json({ ok: false, msg: "There is no report for this month" });
        }
    });

    return router;
}

module.exports = { createReportRouter };
