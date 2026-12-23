const crypto = require("node:crypto");
const express = require("express");
const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { MAX_WEBHOOK_BYTES } = require("../ci/constants");
const { applyWorkflowJob, applyWorkflowRun } = require("../ci/runs");
const { loadWebhookSecret, markVerified } = require("../ci/runners");
const { BodyTooLargeError, createFailedAuthLimiter, readRawBody } = require("./server-agent-router");

const HANDLERS = new Map([
    ["workflow_job", applyWorkflowJob],
    ["workflow_run", applyWorkflowRun],
]);
const SIGNATURE_PATTERN = /^sha256=[0-9a-f]{64}$/;

/**
 * Check a GitHub signature over the raw body, in constant time.
 * @param {?string} secret Webhook secret
 * @param {Buffer} raw Raw request body
 * @param {unknown} header X-Hub-Signature-256 header value
 * @returns {boolean} True when the signature matches
 */
function signatureValid(secret, raw, header) {
    if (!secret || typeof header !== "string" || !SIGNATURE_PATTERN.test(header)) {
        return false;
    }
    const expected = Buffer.from("sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex"));
    const given = Buffer.from(header);
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

/**
 * Create the router for GitHub workflow_job and workflow_run webhooks.
 * Must be mounted before express.json(): the signature covers the raw bytes.
 * @param {object} options Router configuration
 * @param {(userId: string, serverId: number) => void} options.onChange Called after a run is stored or deleted
 * @param {() => number} options.now Clock returning ms since epoch
 * @returns {express.Router} Router instance
 */
function createGithubWebhookRouter({ onChange = () => undefined, now = Date.now } = {}) {
    const router = express.Router();
    const failedAuth = createFailedAuthLimiter(now);

    router.post("/api/github/webhook/:serverId", async (req, res) => {
        try {
            let raw;
            try {
                raw = await readRawBody(req, MAX_WEBHOOK_BYTES);
            } catch (err) {
                if (err instanceof BodyTooLargeError) {
                    res.status(413).json({ ok: false });
                    return;
                }
                throw err;
            }

            const serverId = /^\d{1,15}$/.test(req.params.serverId) ? Number(req.params.serverId) : null;
            const serverRow = serverId ? await R.knex("server").where({ id: serverId }).first() : null;
            let secret = null;
            if (serverRow && serverRow.runner_name !== null) {
                try {
                    secret = await loadWebhookSecret(serverRow);
                } catch (err) {
                    log.debug("ci", `Webhook secret unreadable for server ${serverId}: ${err.message}`);
                }
            }
            if (!signatureValid(secret, raw, req.get("x-hub-signature-256"))) {
                if (await failedAuth.record(req)) {
                    res.set("Retry-After", "60");
                    res.status(429).json({ ok: false });
                    return;
                }
                res.status(401).json({ ok: false });
                return;
            }

            const event = req.get("x-github-event");
            if (event === "ping") {
                // A form-encoded webhook signs fine but every job delivery would fail to parse, so it is not connected
                const type = (req.get("content-type") || "").split(";")[0].trim().toLowerCase();
                if (type !== "application/json") {
                    res.status(400).json({ ok: false, msg: "Set the webhook content type to application/json" });
                    return;
                }
                await markVerified(serverRow.id);
                res.status(200).json({ ok: true });
                return;
            }
            const apply = HANDLERS.get(event);
            if (!apply) {
                res.status(204).end();
                return;
            }

            let payload;
            try {
                payload = JSON.parse(raw.toString("utf8"));
            } catch {
                res.status(400).json({ ok: false });
                return;
            }
            if (!serverRow.webhook_verified_at) {
                await markVerified(serverRow.id);
            }
            let result;
            try {
                result = await apply(serverRow, payload);
            } catch (err) {
                log.debug("ci", `Rejected ${event} for server ${serverRow.id}: ${err.message}`);
                res.status(400).json({ ok: false });
                return;
            }
            if (result === "stored" || result === "deleted") {
                onChange(serverRow.user_id, serverRow.id);
            }
            res.status(202).json({ ok: true });
        } catch (err) {
            log.error("ci", `Webhook failed: ${err.message}`);
            res.status(500).json({ ok: false });
        }
    });

    return router;
}

module.exports = { createGithubWebhookRouter };
