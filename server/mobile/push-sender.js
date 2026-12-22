const { createHash } = require("node:crypto");
const { buildAndroidMessage, buildApnsRequest } = require("./push-payload");
const { createFcmClient } = require("./fcm");
const { createApnsClient } = require("./apns");
const pushSettings = require("./push-settings");
const { getEnabledDevices, recordPushResult, removeDeviceByToken } = require("./devices");

/** Reasons a push service gives for a device token that will never work again */
const DEAD_TOKEN_CODES = ["UNREGISTERED", "Unregistered"];

/**
 * Creates the FCM and APNs clients that the default sender reuses while the saved key does not change, so the access
 * token and the HTTP/2 connection are not rebuilt for every push.
 * @returns {{createFcm: (account: object) => {send: Function}, createApns: (config: object) => {send: Function, close: Function}}} Cached factories
 */
function createCachedClients() {
    /** @type {Map<string, object>} */
    const fcmClients = new Map();
    /** @type {Map<string, object>} */
    const apnsClients = new Map();

    return {
        createFcm(account) {
            const key = `${account.client_email}:${createHash("sha256").update(account.private_key).digest("hex")}`;
            if (!fcmClients.has(key)) {
                fcmClients.clear();
                const NotificationProvider = require("../notification-providers/notification-provider");
                const axiosConfig = new NotificationProvider().getAxiosConfigWithProxy({});
                fcmClients.set(key, createFcmClient({ serviceAccount: account, axiosConfig }));
            }
            return fcmClients.get(key);
        },
        createApns(config) {
            const key = `${config.keyId}:${config.production}:${createHash("sha256").update(config.keyP8).digest("hex")}`;
            if (!apnsClients.has(key)) {
                for (const old of apnsClients.values()) {
                    old.close();
                }
                apnsClients.clear();
                apnsClients.set(key, createApnsClient({ config }));
            }
            return apnsClients.get(key);
        },
    };
}

/**
 * @param {() => Promise<?object>} load Loader of a saved credential
 * @returns {Promise<{value?: ?object, error?: Error}>} The credential, or the error that stopped it loading
 */
async function settleLoad(load) {
    try {
        return { value: await load() };
    } catch (error) {
        return { error };
    }
}

/**
 * Delivers a push spec to the phones of a user: Android through Firebase Cloud Messaging and iPhones through APNs
 * directly, because the token an iPhone gives the app is an APNs token that FCM rejects.
 * @param {object} deps Replaceable in tests
 * @param {() => Promise<?object>} deps.loadServiceAccount Finds the saved Firebase service account
 * @param {() => Promise<?object>} deps.loadApnsConfig Finds the saved APNs key
 * @param {(account: object) => {send: Function}} deps.createFcm Creates an FCM client for an account
 * @param {(config: object) => {send: Function, close: Function}} deps.createApns Creates an APNs client for a key
 * @returns {{send: Function}} Sender
 */
