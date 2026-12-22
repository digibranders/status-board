const NotificationProvider = require("./notification-provider");
const { buildAlertSpec, describeAlert, parseStoredTime } = require("../mobile/push-payload");
const { seesMonitor } = require("../team/access");
const { phonesOf } = require("../team/oncall");

/**
 * Pushes alerts to the phones registered by the app. The channel belongs to a user and reaches every enabled device
 * of that user. A critical outage goes to the alarm engine, which rings until someone acknowledges. Everything else
 * is sent once through the push sender.
 */
class MobilePush extends NotificationProvider {
    name = "MobilePush";

    /**
     * Dependencies are resolved when a send happens, not here, because the provider is constructed at server start
     * before the database is ready.
     * @param {object} deps Replaceable in tests
     * @param {{send: Function}} deps.sender Push sender, defaults to the shared one
     * @param {object} deps.engine Alarm engine, defaults to the process-wide one
     * @param {(incidentKey: string) => Promise<boolean>} deps.isSilenced Says whether an outage is acknowledged or snoozed, defaults to the stored state
     * @param {typeof phonesOf} deps.phonesOf Whose phones an alert goes to, defaults to the on-call rota
     */
    constructor({ sender, engine, isSilenced, phonesOf } = {}) {
        super();
        this.deps = { sender, engine, isSilenced, phonesOf };
    }

    /**
     * @returns {{sender: {send: Function}, engine: object, isSilenced: (incidentKey: string) => Promise<boolean>, phonesOf: Function}} The dependencies, with defaults filled in
     */
    resolveDeps() {
        return {
            sender: this.deps.sender ?? require("../mobile/push-sender").getDefaultPushSender(),
            engine: this.deps.engine ?? require("../mobile/alarm").getAlarmEngine(),
            isSilenced: this.deps.isSilenced ?? require("../mobile/ack").isSilenced,
            phonesOf: this.deps.phonesOf ?? phonesOf,
        };
    }

    /**
     * @inheritDoc
     * @param {object} notification Channel config, with `userId` and `notificationId` set from the owning notification row
     * @param {string} msg General message
     * @param {?object} monitorJSON Monitor details
     * @param {?object} heartbeatJSON Heartbeat details
     * @param {?{kind: string}} meta Says what a send without a heartbeat is: test, cert or domain
     * @returns {Promise<string>} Summary of what was sent
     */
    async send(notification, msg, monitorJSON = null, heartbeatJSON = null, meta = null) {
        if (!notification.userId) {
            throw new Error("This Phone push channel has no owner. Delete it and register the phone again.");
        }

        const { sender, engine, isSilenced, phonesOf: accountFor } = this.resolveDeps();
        const desc = describeAlert({ msg, monitorJSON, heartbeatJSON, meta });
        let delivery;

        if (desc.type === "emergency") {
            const result = await engine.open({
                userId: notification.userId,
                notificationId: notification.notificationId ?? null,
                monitorId: desc.monitorId,
                monitorName: desc.monitorName,
                incidentKey: desc.incidentKey,
                cause: desc.cause,
            });
            if (result.status === "known") {
                return "Already alarming for this outage";
            }
            if (result.status === "silenced") {
                return "Skipped, outage acknowledged or snoozed";
            }
            if (result.status === "joined") {
                return "Added to the active alarm";
            }
            delivery = result.delivery;
        } else {
            // A repeat alert for an outage someone already acknowledged should not ring again. Recoveries still do.
            if (desc.kind === "down" && desc.incidentKey && (await isSilenced(desc.incidentKey))) {
                return "Skipped, outage acknowledged or snoozed";
            }
            const options = {};
            if (desc.kind === "up") {
                const { replaceTag } = await engine.resolve({ incidentKey: desc.incidentKey, monitorId: desc.monitorId });
                if (replaceTag !== null) {
                    options.tag = replaceTag;
                }
            }
            const spec = buildAlertSpec(desc, options);
            // A repeat that comes late, and the recovery after it, reach everyone
            const startedAt = parseStoredTime(heartbeatJSON?.downSince ?? heartbeatJSON?.lastDownTime);
            delivery = await sender.send(notification.userId, spec, {
                onlyAccount: desc.kind === "test" ? null : await accountFor(notification.userId, startedAt || Date.now()),
                forScope: (scope) => (desc.monitorId && seesMonitor(scope, desc.monitorId) ? spec : null),
            });
        }

        const noun = delivery.total === 1 ? "device" : "devices";
        if (delivery.delivered === 0) {
            throw new Error(
                delivery.total === 0
                    ? delivery.firstError
                    : `Push failed for all ${delivery.total} ${noun}: ${delivery.firstError ?? "unknown error"}`
            );
        }
        return `Sent to ${delivery.delivered} of ${delivery.total} ${noun}`;
    }
}

module.exports = MobilePush;
