const express = require("express");
const { R } = require("redbean-node");
const { getSessionFromBearer } = require("../mobile/session");
const { resolveAccess, seesMonitor } = require("../team/access");
const { cleanMessage } = require("../team/gate");
const { listDevices, registerDevice, removeDevice } = require("../mobile/devices");
const { acknowledge, parseIncidentKey, snooze } = require("../mobile/ack");
const { getIncidentFeed } = require("../mobile/incidents");
const { listDeliveries } = require("../mobile/delivery");
const { generalErrorResponse } = require("../util2");
const { getAlarmEngine } = require("../mobile/alarm");
const { getDefaultAppUpdateChecker } = require("../mobile/app-update");

/**
 * REST routes for the mobile app. Everything else the app does goes over Socket.IO, as in the web app.
 * These exist because they must work without a socket: registering a push token, and acknowledging or snoozing from
 * a notification action while the app is not running.
 * Every route needs `Authorization: Bearer <session token>`.
 * @param {object} options Options
 * @param {(userId: string) => (Promise<void>|void)} options.onChannelsChanged Called when a route may have created a notification channel, so live clients can be told
 * @param {object} options.engine Alarm engine, defaults to the process-wide one and is looked up when a route first needs it
 * @param {{getLatest: () => Promise<?object>}} options.appUpdate Source of the latest app release, defaults to the process-wide checker
 * @returns {express.Router} Router
 */
