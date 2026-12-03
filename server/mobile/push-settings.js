const { Settings } = require("../settings");
const { betterAuthDecrypt, betterAuthEncrypt } = require("../better-auth");
const { parseServiceAccount } = require("./fcm");
const { parseApnsConfig } = require("./apns");

const SETTING_KEY = "mobilePushServiceAccount";
const APNS_SETTING_KEY = "mobilePushApns";
const SETTING_TYPE = "mobilePush";

/**
 * Save the Firebase service account used to send push alerts. The JSON holds a private key, so it is stored
 * encrypted with the better-auth secret and is never returned to a client.
 * @param {string} accountJson Contents of the service account JSON downloaded from the Firebase console
 * @returns {Promise<void>}
 * @throws {Error} When the JSON is invalid. Nothing is changed in that case.
 */
async function saveServiceAccount(accountJson) {
    const account = parseServiceAccount(accountJson);
    await Settings.set(SETTING_KEY, await betterAuthEncrypt(JSON.stringify(account)), SETTING_TYPE);
}

/**
 * @returns {Promise<?object>} The decrypted service account, or null when none is saved
 * @throws {Error} When the saved account cannot be decrypted, for example after the auth secret changed
 */
async function loadServiceAccount() {
    const encrypted = await Settings.get(SETTING_KEY);
    if (!encrypted) {
        return null;
    }
    try {
        return parseServiceAccount(await betterAuthDecrypt(encrypted));
    } catch (e) {
        throw new Error("The saved Firebase service account cannot be read. Save it again in the mobile app settings.");
    }
}

/**
 * @returns {Promise<{configured: boolean, projectId?: string, clientEmail?: string}>} What a client may see
 */
async function getStatus() {
    const account = await loadServiceAccount();
    if (!account) {
        return { configured: false };
    }
    return { configured: true, projectId: account.project_id, clientEmail: account.client_email };
}

/**
 * @returns {Promise<void>}
 */
async function clearServiceAccount() {
    await Settings.set(SETTING_KEY, "", SETTING_TYPE);
}

/**
 * Save the APNs key used to push to iPhones. The .p8 key is a private key, so the whole config is stored encrypted
 * with the better-auth secret and is never returned to a client.
 * @param {object} input Key contents and identifiers, see `parseApnsConfig`
 * @returns {Promise<void>}
 * @throws {Error} When the details are invalid. Nothing is changed in that case.
 */
async function saveApnsConfig(input) {
    const config = parseApnsConfig(input);
    await Settings.set(APNS_SETTING_KEY, await betterAuthEncrypt(JSON.stringify(config)), SETTING_TYPE);
}

/**
 * @returns {Promise<?object>} The decrypted APNs config, or null when none is saved
 * @throws {Error} When the saved config cannot be decrypted, for example after the auth secret changed
 */
async function loadApnsConfig() {
    const encrypted = await Settings.get(APNS_SETTING_KEY);
    if (!encrypted) {
        return null;
    }
    try {
        return parseApnsConfig(JSON.parse(await betterAuthDecrypt(encrypted)));
    } catch (e) {
        throw new Error("The saved APNs key cannot be read. Save it again in the mobile app settings.");
    }
}

/**
 * @returns {Promise<{configured: boolean, keyId?: string, teamId?: string, bundleId?: string, production?: boolean}>} What a client may see
 */
async function getApnsStatus() {
    const config = await loadApnsConfig();
    if (!config) {
        return { configured: false };
    }
    return { configured: true, keyId: config.keyId, teamId: config.teamId, bundleId: config.bundleId, production: config.production };
}

/**
 * @returns {Promise<void>}
 */
async function clearApnsConfig() {
    await Settings.set(APNS_SETTING_KEY, "", SETTING_TYPE);
}

module.exports = {
    clearApnsConfig,
    getApnsStatus,
    loadApnsConfig,
    saveApnsConfig,
    clearServiceAccount,
    getStatus,
    loadServiceAccount,
    saveServiceAccount,
};
