const MAX_STEP_LINES = 2000;
const MAX_LINE_LENGTH = 1000;
const STAMPED = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)\.\d+Z ?/;
// What the runner writes first in a step: its command, the cleanup of an action, or the end of the job
const STEP_START = /^(##\[group\]Run |Post job cleanup\.$|Cleaning up orphan processes$)/;
const MARKER = /^##\[(\w+)\]/;
// Colour codes, links and other terminal codes. Not util.stripVTControlCharacters: a crafted line makes that take minutes,
// and here every part of the pattern reads a character once.
// eslint-disable-next-line no-control-regex
const TERMINAL_CODES = /\u001B(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001B]*(?:\u0007|\u001B\\)|[ -/]*[0-Z\\^-~])/g;
const KINDS = new Set(["group", "error", "warning", "notice", "debug", "command"]);

/**
 * Turn one line of a log into what the page shows.
 * @param {string} raw Line without its time
 * @returns {?{text: string, kind?: string}} The line, or null for a marker with nothing to show
 */
function parseLine(raw) {
    const clean = raw.replace(TERMINAL_CODES, "");
    const marker = MARKER.exec(clean)?.[1];
    if (marker === "endgroup") {
        return null;
    }
    const known = KINDS.has(marker);
    const text = known ? clean.slice(marker.length + 4) : clean;
    const line = { text: text.length > MAX_LINE_LENGTH ? `${text.slice(0, MAX_LINE_LENGTH)}...` : text };
    return known ? { ...line, kind: marker } : line;
}

/**
 * Cut the log of a job into its steps. GitHub sends one text for the whole job, and step times in whole seconds, so a
 * line written in the second a step begins belongs to it only from the line that starts a step.
 * @param {string} log Log of a finished job
 * @param {Array<{number: number, startedAt: ?number, conclusion: ?string}>} steps Steps of the job, in order
 * @returns {Array<{number: number, total: number, lines: Array<{n: number, text: string, kind?: string}>}>} Steps that wrote something, each with its last MAX_STEP_LINES lines
 */
function splitLog(log, steps) {
    const ran = steps.filter((step) => Number.isFinite(step.startedAt) && step.conclusion !== "skipped");
    if (ran.length === 0) {
        return [];
    }
    const parts = ran.map((step) => ({ number: step.number, total: 0, lines: [] }));
    let at = 0;
    for (const full of log.replace(/^\uFEFF/, "").split(/\r?\n/)) {
        const stamp = STAMPED.exec(full);
        const raw = stamp ? full.slice(stamp[0].length) : full;
        if (stamp) {
            const second = Date.parse(`${stamp[1]}Z`) / 1000;
            while (at + 1 < ran.length && ran[at + 1].startedAt < second) {
                at++;
            }
            if (at + 1 < ran.length && ran[at + 1].startedAt === second && STEP_START.test(raw)) {
                at++;
            }
        }
        const line = full === "" ? null : parseLine(raw);
        if (line) {
            const part = parts[at];
            part.lines.push({ n: ++part.total, ...line });
            // Dropped in blocks, so a very long step does not shift the list for every line
            if (part.lines.length >= MAX_STEP_LINES * 2) {
                part.lines = part.lines.slice(-MAX_STEP_LINES);
            }
        }
    }
    return parts.filter((part) => part.total > 0).map((part) => ({ ...part, lines: part.lines.slice(-MAX_STEP_LINES) }));
}

module.exports = { MAX_LINE_LENGTH, MAX_STEP_LINES, splitLog };
