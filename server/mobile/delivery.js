const { R } = require("redbean-node");

const MAX_ERROR_LENGTH = 1000;

/**
 * Store what happened when an alert was sent to one channel.
 * @param {object} input Input
 * @param {import("../notification-dispatch").DispatchResult} input.result Result from `dispatchAll`
 * @param {?number} input.monitorId Monitor the alert was about, null for tests and domain notices
 * @param {string} input.incidentKey Incident the alert belongs to, empty when there is none
 * @param {string} input.kind down, up, cert, domain or test
 * @returns {Promise<void>}
 */
async function recordDelivery({ result, monitorId, incidentKey, kind }) {
    await R.knex("notification_delivery").insert({
        notification_id: result.notificationId,
        monitor_id: monitorId || null,
        incident_key: incidentKey || "",
        kind,
        status: result.status,
        error: result.error ? String(result.error).slice(0, MAX_ERROR_LENGTH) : null,
        latency_ms: result.latencyMs,
    });
}

/**
 * @param {object} filter Filter
 * @param {string} filter.incidentKey Only deliveries for this outage
 * @param {number} filter.monitorId Only deliveries for this monitor
 * @param {number} filter.limit Maximum rows, newest first
 * @returns {Promise<object[]>} Deliveries with the channel name
 */
async function listDeliveries({ incidentKey, monitorId, limit = 50 }) {
    const query = R.knex("notification_delivery as d")
        .join("notification as n", "n.id", "d.notification_id")
        .select("d.id", "d.notification_id", "n.name", "d.kind", "d.status", "d.error", "d.latency_ms", "d.created_date")
        .orderBy("d.id", "desc")
        .limit(limit);

    if (incidentKey) {
        query.where("d.incident_key", incidentKey);
    }
    if (monitorId) {
        query.where("d.monitor_id", monitorId);
    }
    return query;
}

module.exports = {
    listDeliveries,
    recordDelivery,
};
