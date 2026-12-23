const crypto = require("crypto");
const { R } = require("redbean-node");
const { betterAuthDecrypt, betterAuthEncrypt } = require("../better-auth");
const { requireServer } = require("../servers/servers");

const MAX_LABELS = 20;
const MAX_LABEL_LENGTH = 50;
const MAX_NAME_LENGTH = 100;

/**
 * Find the GitHub Actions runner service among a server's workloads.
 * @param {object[]} snapshot Workload list the agent last reported
 * @returns {?string} Runner name from `actions.runner.<scope>.<name>.service`, or null
 */
function detectRunnerName(snapshot) {
    for (const w of Array.isArray(snapshot) ? snapshot : []) {
        const match = typeof w?.name === "string" ? /^actions\.runner\.(.+)\.service$/.exec(w.name) : null;
        const name = match ? match[1].split(".").pop() : "";
        if (name) {
            return name;
        }
    }
    return null;
}

/**
 * Normalise runner labels: trimmed, lower-cased, de-duplicated, capped.
 * @param {string | string[]} raw Comma separated text or a list
 * @returns {string[]} Labels
 * @throws {Error} When no label is left
 */
function parseLabels(raw) {
    const parts = Array.isArray(raw) ? raw : String(raw ?? "").split(",");
    const labels = [];
    for (const part of parts) {
        const label = String(part).trim().toLowerCase().slice(0, MAX_LABEL_LENGTH);
        if (label && !labels.includes(label)) {
            labels.push(label);
        }
    }
    if (labels.length === 0) {
        throw new Error("Add at least one label");
    }
    return labels.slice(0, MAX_LABELS);
}

/**
 * Whether a job's requested labels all belong to this runner.
 * @param {unknown} requested The `labels` array of a workflow_job
 * @param {string[]} runnerLabels Labels stored on the runner
 * @returns {boolean} True when requested is a non-empty subset, ignoring case
 */
function labelsMatch(requested, runnerLabels) {
    return (
        Array.isArray(requested) &&
        requested.length > 0 &&
        requested.every((l) => typeof l === "string" && runnerLabels.includes(l.toLowerCase()))
    );
}

/**
 * @param {?string} raw Comma-joined labels column
 * @returns {string[]} Labels
 */
function splitLabels(raw) {
    return raw ? raw.split(",").filter(Boolean) : [];
}

/**
 * Decrypt the webhook secret of a server row.
 * @param {object} serverRow Server database row
 * @returns {Promise<?string>} The secret, or null when none is stored
 */
async function loadWebhookSecret(serverRow) {
    return serverRow?.webhook_secret ? betterAuthDecrypt(serverRow.webhook_secret) : null;
}

/**
 * @param {number} serverId Server ID
 * @returns {Promise<void>}
 */
async function markVerified(serverId) {
    await R.knex("server").where({ id: serverId }).update({ webhook_verified_at: R.knex.fn.now() });
}

/**
 * Read the runner settings of a server, with the runner name the agent detected.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @returns {Promise<{runnerName: string, labels: string[], detectedName: ?string, verified: boolean, webhookSecret: ?string, hasToken: boolean}>} Settings, with a null secret when the stored one cannot be read
 * @throws {Error} When the server is not found
 */
async function getRunnerSetup(userId, serverId) {
    const row = await requireServer(userId, serverId);
    let snapshot = [];
    try {
        snapshot = JSON.parse(row.snapshot || "[]");
    } catch {
        // an unreadable snapshot only means nothing is detected
    }
    let webhookSecret = null;
    try {
        webhookSecret = await loadWebhookSecret(row);
    } catch {
        // an unreadable secret must not block the admin from rotating it
    }
    return {
        runnerName: row.runner_name ?? "",
        labels: splitLabels(row.runner_labels),
        detectedName: detectRunnerName(snapshot),
        verified: !!row.webhook_verified_at,
        webhookSecret,
        // The token itself never leaves the server
        hasToken: !!row.github_token,
    };
}

/**
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @returns {Promise<{verified: boolean}>} Whether GitHub has delivered a signed event since the secret was set
 * @throws {Error} When the server is not found
 */
async function getRunnerStatus(userId, serverId) {
    return { verified: !!(await requireServer(userId, serverId)).webhook_verified_at };
}

/**
 * @returns {Promise<{plain: string, encrypted: string}>} A new webhook secret
 */
async function newSecret() {
    const plain = crypto.randomBytes(32).toString("hex");
    return { plain, encrypted: await betterAuthEncrypt(plain) };
}

/**
 * Save the runner name and labels. The webhook secret is created on the first save and kept after that.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {{runnerName: string, labels: string | string[]}} input Settings
 * @returns {Promise<{webhookSecret: string}>} The webhook secret
 * @throws {Error} When the name or labels are invalid, or the server is not found or is not a runner machine
 */
async function saveRunner(userId, serverId, input) {
    const row = await requireServer(userId, serverId);
    // A runner machine is created with an empty runner name; a plain server has none
    if (row.runner_name === null || row.runner_name === undefined) {
        throw new Error("Server is not a runner machine");
    }
    const runnerName = typeof input?.runnerName === "string" ? input.runnerName.trim() : "";
    if (!runnerName || runnerName.length > MAX_NAME_LENGTH) {
        throw new Error("Enter the runner name");
    }
    const labels = parseLabels(input?.labels);
    const update = { runner_name: runnerName, runner_labels: labels.join(",") };
    let webhookSecret = await loadWebhookSecret(row);
    if (!webhookSecret) {
        const secret = await newSecret();
        webhookSecret = secret.plain;
        update.webhook_secret = secret.encrypted;
    }
    await R.knex("server").where({ id: row.id }).update(update);
    return { webhookSecret };
}

/**
 * Replace the webhook secret and clear the verified flag.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @returns {Promise<{webhookSecret: string}>} The new secret
 * @throws {Error} When the server is not found
 */
async function rotateWebhookSecret(userId, serverId) {
    const row = await requireServer(userId, serverId);
    const secret = await newSecret();
    await R.knex("server").where({ id: row.id }).update({
        webhook_secret: secret.encrypted,
        webhook_verified_at: null,
    });
    return { webhookSecret: secret.plain };
}

module.exports = {
    detectRunnerName,
    parseLabels,
    labelsMatch,
    getRunnerSetup,
    getRunnerStatus,
    saveRunner,
    rotateWebhookSecret,
    loadWebhookSecret,
    markVerified,
};
