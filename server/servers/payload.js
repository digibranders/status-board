const { scrubText } = require("../errors/normalize");

const MAX_SAMPLES = 130;
const MAX_WORKLOADS = 256;
const MAX_NAME = 200;
const MAX_LABELS = 20;
const MAX_LABEL_LEN = 200;
const MAX_SOFTWARE = 100;
const MAX_PORTS = 200;
const MAX_LOGINS = 50;
const MAX_LOGS = 5;
const MAX_LOG_LINES = 50;
const MAX_LOG_LINE = 500;
const MAX_FUTURE_SKEW_SEC = 300;
const MAX_PAST_SKEW_SEC = 7200;

const VALID_KINDS = new Set(["systemd", "docker", "podman", "process"]);
const VALID_STATES = new Set(["running", "failed", "stopped"]);
const VALID_SOURCES = new Set(["binary", "dpkg", "docker-image"]);

/**
 * Error thrown when an agent payload fails validation.
 */
class PayloadError extends Error {
    /**
     * @param {string} message Error message
     */
    constructor(message) {
        super(message);
        this.name = "PayloadError";
        this.status = 400;
    }
}

/**
 * Strip ASCII control characters and truncate a string to maxLen.
 * @param {unknown} value Raw input value
 * @param {number} maxLen Maximum length
 * @returns {string} Sanitized string
 */
function cleanString(value, maxLen) {
    if (typeof value !== "string") {
        return "";
    }
    // eslint-disable-next-line no-control-regex
    return value.replace(/[\x00-\x1f\x7f]/g, "").slice(0, maxLen);
}

/**
 * Coerce a value to a non-negative finite number.
 * @param {unknown} value Raw numeric value
 * @returns {number} Non-negative number
 */
function nonNeg(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        return 0;
    }
    return n;
}

/**
 * Coerce a value to a non-negative integer.
 * @param {unknown} value Raw numeric value
 * @returns {number} Non-negative integer
 */
function nonNegInt(value) {
    return Math.round(nonNeg(value));
}

/**
 * Coerce an optional metric to null or a non-negative number.
 * @param {unknown} value Raw nullable value
 * @returns {?number} Null or non-negative number
 */
function nullableNonNeg(value) {
    if (value === null || value === undefined) {
        return null;
    }
    return nonNeg(value);
}

/**
 * Normalize a workload labels object.
 * @param {unknown} raw Raw labels
 * @returns {Record<string, string>} Bounded labels map
 */
function parseLabels(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return {};
    }
    const out = {};
    let count = 0;
    for (const [k, v] of Object.entries(raw)) {
        if (count >= MAX_LABELS) {
            break;
        }
        const key = cleanString(k, MAX_LABEL_LEN);
        if (!key) {
            continue;
        }
        out[key] = cleanString(String(v ?? ""), MAX_LABEL_LEN);
        count++;
    }
    return out;
}

/**
 * Normalize one workload entry.
 * @param {unknown} raw Raw workload object
 * @returns {?object} Normalized workload or null if invalid
 */
function parseWorkload(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return null;
    }
    const name = cleanString(raw.name, MAX_NAME);
    if (!name) {
        return null;
    }
    const kind = VALID_KINDS.has(raw.kind) ? raw.kind : "process";
    const state = VALID_STATES.has(raw.state) ? raw.state : "stopped";
    return {
        kind,
        name,
        user: cleanString(raw.user, MAX_NAME),
        labels: parseLabels(raw.labels),
        state,
        restarts: nonNegInt(raw.restarts),
        oom_kills: nonNegInt(raw.oom_kills),
        job: raw.job === true,
        cpu_millicores: nonNegInt(raw.cpu_millicores),
        mem_bytes: nonNegInt(raw.mem_bytes),
        io_read_bps: nonNeg(raw.io_read_bps),
        io_write_bps: nonNeg(raw.io_write_bps),
        net_rx_bps: nullableNonNeg(raw.net_rx_bps),
        net_tx_bps: nullableNonNeg(raw.net_tx_bps),
    };
}

/**
 * Normalize host metrics from a sample.
 * @param {unknown} raw Raw host object
 * @returns {object} Normalized host metrics
 */
function parseHost(raw) {
    const h = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const disk = [];
    if (Array.isArray(h.disk)) {
        for (const item of h.disk.slice(0, 32)) {
            if (!item || typeof item !== "object") {
                continue;
            }
            const mount = cleanString(item.mount, MAX_NAME);
            if (!mount) {
                continue;
            }
            disk.push({
                mount,
                used: nonNegInt(item.used),
                total: nonNegInt(item.total),
            });
        }
    }
    return {
        cpu_millicores: nonNegInt(h.cpu_millicores),
        load1: nonNeg(h.load1),
        mem_used: nonNegInt(h.mem_used),
        swap_used: nonNegInt(h.swap_used),
        disk,
        io_read_bps: nonNeg(h.io_read_bps),
        io_write_bps: nonNeg(h.io_write_bps),
        net_rx_bps: nonNeg(h.net_rx_bps),
        net_tx_bps: nonNeg(h.net_tx_bps),
    };
}

/**
 * Normalize the last lines of units that failed. The agent removes secrets, and this removes what it missed.
 * @param {unknown} raw Raw logs
 * @returns {{unit: string, text: string}[]} Logs
 */
