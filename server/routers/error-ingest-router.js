const express = require("express");
const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { decodeBody, parseEnvelope } = require("../errors/envelope");
const { recordVisit } = require("../errors/web-vitals");

const MAX_COMPRESSED_BYTES = 2 * 1024 * 1024;
const MAX_ENVELOPE_BYTES = 10 * 1024 * 1024;
const MAX_EVENT_BYTES = 1024 * 1024;
const MAX_CHECK_IN_BYTES = 10 * 1024;
const MAX_VISIT_BYTES = 4 * 1024;
const EVENTS_PER_MINUTE = 120;
const REQUESTS_PER_MINUTE = 600;
// An envelope that carries its key only inside is read before the sender is known, so it gets a smaller allowance
const MAX_UNAUTHENTICATED_BYTES = 256 * 1024;

// Everything Statusboard does not store. SDKs stop sending these for the given number of seconds.
const UNUSED =
    "transaction;span;session;replay;profile;profile_chunk;log_item;log_byte;trace_metric;attachment";

/**
 * @param {express.Request} request Request
 * @param {number} limit Largest body to read
 * @returns {Promise<Buffer>} Raw body
 */
async function readBody(request, limit) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > limit) {
            throw new Error("Body is too large");
        }
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

/**
 * The endpoint the Sentry SDKs send to. It must be mounted before any body parser.
 * @param {object} options Options
 * @param {{accept: (project: object, raw: object) => boolean, acceptFeedback: Function}} options.ingest Event queue
 * @param {(project: object, payload: object) => Promise<boolean>} options.onCheckIn Called for a check-in of a scheduled job
 * @param {number} options.eventsPerMinute Limit per project
 * @param {() => number} options.now Clock
 * @returns {express.Router} Router
 */
function createErrorIngestRouter({
    ingest,
    onCheckIn = async () => false,
    eventsPerMinute = EVENTS_PER_MINUTE,
    now = Date.now,
}) {
    const router = express.Router();
    const windows = new Map();

    /**
     * @param {string} name What is being counted, per project
     * @param {number} count Amount in this request
     * @param {number} limit Amount allowed per minute
     * @returns {boolean} True while within the limit
     */
    function withinLimit(name, count, limit) {
        const minute = Math.floor(now() / 60000);
        let window = windows.get(name);
        if (!window || window.minute !== minute) {
            window = { minute, used: 0 };
            windows.set(name, window);
        }
        window.used += count;
        return window.used <= limit;
    }

    /**
     * @param {express.Response} response Response
     * @returns {void}
     */
    function tooMany(response) {
        response.set({ "Retry-After": "60", "X-Sentry-Rate-Limits": "60:default;error:project" });
        response.status(429).json({ detail: "Rate limited" });
    }

    /**
     * @param {number} projectId Project
     * @param {string} key DSN key
     * @returns {Promise<?object>} The project, when the key is its own
     */
    async function findProject(projectId, key) {
        if (typeof key !== "string") {
            return null;
        }
        return (await R.knex("error_project").where({ id: projectId, public_key: key }).first()) ?? null;
    }

    router.use("/api/:projectId(\\d+)/envelope", (request, response, next) => {
        // Browsers post from the monitored site, which is always another origin
        response.set({
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "content-type, content-encoding, x-sentry-auth",
            "Access-Control-Expose-Headers": "x-sentry-rate-limits, retry-after",
        });
        if (request.method === "OPTIONS") {
            response.status(204).end();
            return;
        }
        next();
    });

    // From public/web-vitals.js. A beacon is plain text, so the browser asks nothing first and ignores the answer.
    router.post("/api/:projectId(\\d+)/vitals", async (request, response) => {
        try {
            const project = await findProject(Number(request.params.projectId), request.query.key);
            if (!project) {
                response.status(403).end();
                return;
            }
            if (!withinLimit(`vitals:${project.id}`, 1, REQUESTS_PER_MINUTE)) {
                response.status(429).end();
                return;
            }
            await recordVisit(project, JSON.parse((await readBody(request, MAX_VISIT_BYTES)).toString("utf8")));
            response.status(204).end();
        } catch (e) {
            log.debug("errors", `Rejected page visit: ${e.message}`);
            response.status(400).end();
        }
    });

    router.post("/api/:projectId(\\d+)/envelope", async (request, response) => {
        try {
            const projectId = Number(request.params.projectId);
            const sentKey =
                request.query.sentry_key ??
                /sentry_key=([0-9a-zA-Z]+)/.exec(request.headers["x-sentry-auth"] ?? "")?.[1];
            let project = null;
            if (sentKey !== undefined) {
                project = await findProject(projectId, sentKey);
                if (!project) {
                    response.status(403).json({ detail: "Unknown project or key" });
                    return;
                }
                if (!withinLimit(`requests:${projectId}`, 1, REQUESTS_PER_MINUTE)) {
                    tooMany(response);
                    return;
                }
            }

            const limit = project ? MAX_ENVELOPE_BYTES : MAX_UNAUTHENTICATED_BYTES;
            const body = await decodeBody(
                await readBody(request, Math.min(limit, MAX_COMPRESSED_BYTES)),
                request.headers["content-encoding"],
                limit
            );
            const { header, items } = parseEnvelope(body);

            project ??= await findProject(projectId, /\/\/([0-9a-zA-Z]+)[:@]/.exec(header.dsn ?? "")?.[1]);
            if (!project) {
                response.status(403).json({ detail: "Unknown project or key" });
                return;
            }

            response.set("X-Sentry-Rate-Limits", `3600:${UNUSED}:project`);
            const events = items.filter(
                (item) => ["event", "feedback"].includes(item.header.type) && item.payload.length <= MAX_EVENT_BYTES
            );

            if (events.length > 0) {
                const accepted =
                    withinLimit(`events:${projectId}`, events.length, eventsPerMinute) &&
                    events.every((item) => {
                        const raw = JSON.parse(item.payload.toString("utf8"));
                        return item.header.type === "event"
                            ? ingest.accept(project, raw)
                            : ingest.acceptFeedback(project, raw);
                    });
                if (!accepted) {
                    tooMany(response);
                    return;
                }
            }
            const checkIns = items.filter(
                (item) => item.header.type === "check_in" && item.payload.length <= MAX_CHECK_IN_BYTES
            );
            if (checkIns.length > 0 && !withinLimit(`checkins:${projectId}`, checkIns.length, eventsPerMinute)) {
                tooMany(response);
                return;
            }
            for (const item of checkIns) {
                await onCheckIn(project, JSON.parse(item.payload.toString("utf8")));
            }
            response.json({ id: header.event_id });
        } catch (e) {
            log.debug("errors", `Rejected envelope: ${e.message}`);
            response.status(400).json({ detail: "Invalid envelope" });
        }
    });

    return router;
}

module.exports = {
    createErrorIngestRouter,
};
