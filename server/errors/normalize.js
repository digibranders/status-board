const { parseUserAgent } = require("./useragent");

const MAX_STRING = 8192;
const MAX_ITEMS = 100;
const MAX_DEPTH = 10;
const MAX_EXCEPTIONS = 10;
const MAX_FRAMES = 50;
const MAX_CONTEXT_LINES = 10;
const MAX_FINGERPRINT = 10;
const FILTERED = "[Filtered]";

const SECRET_KEY = /passw|passcode|secret|token|authorization|cookie|api[-_]?key|private[-_]?key|session[-_]?id|csrf/i;
const SECRET_PARAMETER = /passw|secret|token|key|signature|auth|code/i;
// Every match starts at a delimiter, so the time stays proportional to the length of hostile text
const PARAMETER = /(^|[?&;#])([^=&#?;\s"]{1,100})=([^&#\s"]*)/g;
// Lists that SDKs may send as [name, value] pairs
const PAIR_LISTS = new Set(["headers", "tags", "cookies", "query_string"]);

// A quoted value written next to a secret name in source code. Only used on lines already cut to 300 characters.
const SECRET_LITERAL =
    /((?:passw|secret|token|api[-_]?key|private[-_]?key)[\w-]*["']?(?:\s*:\s*[A-Za-z]{1,20})?\s*(?:=>|[:=])\s*)(["'`])(?:(?!\2).)+\2/gi;

const LEVELS = ["fatal", "error", "warning", "info", "debug"];

const NOISE_FRAME = /^(chrome|moz|safari|safari-web)-extension:\/\//;
const NOISE_MESSAGE = [/window\.ethereum/, /ResizeObserver loop/];
// Only for errors in a browser: what a crawler triggers on a server is a real error
const BOT = /bot\b|crawler|spider|headlesschrome|lighthouse|facebookexternalhit/i;

/**
 * @param {string} text Text from an event
 * @returns {string} Text, bounded, with secret URL and form parameters removed
 */
function scrubText(text) {
    return text
        .slice(0, MAX_STRING)
        .replace(PARAMETER, (match, lead, name) =>
            SECRET_PARAMETER.test(name) ? `${lead}${name}=${FILTERED}` : match
        );
}

/**
 * Copy a value from an untrusted event: secrets removed, strings, lists and nesting bounded.
 * @param {unknown} value Any JSON value
 * @param {number} depth Current nesting level
 * @param {boolean} pairs Whether a two item list here is a name and its value
 * @returns {unknown} Safe copy
 */
function sanitize(value, depth = 0, pairs = false) {
    if (typeof value === "string") {
        return scrubText(value);
    }
    if (value === null || typeof value !== "object") {
        return value;
    }
    if (depth >= MAX_DEPTH) {
        return "[Truncated]";
    }
    if (Array.isArray(value)) {
        if (pairs && value.length === 2 && typeof value[0] === "string" && SECRET_KEY.test(value[0])) {
            return [value[0], FILTERED];
        }
        return value.slice(-MAX_ITEMS).map((item) => sanitize(item, depth + 1, pairs));
    }
    return Object.fromEntries(
        Object.entries(value)
            .slice(0, MAX_ITEMS)
            .map(([key, item]) => [
                key,
                SECRET_KEY.test(key) ? FILTERED : sanitize(item, depth + 1, PAIR_LISTS.has(key)),
            ])
    );
}

/**
 * @param {unknown} value Possibly an object
 * @returns {?object} The value when it is a plain object
 */
function objectOf(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

/**
 * @param {unknown} value Possibly a list, or the {values: [...]} wrapper Sentry uses
 * @returns {object[]} The objects in it
 */
function listOf(value) {
    const list = Array.isArray(value) ? value : value?.values;
    return Array.isArray(list) ? list.filter((item) => item && typeof item === "object") : [];
}

/**
 * @param {unknown} value Possibly text
 * @param {number} max Longest result
 * @returns {string} Text, or an empty string
 */
function textOf(value, max = 200) {
    return typeof value === "string" || typeof value === "number" ? String(value).slice(0, max) : "";
}

/**
 * @param {unknown} tags Tags as an object or as pairs
 * @returns {Record<string, string>} Tags as an object
 */
function tagsOf(tags) {
    const pairs = Array.isArray(tags) ? tags.filter(Array.isArray) : Object.entries(tags ?? {});
    return Object.fromEntries(pairs.slice(0, MAX_ITEMS).map(([key, value]) => [textOf(key), textOf(value)]));
}

/**
 * @param {string} line Line of source code
 * @returns {string} The line, cut short, with hard-coded secrets removed
 */
function scrubCode(line) {
    return line.slice(0, 300).replace(SECRET_LITERAL, `$1$2${FILTERED}$2`);
}

/**
 * @param {unknown} lines Source lines around the failing one
 * @returns {string[]} At most a few lines of text
 */
function linesOf(lines) {
    return Array.isArray(lines) ? lines.slice(0, MAX_CONTEXT_LINES).map((line) => scrubCode(textOf(line, 300))) : [];
}

/**
 * A stack frame with only the fields that are used, each of the type the web app expects.
 * @param {object} frame Frame as sent
 * @returns {object} Frame
 */
function frameOf(frame) {
    const number = (value) => (Number.isInteger(value) && value >= 0 ? value : undefined);
    return {
        filename: textOf(frame.filename, 500),
        abs_path: textOf(frame.abs_path, 500),
        module: textOf(frame.module),
        function: textOf(frame.function),
        lineno: number(frame.lineno),
        colno: number(frame.colno),
        in_app: typeof frame.in_app === "boolean" ? frame.in_app : undefined,
        context_line: typeof frame.context_line === "string" ? scrubCode(frame.context_line) : undefined,
        pre_context: linesOf(frame.pre_context),
        post_context: linesOf(frame.post_context),
        vars: objectOf(frame.vars) ?? undefined,
    };
}

/**
 * @param {?object} request Request of the event
 * @param {object} contexts Contexts of the event
 * @returns {object} Contexts with the browser, system and device named, when only the raw header said so
 */
function withClient(request, contexts) {
    const header = Object.entries(request?.headers ?? {}).find(([name]) => name.toLowerCase() === "user-agent");
    const client = header && parseUserAgent(header[1]);
    if (!client) {
        return contexts;
    }
    // "client_os" and not "os": on a server event "os" is the server's own system
    return {
        ...contexts,
        browser: contexts.browser ?? client.browser,
        client_os: client.os,
        device: contexts.device ?? { type: client.device },
    };
}

/**
 * Turn the event an SDK sent into the fixed shape that is stored and shown.
 * @param {object} raw Decoded `event` item
 * @returns {object} Normalised event
 * @throws {Error} When the item is not an object
 */
function normalizeEvent(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new Error("Event must be an object");
    }
    const clean = /** @type {Record<string, any>} */ (sanitize(raw));
    const logentry = clean.logentry ?? (typeof clean.message === "object" ? clean.message : null);

    return {
        traceId: /^[0-9a-f]{32}$/.test(raw.contexts?.trace?.trace_id) ? raw.contexts.trace.trace_id : "",
        eventId: textOf(raw.event_id, 36).replaceAll("-", "").slice(0, 32),
        level: LEVELS.includes(clean.level) ? clean.level : "error",
        platform: textOf(clean.platform, 30),
        environment: textOf(clean.environment, 100),
        release: textOf(clean.release, 200),
        serverName: textOf(clean.server_name),
        transaction: textOf(clean.transaction, 500),
        logger: textOf(clean.logger),
        message: textOf(logentry ? logentry.formatted || logentry.message : clean.message, MAX_STRING),
        messageTemplate: textOf(logentry?.message, MAX_STRING),
        fingerprint: Array.isArray(clean.fingerprint)
            ? clean.fingerprint.slice(0, MAX_FINGERPRINT).map((part) => textOf(part, 500))
            : [],
        exceptions: listOf(clean.exception)
            .slice(-MAX_EXCEPTIONS)
            .map((entry) => ({
                type: textOf(entry.type),
                value: textOf(entry.value, MAX_STRING),
                module: textOf(entry.module),
                handled: entry.mechanism?.handled !== false,
                frames: listOf(entry.stacktrace?.frames).slice(-MAX_FRAMES).map(frameOf),
            })),
        breadcrumbs: listOf(clean.breadcrumbs),
        request: objectOf(clean.request),
        user: objectOf(clean.user),
        tags: tagsOf(clean.tags),
        contexts: withClient(objectOf(clean.request), objectOf(clean.contexts) ?? {}),
        extra: objectOf(clean.extra) ?? {},
        sdk: textOf(`${clean.sdk?.name ?? ""} ${clean.sdk?.version ?? ""}`.trim()),
        debugImages: listOf(clean.debug_meta?.images),
    };
}

/**
 * Errors that come from the visitor's browser extensions, from crawlers or from harmless browser behaviour.
 * @param {object} event Normalised event
 * @returns {boolean} True when the event should be dropped
 */
function isNoise(event) {
    const last = event.exceptions.at(-1);
    const frame = last?.frames.at(-1);
    if (NOISE_FRAME.test(frame?.abs_path || frame?.filename || "")) {
        return true;
    }
    const headers = Object.entries(event.request?.headers ?? {});
    const agent = headers.find(([name]) => name.toLowerCase() === "user-agent")?.[1];
    if (event.platform === "javascript" && BOT.test(String(agent ?? ""))) {
        return true;
    }
    const text = last ? last.value : event.message;
    return NOISE_MESSAGE.some((pattern) => pattern.test(text));
}

module.exports = {
    normalizeEvent,
    isNoise,
    scrubCode,
    scrubText,
};
