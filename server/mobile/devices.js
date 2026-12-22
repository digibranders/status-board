const { R } = require("redbean-node");
const { toSqlDateTime } = require("./time");
const { accessOf } = require("../team/access");

const PLATFORMS = ["ios", "android"];
const CAPABILITY_KEYS = ["criticalAlerts", "dndBypass", "fullScreenIntent", "batteryExempt", "timeSensitive"];
const MAX_TOKEN_LENGTH = 512;
const MAX_NAME_LENGTH = 255;

const MOBILE_PUSH_TYPE = "MobilePush";
const MOBILE_PUSH_NAME = "Phone push";

/**
 * @param {?object} row Database row
 * @returns {?object} Row with the JSON and boolean columns decoded
 */
function decode(row) {
    if (!row) {
        return null;
    }
    let capabilities = {};
    try {
        capabilities = row.capabilities ? JSON.parse(row.capabilities) : {};
    } catch (e) {
        capabilities = {};
    }
    return { ...row, enabled: Boolean(row.enabled), capabilities };
}

/**
 * Keep only the capability flags the server knows about, so a client cannot store arbitrary data.
 * @param {unknown} capabilities Value sent by the app
 * @returns {Record<string, boolean>} Known flags as booleans
 */
function cleanCapabilities(capabilities) {
    const result = {};
    for (const key of CAPABILITY_KEYS) {
        if (capabilities && typeof capabilities === "object" && key in capabilities) {
            result[key] = capabilities[key] === true;
        }
    }
    return result;
}

/**
 * Make sure the user has a Phone push channel, created as a default channel so new monitors use it.
 * @param {string} userId Owner of the channel
 * @returns {Promise<number>} Id of the notification row
 */
async function ensureMobilePushChannel(userId) {
    const rows = await R.getAll("SELECT id, config FROM notification WHERE user_id = ?", [userId]);
    const existing = rows.find((row) => {
        try {
            return JSON.parse(row.config).type === MOBILE_PUSH_TYPE;
        } catch (e) {
            return false;
        }
    });
    if (existing) {
        return existing.id;
    }

    const bean = R.dispense("notification");
    bean.name = MOBILE_PUSH_NAME;
    bean.user_id = userId;
    bean.is_default = true;
    bean.config = JSON.stringify({
        name: MOBILE_PUSH_NAME,
        type: MOBILE_PUSH_TYPE,
        isDefault: true,
        applyExisting: false,
    });
    await R.store(bean);
    return bean.id;
}

/**
 * Register a phone, or refresh it when the same push token registers again.
 * A token that moves to another user is reassigned, because it belongs to whoever signed in on the phone last.
 * @param {object} input Device details sent by the app
 * @param {string} input.userId Owner of the monitors the phone is alerted about
 * @param {string} input.accountId Whose phone it is, the owner by default
 * @param {string} input.platform ios or android
 * @param {string} input.pushToken FCM registration token
 * @param {string} input.deviceName Name shown in the device list
 * @param {string} input.appVersion App version
 * @param {string} input.osVersion OS version
 * @param {object} input.capabilities What the phone can do for alerts
 * @returns {Promise<object>} The stored device
 * @throws {Error} When the platform or token is invalid
 */
