const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { Settings } = require("../settings");
const { alertDetails } = require("./alert-details");
const { classifyForAutofix } = require("./autofix-gate");

const HEADLINES = {
    new: "New error",
    regressed: "Error is back",
    escalating: "Error is escalating",
    woken: "Ignored error is back",
};
const WINDOW_MS = 60 * 60 * 1000;
const MAX_ALERTS_PER_WINDOW = 10;
// Whole words only, so that "latest" or "devops" still alert
const QUIET_ENVIRONMENT = /(^|[-_ .])(preview|dev|development|test|testing|local|localhost)($|[-_ .])/i;

/**
 * @param {string} text Text an attacker may have written
 * @returns {string} Text that cannot mention people in a chat channel
 */
function defuse(text) {
    return text.slice(0, 200).replace(/@/g, "@\u200b").replace(/<!/g, "<\u200b!");
}

/**
 * @param {object} row Notification row
 * @param {string} message Alert text
 * @param {object} meta What the alert is about
 * @returns {Promise<void>}
 */
async function sendToChannels(row, message, meta) {
    const { Notification } = require("../notification");
    await Notification.sendAll(row, message, null, null, meta);
}

/**
 * Send alerts for new, returning and escalating errors through the project's channels, or those its rules name.
 * @param {object} options Options
 * @param {(channels: object[], message: string, meta: object) => Promise<void>} options.send Delivery, replaceable in tests
 * @param {() => number} options.now Clock
 * @returns {{alert: (project: object, issue: object, event: object) => Promise<void>}} Alerter
 */
function createAlerter({ send = sendToChannels, now = Date.now } = {}) {
    const sent = new Map();
    const held = new Map();

    return {
        async alert(project, issue, event) {
            if (!issue.change || project.alert_mode === "off" || QUIET_ENVIRONMENT.test(event.environment)) {
                return;
            }
            const ids = issue.channels ?? JSON.parse(project.notification_ids || "[]");
            if (ids.length === 0) {
                return;
            }

            const recent = (sent.get(project.id) ?? []).filter((time) => now() - time < WINDOW_MS);
            sent.set(project.id, recent);
            if (recent.length > MAX_ALERTS_PER_WINDOW) {
                held.set(project.id, (held.get(project.id) ?? 0) + 1);
                return;
            }
            recent.push(now());

            const channels = await R.knex("notification")
                .where({ user_id: project.user_id, active: true })
                .whereIn("id", ids);
            if (channels.length === 0) {
                return;
            }

            const baseUrl = await Settings.get("primaryBaseURL");
            const link = baseUrl ? `${baseUrl.replace(/\/+$/, "")}/errors/${issue.issueId}` : "";
            const lines =
                recent.length > MAX_ALERTS_PER_WINDOW
                    ? [`[${project.name}] Many new errors. Further alerts are paused for up to an hour.`]
                    : [
                          `[${project.name}] ${HEADLINES[issue.change]}: ${defuse(issue.title)}`,
                          defuse(issue.culprit),
                          event.environment ? `Environment: ${defuse(event.environment)}` : "",
                          held.has(project.id) ? `Alerts held back earlier: ${held.get(project.id)}` : "",
                      ];
            if (recent.length <= MAX_ALERTS_PER_WINDOW) {
                held.delete(project.id);
            }
            lines.push(link);

            // The classifier must never drop the alert for every channel
            let autofix;
            try {
                // From the raw event, which has the stack frames that alertDetails drops
                autofix = classifyForAutofix(event);
            } catch (error) {
                log.warn("errors", `Cannot classify issue ${issue.issueId} for auto-fix: ${error.message}`);
                autofix = { verdict: "skip", category: "third_party", reason: "classifier failed" };
            }

            await send(channels, lines.filter(Boolean).join("\n"), {
                kind: "error",
                monitorId: null,
                monitorName: project.name,
                repo: project.github_repo || "",
                // The phone app opens this issue when the alert is tapped
                issueId: issue.issueId,
                // Email and webhook send these; chat and push keep to the message
                error: recent.length > MAX_ALERTS_PER_WINDOW ? null : alertDetails(project.name, issue, event, link),
                autofix,
            });
        },
    };
}

/**
 * @param {Error} error Failure while alerting, which must never reach the ingest path
 * @returns {void}
 */
function logAlertFailure(error) {
    log.error("errors", `Cannot send error alert: ${error.message}`);
}

module.exports = {
    createAlerter,
    defuse,
    sendToChannels,
    logAlertFailure,
};