function parseLogs(raw) {
    if (!Array.isArray(raw)) {
        return [];
    }
    return raw
        .slice(0, MAX_LOGS)
        .map((entry) => ({
            unit: cleanString(entry?.unit, MAX_NAME),
            text: (Array.isArray(entry?.lines) ? entry.lines.slice(-MAX_LOG_LINES) : [])
                .map((line) => scrubText(cleanString(line, MAX_LOG_LINE)))
                .join("\n"),
        }))
        .filter(({ unit, text }) => unit && text);
}

/**
 * Normalize the summary of SSH sign-ins.
 * @param {unknown} raw Raw summary
 * @returns {?{failed: number, accepted: object[]}} Summary, null when the agent could not read the log
 */
function parseLogins(raw) {
    if (!Array.isArray(raw?.accepted)) {
        return null;
    }
    return {
        failed: nonNegInt(raw.failed),
        accepted: raw.accepted
            .slice(0, MAX_LOGINS)
            .map((login) => ({
                user: cleanString(login?.user, 40),
                ip: cleanString(login?.ip, 45),
                method: cleanString(login?.method, 40),
                failures: nonNegInt(login?.failures),
            }))
            .filter(({ user, ip }) => user && ip),
    };
}

/**
 * Normalize optional host facts metadata.
 * @param {unknown} raw Raw facts object
 * @returns {?object} Normalized facts or null
 */
function parseFacts(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return null;
    }
    return {
        hostname: cleanString(raw.hostname, MAX_NAME),
        os: cleanString(raw.os, MAX_NAME),
        kernel: cleanString(raw.kernel, MAX_NAME),
        arch: cleanString(raw.arch, 32),
        cpu_count: nonNegInt(raw.cpu_count),
        mem_total: nonNegInt(raw.mem_total),
        uptime_s: nonNegInt(raw.uptime_s),
        reboot_required: Boolean(raw.reboot_required),
        // Agents before 0.2.0 do not send these, and null means "not known"
        swap_total: raw.swap_total === undefined ? null : nonNegInt(raw.swap_total),
        updates: Number.isInteger(raw.updates) ? nonNegInt(raw.updates) : null,
        security_updates: Number.isInteger(raw.security_updates) ? nonNegInt(raw.security_updates) : null,
        open_ports: Array.isArray(raw.open_ports)
            ? raw.open_ports.filter((port) => Number.isInteger(port) && port > 0 && port < 65536).slice(0, MAX_PORTS)
            : null,
        logins: parseLogins(raw.logins),
    };
}

/**
 * Normalize optional software inventory entries.
 * @param {unknown} raw Raw software array
 * @returns {?object[]} Normalized software list or null when absent
 */
function parseSoftware(raw) {
    if (!Array.isArray(raw)) {
        return null;
    }
    const out = [];
    for (const item of raw.slice(0, MAX_SOFTWARE)) {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
            continue;
        }
        const name = cleanString(item.name, MAX_NAME);
        if (!name) {
            continue;
        }
        out.push({
            name,
            version: cleanString(item.version, MAX_NAME),
            source: VALID_SOURCES.has(item.source) ? item.source : "binary",
        });
    }
    return out;
}

/**
 * Validate and sanitize an incoming agent v1 payload.
 * @param {unknown} body Decoded JSON body
 * @param {number} now Current unix timestamp in seconds
 * @returns {object} Sanitized payload
 * @throws {PayloadError} When body structure or protocol version is invalid
 */
function parsePayload(body, now = Math.floor(Date.now() / 1000)) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new PayloadError("Payload must be a JSON object");
    }
    if (body.v !== 1) {
        throw new PayloadError("Unsupported payload version");
    }
    if (!Array.isArray(body.samples)) {
        throw new PayloadError("Payload samples must be an array");
    }

    const samples = [];
    for (const rawSample of body.samples) {
        if (!rawSample || typeof rawSample !== "object" || Array.isArray(rawSample)) {
            continue;
        }
        const ts = Number(rawSample.ts);
        if (!Number.isFinite(ts) || ts <= 0) {
            continue;
        }
        const sec = Math.floor(ts);
        if (sec > now + MAX_FUTURE_SKEW_SEC || sec < now - MAX_PAST_SKEW_SEC) {
            continue;
        }

        const workloads = [];
        if (Array.isArray(rawSample.workloads)) {
            for (const rawWorkload of rawSample.workloads) {
                if (workloads.length >= MAX_WORKLOADS) {
                    break;
                }
                const w = parseWorkload(rawWorkload);
                if (w) {
                    workloads.push(w);
                }
            }
        }

        samples.push({
            ts: sec,
            host: parseHost(rawSample.host),
            workloads,
            logs: parseLogs(rawSample.logs),
        });
    }

    samples.sort((a, b) => a.ts - b.ts);
    const boundedSamples = samples.length > MAX_SAMPLES ? samples.slice(-MAX_SAMPLES) : samples;

    const facts = parseFacts(body.facts);
    if (facts) {
        facts.booted_at = facts.uptime_s > 0 && body.sent_at ? nonNegInt(body.sent_at) - facts.uptime_s : null;
    }

    return {
        v: 1,
        agent_version: cleanString(body.agent_version, 32),
        sent_at: nonNegInt(body.sent_at),
        facts,
        samples: boundedSamples,
        software: parseSoftware(body.software),
    };
}

module.exports = {
    PayloadError,
    MAX_SAMPLES,
    MAX_WORKLOADS,
    MAX_NAME,
    MAX_LABELS,
    MAX_LABEL_LEN,
    MAX_SOFTWARE,
    parsePayload,
};
