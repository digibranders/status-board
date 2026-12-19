const SILENT_THRESHOLD_SEC = 90;

/**
 * Parse a database UTC datetime value (`YYYY-MM-DD HH:mm:ss`, ISO string, or Date) into unix seconds.
 * @param {string|Date|number|null|undefined} value Database timestamp
 * @returns {?number} Unix timestamp in seconds or null
 */
function parseSqlDateTime(value) {
    if (value === null || value === undefined || value === "") {
        return null;
    }
    if (value instanceof Date) {
        const ms = value.getTime();
        return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
    }
    if (typeof value === "number") {
        return Number.isFinite(value) ? Math.floor(value) : null;
    }
    const text = String(value).trim();
    if (!text) {
        return null;
    }
    const iso = text.includes("T") ? text : `${text.replace(" ", "T")}Z`;
    const ms = Date.parse(iso.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`);
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

/**
 * Determine whether a server agent is considered silent at `nowSec`.
 * @param {?string|Date} lastSeen Server last_seen column
 * @param {number} nowSec Current unix timestamp in seconds
 * @returns {boolean} True when never seen or silent beyond 90 seconds
 */
function isServerSilent(lastSeen, nowSec = Math.floor(Date.now() / 1000)) {
    const seen = parseSqlDateTime(lastSeen);
    if (seen === null) {
        return true;
    }
    return nowSec - seen > SILENT_THRESHOLD_SEC;
}

module.exports = {
    SILENT_THRESHOLD_SEC,
    parseSqlDateTime,
    isServerSilent,
};