function createPushSender(deps = {}) {
    const cached = deps.createFcm && deps.createApns ? null : createCachedClients();
    const loadServiceAccount = deps.loadServiceAccount ?? pushSettings.loadServiceAccount;
    const loadApnsConfig = deps.loadApnsConfig ?? pushSettings.loadApnsConfig;
    const createFcm = deps.createFcm ?? cached.createFcm;
    const createApns = deps.createApns ?? cached.createApns;

    return {
        /**
         * @param {string} userId Owner of the phones
         * @param {object} spec Spec from the payload builders
         * @param {object} options Options
         * @param {"data"|"system"} options.androidForm Form of the Android message, "data" unless told otherwise
         * @param {?number[]} options.deviceIds Device ids to restrict to, null for every enabled device
         * @param {?string} options.onlyAccount Whose phones to use. Falls back to all when none of them can be reached.
         * @param {(scope: object) => ?object} options.forScope Push for someone limited to brands, null for none
         * @returns {Promise<{total: number, delivered: number, firstError: ?string, results: {deviceId: number, platform: string, ok: boolean, error: ?string}[]}>} Outcome, which does not throw for a failing device
         * @throws {Error} When push is not configured or the user has no phone
         */
        async send(userId, spec, options = {}) {
            const { androidForm = "data", deviceIds = null, onlyAccount = null, forScope = () => spec } = options;
            // A key that cannot be read must only stop the phones that need it, so each load is kept apart
            const [fcmLoad, apnsLoad] = await Promise.all([settleLoad(loadServiceAccount), settleLoad(loadApnsConfig)]);
            const account = fcmLoad.value ?? null;
            const apns = apnsLoad.value ?? null;
            if (!account && !apns) {
                throw (
                    fcmLoad.error ??
                    apnsLoad.error ??
                    new Error(
                        "Phone push is not configured. Add a Firebase service account (Android) or an APNs key (iPhone) in the mobile app settings."
                    )
                );
            }

            let devices = await getEnabledDevices(userId);
            if (deviceIds) {
                devices = devices.filter((device) => deviceIds.includes(device.id));
            }
            const specs = new Map(devices.map((device) => [device.id, device.scope ? forScope(device.scope) : spec]));
            const hadDevices = devices.length > 0;
            devices = devices.filter((device) => specs.get(device.id));
            if (hadDevices && devices.length === 0) {
                return { total: 0, delivered: 0, firstError: "No phone is allowed to see this monitor.", results: [] };
            }
            if (devices.length === 0) {
                throw new Error("No phone is registered. Sign in on the mobile app to register one.");
            }

            const theirs = devices.filter((device) => (device.account_id ?? device.user_id) === onlyAccount);
            const narrowed = theirs.length > 0 && theirs.length < devices.length;
            if (narrowed) {
                devices = theirs;
            }

            const fcm = account ? createFcm(account) : null;
            const apnsClient = apns ? createApns(apns) : null;
            const settled = await Promise.allSettled(
                devices.map(async (device) => {
                    if (device.platform === "ios") {
                        if (!apnsClient) {
                            throw apnsLoad.error ?? new Error("iPhone push is not set up on the server. Add an APNs key in the mobile app settings.");
                        }
                        const { headers, body } = buildApnsRequest(device, specs.get(device.id), apns.bundleId);
                        return apnsClient.send({ token: device.push_token, headers, body });
                    }
                    if (!fcm) {
                        throw fcmLoad.error ?? new Error("Android push is not set up on the server. Add a Firebase service account in the mobile app settings.");
                    }
                    return fcm.send(buildAndroidMessage(device, specs.get(device.id), androidForm));
                })
            );

            const results = await Promise.all(
                settled.map(async (outcome, index) => {
                    const device = devices[index];
                    if (outcome.status === "fulfilled") {
                        await recordPushResult(device.id, true);
                        return { deviceId: device.id, platform: device.platform, ok: true, error: null };
                    }
                    if (DEAD_TOKEN_CODES.includes(outcome.reason?.code)) {
                        await removeDeviceByToken(device.push_token);
                    }
                    return {
                        deviceId: device.id,
                        platform: device.platform,
                        ok: false,
                        error: outcome.reason?.message ?? "unknown error",
                    };
                })
            );

            if (narrowed && !results.some((result) => result.ok)) {
                return this.send(userId, spec, { ...options, onlyAccount: null });
            }
            return {
                total: results.length,
                delivered: results.filter((result) => result.ok).length,
                firstError: results.find((result) => !result.ok)?.error ?? null,
                results,
            };
        },
    };
}

/** @type {?{send: Function}} */
let defaultSender = null;

/**
 * @returns {{send: Function}} The sender shared by the provider and the alarm engine, created on first use
 */
function getDefaultPushSender() {
    defaultSender ??= createPushSender();
    return defaultSender;
}

module.exports = {
    createPushSender,
    getDefaultPushSender,
};
