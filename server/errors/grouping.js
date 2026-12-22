const crypto = require("node:crypto");

/**
 * Replace the parts of a message that differ between occurrences.
 * @param {string} text Message
 * @returns {string} Message with ids and numbers replaced
 */
function parameterize(text) {
    return text
        .slice(0, 1000)
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<id>")
        .replace(/\b[\w.+-]+@[\w-]+\.[\w.]+\b/g, "<email>")
        .replace(/\b(?=[A-Za-z_]*\d)[A-Za-z0-9_]{12,}\b/g, "<id>")
        .replace(/\b0x[0-9a-f]+\b/gi, "<n>")
        .replace(/\d+(\.\d+)?/g, "<n>");
}

/**
 * The part of a frame that stays the same across deploys. Bundlers put content hashes into file names.
 * @param {object} frame Stack frame
 * @returns {string} Identity of the frame
 */
function frameKey(frame) {
    // Minified names change with every build, the line of source does not
    if (frame.symbolicated && frame.context_line) {
        return `${frame.filename}:${frame.context_line.trim()}`;
    }
    const where = frame.module || String(frame.filename || frame.abs_path || "").replace(/^[a-z]+:\/\/[^/]*/i, "");
    const stable = where
        .replace(/[-.][0-9a-f]{8,}(?=\.)/gi, "")
        // Vite names its output name-AbC12_x9.js
        .replace(/(\/assets\/[^/]*?)-[\w-]{8}(?=\.m?js$)/, "$1");
    return `${stable}:${frame.function || ""}`;
}

/**
 * Minifiers name functions a, b, c. The same code gets other names in each build and on each code path.
 * @param {object} frame Stack frame
 * @returns {boolean} True when the frame says nothing stable about where the error happened
 */
function isMinified(frame) {
    const file = String(frame.filename || frame.abs_path || "");
    return !frame.symbolicated && /\/(_next|\.next|assets)\//.test(file) && !/[\w$]{3,}/.test(frame.function || "");
}

/**
 * @param {object} event Normalised event
 * @returns {string[]} What makes this error the same as another one, following Sentry's order: stack, type, message
 */
function defaultParts(event) {
    const withStack = event.exceptions.filter((entry) => entry.frames.length > 0);
    if (withStack.length > 0) {
        return withStack.flatMap((entry) => {
            const own = entry.frames.filter((frame) => frame.in_app !== false);
            const frames = own.length > 0 ? own : entry.frames;
            if (frames.every(isMinified)) {
                return [entry.type, parameterize(entry.value) || event.transaction];
            }
            return [entry.type, ...frames.map(frameKey)];
        });
    }
    if (event.exceptions.length > 0) {
        return event.exceptions.flatMap((entry) => [entry.type, parameterize(entry.value)]);
    }
    return [parameterize(event.messageTemplate || event.message)];
}

/**
 * @param {object} event Normalised event
 * @returns {string} Where the error happened, for the issue list
 */
function culpritOf(event) {
    if (event.transaction) {
        return event.transaction;
    }
    const frames = event.exceptions.at(-1)?.frames ?? [];
    const frame = [...frames].reverse().find((item) => item.in_app !== false) ?? frames.at(-1);
    if (!frame) {
        return event.logger;
    }
    const file = frame.filename || frame.module || "";
    return frame.function ? `${frame.function} in ${file}` : file;
}

/**
 * Decide which issue an event belongs to and how that issue is titled.
 * @param {object} event Normalised event
 * @returns {{fingerprint: string, title: string, culprit: string}} Issue identity
 */
function describeIssue(event) {
    const isDefault = (part) => /^\{\{\s*default\s*\}\}$/.test(part);
    let parts;
    if (event.fingerprint.length === 0) {
        parts = defaultParts(event);
    } else {
        parts = event.fingerprint.filter((part) => !isDefault(part));
        if (event.fingerprint.some(isDefault)) {
            parts = [...defaultParts(event), ...parts];
        }
    }

    const last = event.exceptions.at(-1);
    const title = last
        ? [last.type || "Error", last.value.split("\n")[0]].filter(Boolean).join(": ")
        : event.message.split("\n")[0] || "Unnamed error";

    return {
        fingerprint: crypto.createHash("sha256").update(JSON.stringify(parts)).digest("hex"),
        title: title.slice(0, 500),
        culprit: culpritOf(event).slice(0, 500),
    };
}

module.exports = {
    describeIssue,
};
