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

module.exports = { collectEvidence };
