const { Cron } = require("croner");
const { METRICS } = require("../servers/limits");

const STEP_ACTIONS = ["open", "fill", "click", "expect"];
const MAX_STEPS = 30;
const MAX_AVERAGE_MINUTES = 24 * 60;
const MAX_GRACE_SECONDS = 7 * 24 * 60 * 60;
const HTTP_TYPES = ["http", "keyword", "json-query"];

/**
 * @param {unknown} value Value from the browser or the API
 * @param {string} name Name for the message
 * @param {number} max Longest text allowed
 * @returns {string} Trimmed text
 * @throws {Error} When it is not text or too long
 */
function text(value, name, max) {
    const clean = value === undefined || value === null ? "" : value;
    if (typeof clean !== "string" || clean.length > max) {
        throw new Error(`Invalid ${name}, expected text of at most ${max} characters`);
    }
    return clean.trim();
}

/**
 * @param {unknown} value Address
 * @param {string} name Name for the message
 * @returns {string} The address
 * @throws {Error} When it is not a web address
 */
function webAddress(value, name) {
    const clean = text(value, name, 2000);
    let url;
    try {
        url = new URL(clean);
    } catch {
        throw new Error(`Invalid ${name}, expected a web address`);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error(`Invalid ${name}, only http and https are allowed`);
    }
    return clean;
}

/**
 * @param {object} raw Options
 * @returns {object} Options of a heartbeat monitor
 * @throws {Error} When a value is not valid
 */
function heartbeatOptions(raw) {
    const schedule = text(raw.schedule, "schedule", 200);
    const timezone = text(raw.timezone, "time zone", 100) || "UTC";
    if (schedule) {
        let next;
        try {
            next = new Cron(schedule, { timezone, paused: true }).nextRun();
        } catch (e) {
            throw new Error(`Invalid schedule: ${e.message}`);
        }
        if (!next) {
            throw new Error("Invalid schedule: it never runs");
        }
    }
    const grace = Number(raw.grace ?? 0);
    if (!Number.isInteger(grace) || grace < 0 || grace > MAX_GRACE_SECONDS) {
        throw new Error(`Invalid grace time, expected 0 to ${MAX_GRACE_SECONDS} seconds`);
    }
    const checkInSlug = text(raw.checkInSlug, "check-in name", 100);
    if (checkInSlug && !/^[\w-]+$/.test(checkInSlug)) {
        throw new Error("Invalid check-in name, expected letters, numbers, - and _");
    }
    const checkInProjectId = Number(raw.checkInProjectId) || null;
    if (checkInSlug && !checkInProjectId) {
        throw new Error("A check-in name needs an error project");
    }
    return { schedule, timezone, grace, checkInSlug, checkInProjectId };
}

/**
 * @param {object} raw Options
 * @returns {object} Options of a browser monitor
 * @throws {Error} When a value is not valid
 */
function browserOptions(raw) {
    const steps = raw.steps ?? [];
    if (!Array.isArray(steps) || steps.length > MAX_STEPS) {
        throw new Error(`Invalid steps, expected at most ${MAX_STEPS}`);
    }
    return {
        steps: steps.map((step, index) => {
            const name = `step ${index + 1}`;
            if (!STEP_ACTIONS.includes(step?.action)) {
                throw new Error(`Invalid ${name}, expected one of ${STEP_ACTIONS.join(", ")}`);
            }
            const target =
                step.action === "open" ? webAddress(step.target, name) : text(step.target, name, 500);
            if (!target) {
                throw new Error(`Invalid ${name}, it needs a target`);
            }
            return { action: step.action, target, value: step.action === "fill" ? String(step.value ?? "").slice(0, 2000) : "" };
        }),
    };
}

/**
 * @param {object} raw Options
 * @returns {object} Options of a monitor that follows another company's status page
 * @throws {Error} When a value is not valid
 */
function vendorOptions(raw) {
    const components = raw.components ?? [];
    if (!Array.isArray(components) || components.length > 100) {
        throw new Error("Invalid components, expected at most 100");
    }
    return {
        vendor: text(raw.vendor, "service", 50) || "custom",
        components: components.map((id) => text(id, "component", 200)),
        degraded: Boolean(raw.degraded),
    };
}

/**
 * @param {object} raw Options
 * @returns {object} Options of a monitor that watches a value of a server
 * @throws {Error} When a value is not valid
 */
function serverOptions(raw) {
    const range = Object.hasOwn(METRICS, raw.metric ?? "") ? METRICS[raw.metric] : null;
    if (!range) {
        throw new Error(`Invalid metric, expected one of ${Object.keys(METRICS).join(", ")}`);
    }
    const limit = Number(raw.limit);
    if (!Number.isFinite(limit) || limit < range.min || limit > range.max) {
        throw new Error(`Invalid limit, expected ${range.min} to ${range.max}`);
    }
    const minutes = Number(raw.minutes ?? 5);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_AVERAGE_MINUTES) {
        throw new Error(`Invalid time, expected 1 to ${MAX_AVERAGE_MINUTES} minutes`);
    }
    const serverId = Number(raw.serverId) || null;
    if (!serverId) {
        throw new Error("Choose a server");
    }
    return { serverId, metric: raw.metric, limit, minutes };
}

/**
 * Check the options of a monitor and keep only those its type uses.
 * @param {string} type Monitor type
 * @param {?object} raw Options from the browser or the API
 * @returns {?object} Clean options, or null when the type has none
 * @throws {Error} With a message for the user
 */
function cleanOptions(type, raw) {
    const options = raw ?? {};
    if (typeof options !== "object" || Array.isArray(options)) {
        throw new Error("Invalid options");
    }
    if (type === "push") {
        return heartbeatOptions(options);
    }
    if (type === "server-metric") {
        return serverOptions(options);
    }
    if (type === "vendor") {
        return vendorOptions(options);
    }
    if (type === "real-browser") {
        return browserOptions(options);
    }
    if (HTTP_TYPES.includes(type)) {
        return { trace: Boolean(options.trace), regions: Boolean(options.regions) };
    }
    return null;
}

/**
 * @param {object} monitor Monitor row
 * @returns {object} Its options, empty when it has none
 */
function optionsOf(monitor) {
    return monitor.check_options ? JSON.parse(monitor.check_options) : {};
}

module.exports = { HTTP_TYPES, cleanOptions, optionsOf };
