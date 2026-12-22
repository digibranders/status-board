const fs = require("node:fs/promises");
const path = require("node:path");
const { R } = require("redbean-node");
const { log } = require("../../src/util");
const Database = require("../database");
const { scrubText } = require("../errors/normalize");

const BODY_LENGTH = 2048;
// Names only: cookies and tokens must never be stored
const SAFE_HEADERS = [
    "server",
    "date",
    "content-type",
    "content-length",
    "location",
    "retry-after",
    "via",
    "x-cache",
    "cf-ray",
    "cf-cache-status",
    "x-vercel-id",
    "x-vercel-error",
    "x-powered-by",
];

/**
 * What the failed check saw, small and safe enough to keep with the outage.
 * @param {object} monitor Monitor
 * @param {?Error} error Error of the check, an Axios error for HTTP monitors
 * @param {number} elapsedMs How long the check ran
 * @returns {object} Evidence
 */
function collectEvidence(monitor, error, elapsedMs) {
    const evidence = { elapsedMs, code: typeof error?.code === "string" ? error.code : null };
    if (monitor.traceId) {
        evidence.traceId = monitor.traceId;
    }
    if (error?.screenshot) {
        evidence.screenshot = true;
    }
    const response = error?.response;
    if (!response) {
        return evidence;
    }
    const headers = {};
    for (const name of SAFE_HEADERS) {
        const value = response.headers?.[name];
        if (typeof value === "string") {
            headers[name] = scrubText(value).slice(0, 300);
        }
    }
    evidence.httpStatus = Number.isInteger(response.status) ? response.status : null;
    evidence.headers = headers;
    evidence.address = response.request?.socket?.remoteAddress ?? null;
    if (monitor.getSaveErrorResponse?.() && response.data !== undefined && response.data !== null) {
        const body = typeof response.data === "string" ? response.data : JSON.stringify(response.data);
        evidence.body = scrubText(String(body)).slice(0, BODY_LENGTH);
    }
    return evidence;
}

/**
 * Keep what the browser saw, as the next check writes over the file of the monitor.
 * @param {number} monitorId Monitor
 * @param {object} outage Outage row
 * @returns {Promise<void>} Never rejects
 */
async function keepScreenshot(monitorId, outage) {
    const evidence = JSON.parse(outage.evidence ?? "{}");
    if (evidence.screenshot !== true) {
        return;
    }
    const name = `outage-${outage.id}.png`;
    try {
        await fs.copyFile(path.join(Database.screenshotDir, `${monitorId}.png`), path.join(Database.screenshotDir, name));
        await R.knex("outage")
            .where({ id: outage.id })
            .update({ evidence: JSON.stringify({ ...evidence, screenshot: name }) });
    } catch (e) {
        log.error("outage", `Cannot keep the screenshot: ${e.message}`);
    }
}

/**
 * @param {number[]} outageIds Outages that are deleted
 * @returns {Promise<void>}
 */
async function removeScreenshots(outageIds) {
    for (const id of outageIds) {
        await fs.rm(path.join(Database.screenshotDir, `outage-${id}.png`), { force: true });
    }
}

module.exports = { collectEvidence, keepScreenshot, removeScreenshots };
