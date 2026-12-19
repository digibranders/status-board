const express = require("express");
const zlib = require("node:zlib");
const { promisify } = require("node:util");
const { log } = require("../../src/util");
const { findByToken } = require("../servers/servers");
const { PayloadError, parsePayload } = require("../servers/payload");

const gunzip = promisify(zlib.gunzip);

const MAX_COMPRESSED_BYTES = 2 * 1024 * 1024;
const MAX_INFLATED_BYTES = 10 * 1024 * 1024;
const DEFAULT_REQUESTS_PER_MINUTE = 30;

/**
 * Error raised when a request body exceeds size limits.
 */
class BodyTooLargeError extends Error {
    /**
     * @param {string} message Error message
     */
    constructor(message = "Payload too large") {
        super(message);
        this.status = 413;
    }
}

/**
 * Read raw request body up to a hard byte limit.
 * @param {express.Request} request Express request
 * @param {number} limit Maximum bytes to read
 * @returns {Promise<Buffer>} Raw body buffer
 * @throws {BodyTooLargeError} When request exceeds limit
 */
async function readRawBody(request, limit) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > limit) {
            throw new BodyTooLargeError("Payload too large");
        }
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

/**
 * Decode gzip or identity request body with inflated size cap.
 * @param {Buffer} raw Raw bytes
 * @param {string|undefined} encoding Content-Encoding header
 * @returns {Promise<Buffer>} Decoded bytes
 * @throws {BodyTooLargeError|PayloadError} When body exceeds inflated limit or has unsupported encoding
 */
async function decodeAgentBody(raw, encoding) {
    const enc = String(encoding || "identity")
        .trim()
        .toLowerCase();
    if (enc === "identity" || enc === "") {
        return raw;
    }
    if (enc !== "gzip") {
        throw new PayloadError(`Unsupported content encoding: ${enc}`);
    }
    try {
        return await gunzip(raw, { maxOutputLength: MAX_INFLATED_BYTES });
    } catch (err) {
        if (err.code === "ERR_BUFFER_TOO_LARGE") {
            throw new BodyTooLargeError("Inflated payload too large");
        }
        throw new PayloadError("Invalid gzip body");
    }
}

/**
 * Extract bearer token from Authorization header.
 * @param {unknown} header Raw Authorization header value
 * @returns {?string} Token string or null
 */
function extractBearerToken(header) {
    if (typeof header !== "string") {
        return null;
    }
    const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
    return match ? match[1] : null;
}

/**
 * Create Express router for server agent ingestion.
 * Must be mounted before express.json().
 * @param {object} options Router configuration
 * @param {{accept: (serverRow: object, parsed: object) => boolean}} options.ingest Ingest queue
 * @param {number} options.requestsPerMinute Rate limit per server per minute
 * @param {() => number} options.now Clock returning ms since epoch
 * @returns {express.Router} Router instance
 */
function createServerAgentRouter({ ingest, requestsPerMinute = DEFAULT_REQUESTS_PER_MINUTE, now = Date.now }) {
    const router = express.Router();
    const windows = new Map();

    /**
     * Track per-server request count within the current 1-minute bucket.
     * @param {number} serverId Server ID
     * @returns {boolean} True when within limit
     */
    function withinLimit(serverId) {
        const minute = Math.floor(now() / 60000);
        let entry = windows.get(serverId);
        if (!entry || entry.minute !== minute) {
            entry = { minute, used: 0 };
            windows.set(serverId, entry);
        }
        entry.used += 1;
        return entry.used <= requestsPerMinute;
    }

    router.post("/api/agent/v1/ingest", async (req, res) => {
        try {
            const token = extractBearerToken(req.headers.authorization);
            const serverRow = await findByToken(token);
            if (!serverRow) {
                res.status(401).json({ ok: false, msg: "Unauthorized" });
                return;
            }

            if (!withinLimit(serverRow.id)) {
                res.set("Retry-After", "60");
                res.status(429).json({ ok: false, msg: "Rate limited" });
                return;
            }

            const raw = await readRawBody(req, MAX_COMPRESSED_BYTES);
            const decoded = await decodeAgentBody(raw, req.headers["content-encoding"]);

            let json;
            try {
                json = JSON.parse(decoded.toString("utf8"));
            } catch {
                throw new PayloadError("Invalid JSON body");
            }

            const parsed = parsePayload(json, Math.floor(now() / 1000));
            if (!ingest.accept(serverRow, parsed)) {
                res.set("Retry-After", "60");
                res.status(429).json({ ok: false, msg: "Ingest queue full" });
                return;
            }

            res.status(202).json({ ok: true });
        } catch (err) {
            if (err instanceof BodyTooLargeError || err.status === 413) {
                res.status(413).json({ ok: false, msg: err.message });
                return;
            }
            if (err instanceof PayloadError || err.status === 400) {
                res.status(400).json({ ok: false, msg: err.message });
                return;
            }
            log.debug("servers", `Rejected agent ingest: ${err.message}`);
            res.status(400).json({ ok: false, msg: "Invalid payload" });
        }
    });

    return router;
}

module.exports = {
    createServerAgentRouter,
};