function createMobileRouter({ onChannelsChanged = () => undefined, engine = null, appUpdate = null } = {}) {
    const router = express.Router();
    const alarm = () => engine ?? getAlarmEngine();
    const updates = () => appUpdate ?? getDefaultAppUpdateChecker();

    /**
     * @param {unknown} value Value from the request body
     * @returns {boolean} True for a positive whole number
     */
    const isId = (value) => Number.isInteger(value) && value > 0;

    /**
     * Acknowledge or snooze every incident that is ringing in the named session. A stale session id changes nothing.
     * @param {import("../team/access").Access} access Caller
     * @param {number} sessionId Session the caller names, which must still be the active one
     * @param {(incidentKey: string) => Promise<object>} apply Stores the acknowledgement or snooze for one incident
     * @returns {Promise<number>} How many incidents were changed
     */
    async function applyToRingingIncidents({ ownerId: userId, scope }, sessionId, apply) {
        const ringing = await alarm().activeIncidentKeys(userId, sessionId);
        const keys = ringing.filter((key) => seesMonitor(scope, parseIncidentKey(key).monitorId));
        for (const incidentKey of keys) {
            await apply(incidentKey);
        }
        await alarm().onSilenced(userId);
        return keys.length;
    }

    router.use("/api/mobile", async (req, res, next) => {
        const session = await getSessionFromBearer(req.headers.authorization);
        if (!session) {
            res.status(401).json({ ok: false, msg: "You are not logged in." });
            return;
        }
        const access = await resolveAccess(session.user);
        if (!access) {
            res.status(401).json({ ok: false, msg: "You are not on the team any more." });
            return;
        }
        // The data belongs to the owner, the phone to the person
        req.userId = access.ownerId;
        req.access = access;
        next();
    });

    router.get("/api/mobile/devices", async (req, res) => {
        try {
            res.json({ ok: true, devices: await listDevices(req.access.accountId) });
        } catch (e) {
            generalErrorResponse(res, e);
        }
    });

    router.post("/api/mobile/devices", async (req, res) => {
        try {
            const { platform, pushToken, deviceName, appVersion, osVersion, capabilities } = req.body ?? {};
            const device = await registerDevice({
                userId: req.userId,
                accountId: req.access.accountId,
                platform,
                pushToken,
                deviceName,
                appVersion,
                osVersion,
                capabilities,
            });
            // Registering the first phone creates the Phone push channel, which live clients have not seen yet
            await onChannelsChanged(req.userId);
            res.json({ ok: true, device });
        } catch (e) {
            generalErrorResponse(res, e);
        }
    });

    router.delete("/api/mobile/devices/:id", async (req, res) => {
        try {
            if (await removeDevice(req.access.accountId, Number(req.params.id))) {
                res.json({ ok: true });
            } else {
                res.status(404).json({ ok: false, msg: "Device not found" });
            }
        } catch (e) {
            generalErrorResponse(res, e);
        }
    });

    router.get("/api/mobile/incidents", async (req, res) => {
        try {
            const { state, before, limit } = req.query;
            res.json({
                ok: true,
                ...(await getIncidentFeed({
                    userId: req.userId,
                    monitorIds: req.access.scope && [...req.access.scope.monitorIds],
                    state: typeof state === "string" ? state : undefined,
                    before: typeof before === "string" ? before : null,
                    limit: typeof limit === "string" ? Number(limit) : undefined,
                })),
            });
        } catch (e) {
            generalErrorResponse(res, e);
        }
    });

    const mayRespond = async (req, res, next) => {
        const { incidentKey } = req.body ?? {};
        try {
            const outside = incidentKey !== undefined && !seesMonitor(req.access.scope, parseIncidentKey(incidentKey).monitorId);
            if (req.access.role === "viewer" || outside) {
                res.status(403).json({ ok: false, msg: "Your role does not allow this." });
                return;
            }
            next();
        } catch (e) {
            generalErrorResponse(res, e);
        }
    };

    router.post("/api/mobile/ack", mayRespond, async (req, res) => {
        try {
            const { incidentKey, sessionId } = req.body ?? {};
            if (sessionId !== undefined) {
                if (!isId(sessionId)) {
                    throw new Error("sessionId must be a number");
                }
                const acknowledged = await applyToRingingIncidents(req.access, sessionId, (key) =>
                    acknowledge({ userId: req.userId, actorId: req.access.accountId, incidentKey: key })
                );
                res.json({ ok: true, acknowledged });
                return;
            }
            const state = await acknowledge({ userId: req.userId, actorId: req.access.accountId, incidentKey });
            await alarm().onSilenced(req.userId);
            res.json({ ok: true, state });
        } catch (e) {
            generalErrorResponse(res, e);
        }
    });

    router.post("/api/mobile/snooze", mayRespond, async (req, res) => {
        try {
            const { incidentKey, sessionId, minutes } = req.body ?? {};
            if (sessionId !== undefined) {
                if (!isId(sessionId)) {
                    throw new Error("sessionId must be a number");
                }
                const snoozed = await applyToRingingIncidents(req.access, sessionId, (key) =>
                    snooze({ userId: req.userId, actorId: req.access.accountId, incidentKey: key, minutes })
                );
                res.json({ ok: true, snoozed });
                return;
            }
            const state = await snooze({ userId: req.userId, actorId: req.access.accountId, incidentKey, minutes });
            await alarm().onSilenced(req.userId);
            res.json({ ok: true, state });
        } catch (e) {
            generalErrorResponse(res, e);
        }
    });

    router.post("/api/mobile/receipt", async (req, res) => {
        try {
            const { deviceId, sessionId, stage } = req.body ?? {};
            if (!isId(deviceId) || !isId(sessionId) || !isId(stage)) {
                throw new Error("deviceId, sessionId and stage must be numbers");
            }
            res.json({ ok: true, recorded: await alarm().receipt({ userId: req.userId, deviceId, sessionId, stage }) });
        } catch (e) {
            generalErrorResponse(res, e);
        }
    });

    router.get("/api/mobile/alarm", async (req, res) => {
        try {
            const [state] = cleanMessage(req.access, "alarmState", [await alarm().getState(req.userId)]);
            res.json({ ok: true, ...state });
        } catch (e) {
            generalErrorResponse(res, e);
        }
    });

    router.get("/api/mobile/app-update", async (req, res) => {
        try {
            const latest = await updates().getLatest();
            res.json({ ok: true, ...(latest ?? { version: null }) });
        } catch (e) {
            generalErrorResponse(res, e);
        }
    });

    router.get("/api/mobile/deliveries", async (req, res) => {
        try {
            const incidentKey = req.query.incidentKey;
            const { monitorId } = parseIncidentKey(incidentKey);
            const monitor = await R.getRow("SELECT id FROM monitor WHERE id = ? AND user_id = ?", [monitorId, req.userId]);
            if (!monitor || !seesMonitor(req.access.scope, monitorId)) {
                throw new Error("Monitor not found");
            }
            res.json({ ok: true, deliveries: await listDeliveries({ incidentKey }) });
        } catch (e) {
            generalErrorResponse(res, e);
        }
    });

    return router;
}

module.exports = {
    createMobileRouter,
};
