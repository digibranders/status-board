const { checkLogin } = require("../util-server");
const { log } = require("../../src/util");
const pushSettings = require("../mobile/push-settings");
const { listDevices, removeDevice } = require("../mobile/devices");
const { acknowledge, snooze } = require("../mobile/ack");

/**
 * Hide what a client must never receive. The push token identifies a phone to Firebase.
 * @param {object} device Device row
 * @returns {object} Device without its push token
 */
function publicDevice(device) {
    const copy = { ...device };
    delete copy.push_token;
    return copy;
}

/**
 * @param {object} socket Socket with a session
 * @returns {void}
 * @throws {Error} When the user is not an admin, because the Firebase credential is shared by the whole server
 */
function checkAdmin(socket) {
    if ((socket.access?.role ?? socket.session?.user?.role) !== "admin") {
        throw new Error("Permission denied.");
    }
}

/**
 * Handlers for the mobile app settings page: the Firebase credential and the registered phones.
 * Registering a phone itself is a REST route, see routers/mobile-router.js.
 * @param {Socket} socket Socket.io instance
 * @param {object} options Options
 * @param {() => {onSilenced: (userId: string) => Promise<void>}} options.engine Returns the alarm engine, looked up when
 * first needed. Defaults to the process-wide engine.
 * @returns {void}
 */
function mobileSocketHandler(socket, { engine = () => require("../mobile/alarm").getAlarmEngine() } = {}) {
    const accountId = () => socket.access?.accountId ?? socket.userID;

    /**
     * @param {string} event Event name
     * @param {(...args: any[]) => Promise<object>} work Does the work and returns the fields to send back
     * @returns {void}
     */
    const handle = (event, work) => {
        socket.on(event, async (...args) => {
            const callback = args.pop();
            try {
                checkLogin(socket);
                callback({ ok: true, ...(await work(...args)) });
            } catch (e) {
                log.error("mobile", `${event}: ${e.message}`);
                callback({ ok: false, msg: e.message });
            }
        });
    };

    handle("getMobilePushStatus", async () => ({
        status: await pushSettings.getStatus(),
        apns: await pushSettings.getApnsStatus(),
        devices: (await listDevices(accountId())).map(publicDevice),
    }));

    handle("saveMobilePushServiceAccount", async (accountJson) => {
        checkAdmin(socket);
        await pushSettings.saveServiceAccount(accountJson);
        return { status: await pushSettings.getStatus() };
    });

    handle("clearMobilePushServiceAccount", async () => {
        checkAdmin(socket);
        await pushSettings.clearServiceAccount();
        return { status: await pushSettings.getStatus() };
    });

    handle("saveMobileApnsConfig", async (input) => {
        checkAdmin(socket);
        await pushSettings.saveApnsConfig(input);
        return { apns: await pushSettings.getApnsStatus() };
    });

    handle("clearMobileApnsConfig", async () => {
        checkAdmin(socket);
        await pushSettings.clearApnsConfig();
        return { apns: await pushSettings.getApnsStatus() };
    });

    handle("acknowledgeIncident", async (incidentKey) => {
        const state = await acknowledge({ userId: socket.userID, actorId: accountId(), incidentKey });
        await engine().onSilenced(socket.userID);
        return { state };
    });

    handle("snoozeIncident", async (incidentKey, minutes) => {
        const state = await snooze({ userId: socket.userID, actorId: accountId(), incidentKey, minutes });
        await engine().onSilenced(socket.userID);
        return { state };
    });

    handle("removeMobileDevice", async (deviceId) => {
        if (!(await removeDevice(accountId(), Number(deviceId)))) {
            throw new Error("Device not found");
        }
        return {};
    });
}

module.exports = {
    mobileSocketHandler,
};
