const { checkLogin } = require("../util-server");
const { Settings } = require("../settings");
const { normalizeBrandConfig } = require("../../src/util-brands");

const SETTING_KEY = "projectBrands";
const MAX_CONFIG_BYTES = 64 * 1024;

/**
 * Store backed by the setting table.
 * @type {{get: () => Promise<unknown>, set: (value: object) => Promise<void>}}
 */
const settingStore = {
    get: () => Settings.get(SETTING_KEY),
    set: (value) => Settings.set(SETTING_KEY, value, "general"),
};

/**
 * Register the events that read and save how items are grouped into brands on the Projects screens.
 * @param {object} socket Socket.io socket
 * @param {{get: () => Promise<unknown>, set: (value: object) => Promise<void>}} store Where the config lives
 * @returns {void}
 */
function projectBrandsSocketHandler(socket, store = settingStore) {
    socket.on("getProjectBrands", async (callback) => {
        if (typeof callback !== "function") {
            return;
        }
        try {
            checkLogin(socket);
            callback({ ok: true, config: normalizeBrandConfig(await store.get()) });
        } catch (e) {
            callback({ ok: false, msg: e.message });
        }
    });

    socket.on("setProjectBrands", async (config, callback) => {
        if (typeof callback !== "function") {
            return;
        }
        try {
            checkLogin(socket);
            const clean = normalizeBrandConfig(config);
            if (JSON.stringify(clean).length > MAX_CONFIG_BYTES) {
                throw new Error("Brand settings are too large");
            }
            await store.set(clean);
            callback({ ok: true, config: clean });
        } catch (e) {
            callback({ ok: false, msg: e.message });
        }
    });
}

module.exports = { projectBrandsSocketHandler, SETTING_KEY };