async function registerDevice({ userId, accountId = userId, platform, pushToken, deviceName, appVersion, osVersion, capabilities }) {
    if (!PLATFORMS.includes(platform)) {
        throw new Error(`Unknown platform, expected one of ${PLATFORMS.join(", ")}`);
    }
    const token = typeof pushToken === "string" ? pushToken.trim() : "";
    if (token === "" || token.length > MAX_TOKEN_LENGTH) {
        throw new Error("A push token of up to 512 characters is required");
    }

    const fields = {
        user_id: userId,
        account_id: accountId,
        platform,
        device_name: String(deviceName || "Phone").slice(0, MAX_NAME_LENGTH),
        app_version: appVersion ? String(appVersion).slice(0, 50) : null,
        os_version: osVersion ? String(osVersion).slice(0, 50) : null,
        capabilities: JSON.stringify(cleanCapabilities(capabilities)),
        enabled: true,
        last_seen_at: toSqlDateTime(new Date()),
    };

    const existing = await R.getRow("SELECT id FROM mobile_device WHERE push_token = ?", [token]);
    let id;
    if (existing) {
        await R.knex("mobile_device").where({ id: existing.id }).update(fields);
        id = existing.id;
    } else {
        [id] = await R.knex("mobile_device").insert({ ...fields, push_token: token });
    }

    await ensureMobilePushChannel(userId);
    return decode(await R.getRow("SELECT * FROM mobile_device WHERE id = ?", [id]));
}

/**
 * @param {string} accountId Whose phones
 * @returns {Promise<object[]>} All devices of the user, newest first, each with last_emergency_received_at: the latest
 * time the phone confirmed an emergency ring (UTC text), or null
 */
async function listDevices(accountId) {
    const rows = await R.getAll("SELECT * FROM mobile_device WHERE account_id = ? ORDER BY id DESC", [accountId]);
    const receipts = await R.knex("alarm_ring as r")
        .join("mobile_device as d", "d.id", "r.device_id")
        .where("d.account_id", accountId)
        .whereNotNull("r.received_at")
        .groupBy("r.device_id")
        .select("r.device_id")
        .max({ last: "r.received_at" });
    const lastByDevice = new Map(receipts.map((receipt) => [receipt.device_id, receipt.last]));
    return rows.map((row) => ({ ...decode(row), last_emergency_received_at: lastByDevice.get(row.id) ?? null }));
}

/**
 * @param {string} userId Owner
 * @returns {Promise<object[]>} Phones of the owner and the team that should receive alerts, each with the scope of the
 * person it belongs to
 */
async function getEnabledDevices(userId) {
    const rows = await R.getAll("SELECT * FROM mobile_device WHERE user_id = ? AND enabled = ?", [userId, true]);
    const devices = await Promise.all(
        rows.map(async (row) => ({ row, access: await accessOf(row.account_id ?? row.user_id) }))
    );
    return devices
        .filter(({ access }) => access?.ownerId === userId)
        .map(({ row, access }) => ({ ...decode(row), scope: access.scope }));
}

/**
 * @returns {Promise<string[]>} Ids of the owners that have at least one enabled phone
 */
async function getUserIdsWithPhones() {
    const rows = await R.getAll("SELECT DISTINCT user_id FROM mobile_device WHERE enabled = ?", [true]);
    return rows.map((row) => row.user_id);
}

/**
 * @param {string} accountId Caller, who may only remove their own devices
 * @param {number} id Device id
 * @returns {Promise<boolean>} True when a device was deleted
 */
async function removeDevice(accountId, id) {
    const deleted = await R.knex("mobile_device").where({ id, account_id: accountId }).del();
    return deleted > 0;
}

/**
 * Used when FCM says a token is dead.
 * @param {string} pushToken FCM registration token
 * @returns {Promise<void>}
 */
async function removeDeviceByToken(pushToken) {
    await R.knex("mobile_device").where({ push_token: pushToken }).del();
}

/**
 * @param {number} id Device id
 * @param {boolean} ok Did FCM accept the push?
 * @returns {Promise<void>}
 */
async function recordPushResult(id, ok) {
    if (ok) {
        await R.knex("mobile_device").where({ id }).update({ last_push_ok_at: toSqlDateTime(new Date()) });
    }
}

module.exports = {
    MOBILE_PUSH_TYPE,
    ensureMobilePushChannel,
    getEnabledDevices,
    getUserIdsWithPhones,
    listDevices,
    recordPushResult,
    registerDevice,
    removeDevice,
    removeDeviceByToken,
};
