const axios = require("axios");
const compareVersions = require("compare-versions");
const { Settings } = require("../settings");
const { log } = require("../../src/util");
const { buildUpdateSpec } = require("./push-payload");
const { getDefaultPushSender } = require("./push-sender");
const { getUserIdsWithPhones } = require("./devices");

const RELEASES_URL = "https://api.github.com/repos/digibranders/status-board/releases?per_page=100";
const TAG_PREFIX = "app-v";
const CACHE_MS = 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15 * 1000;
const NOTES_MAX_LENGTH = 2000;
const ANNOUNCED_SETTING_KEY = "mobileAppUpdateAnnounced";
const ANNOUNCED_SETTING_TYPE = "mobileAppUpdate";

/**
 * @typedef {object} AppUpdate
 * @property {string} version Version without the tag prefix, for example "1.10.0"
 * @property {string} apkUrl Download address of the Android APK
 * @property {string} sha256Url Download address of the checksum file for the APK
 * @property {string} releaseUrl Page of the release on GitHub
 * @property {string} notes Release notes, cut to a short length
 */

/**
 * @param {string} latest Version that may be newer
 * @param {string} installed Version the phone runs
 * @returns {boolean} True only when both are versions and `latest` is higher
 */
function isNewerVersion(latest, installed) {
    if (!compareVersions.validate(latest) || !compareVersions.validate(installed)) {
        return false;
    }
    return compareVersions.compare(latest, installed, ">");
}

/**
 * Pick the newest app release out of a GitHub releases response. Only releases tagged `app-v<version>` count, and only
 * when they have both the APK and its `.sha256` file. Drafts and pre-releases are skipped.
 * @param {unknown} releases Response of the GitHub "list releases" API
 * @returns {?AppUpdate} The newest qualifying release, or null when there is none
 */
function pickLatestAppRelease(releases) {
    if (!Array.isArray(releases)) {
        return null;
    }

    let best = null;
    for (const entry of releases) {
        if (!entry || entry.draft || entry.prerelease || typeof entry.tag_name !== "string" || !entry.tag_name.startsWith(TAG_PREFIX)) {
            continue;
        }
        const version = entry.tag_name.slice(TAG_PREFIX.length);
        if (!compareVersions.validate(version)) {
            continue;
        }

        const assets = Array.isArray(entry.assets) ? entry.assets : [];
        const apk = assets.find((asset) => typeof asset?.name === "string" && asset.name.endsWith(".apk"));
        const checksum = apk ? assets.find((asset) => asset?.name === `${apk.name}.sha256`) : undefined;
        if (!apk || !checksum) {
            continue;
        }

        if (!best || compareVersions.compare(version, best.version, ">")) {
            best = {
                version,
                apkUrl: apk.browser_download_url,
                sha256Url: checksum.browser_download_url,
                releaseUrl: entry.html_url,
                notes: String(entry.body ?? "").slice(0, NOTES_MAX_LENGTH),
            };
        }
    }
    return best;
}

/**
 * @returns {Promise<unknown>} Releases of the status-board repository, newest first. Public, so no token is sent.
 */
async function fetchGithubReleases() {
    const response = await axios.get(RELEASES_URL, {
        headers: { Accept: "application/vnd.github+json" },
        timeout: REQUEST_TIMEOUT_MS,
    });
    return response.data;
}

/**
 * @returns {Promise<?string>} The version announced last, or null when none has been announced yet
 */
async function loadAnnouncedVersion() {
    const saved = await Settings.get(ANNOUNCED_SETTING_KEY);
    return saved ? String(saved) : null;
}

/**
 * @param {string} version Version that is now announced
 * @returns {Promise<void>}
 */
async function saveAnnouncedVersion(version) {
    await Settings.set(ANNOUNCED_SETTING_KEY, version, ANNOUNCED_SETTING_TYPE);
}

/**
 * Keeps the latest app release in memory for an hour, and announces a newer one to every phone once.
 * Dependencies are replaceable so the cache and the announcement can be tested without GitHub, the database or push.
 * @param {object} deps Replaceable dependencies, each defaulting to the real implementation when left out
 * @param {() => Promise<unknown>} deps.fetchReleases Loads the GitHub releases
 * @param {() => number} deps.now Current time in milliseconds
 * @param {() => Promise<?string>} deps.loadAnnounced Version announced last
 * @param {(version: string) => Promise<void>} deps.saveAnnounced Stores the version as announced
 * @param {() => Promise<string[]>} deps.listUserIds Accounts that have phones
 * @param {(userId: string, spec: object) => Promise<unknown>} deps.sendToUser Sends one spec to one account's phones
 * @returns {{getLatest: () => Promise<?AppUpdate>, checkAndAnnounce: () => Promise<number>}} Checker
 */
function createAppUpdateChecker(deps = {}) {
    // Each dependency is optional: callers pass only the ones they replace
    const fetchReleases = deps.fetchReleases ?? fetchGithubReleases;
    const now = deps.now ?? Date.now;
    const loadAnnounced = deps.loadAnnounced ?? loadAnnouncedVersion;
    const saveAnnounced = deps.saveAnnounced ?? saveAnnouncedVersion;
    const listUserIds = deps.listUserIds ?? getUserIdsWithPhones;
    const sendToUser = deps.sendToUser ?? ((userId, spec) => getDefaultPushSender().send(userId, spec));

    /** @type {?AppUpdate} */
    let latest = null;
    /** @type {?number} */
    let checkedAt = null;
    /** @type {?Promise<?AppUpdate>} */
    let inFlight = null;

    /**
     * A failed check keeps the last good release and still counts as a check, so GitHub is not asked again for an hour.
     * @returns {Promise<?AppUpdate>} Latest release after the check
     */
    async function refresh() {
        try {
            latest = pickLatestAppRelease(await fetchReleases());
        } catch (error) {
            log.info("app-update", "Failed to check for app updates:", error.message);
        }
        checkedAt = now();
        return latest;
    }

    /**
     * @returns {Promise<?AppUpdate>} The latest release, refreshed when the cache is older than an hour
     */
    async function getLatest() {
        if (checkedAt !== null && now() - checkedAt < CACHE_MS) {
            return latest;
        }
        inFlight ??= refresh().finally(() => {
            inFlight = null;
        });
        return inFlight;
    }

    /**
     * The first version seen is remembered without a push, so a server that starts with a release already out does
     * not alert every phone about it. After that, a newer version is saved first and then sent once to each account.
     * A failing account is skipped, because its phones are not retried.
     * @returns {Promise<number>} How many accounts were sent the notice
     */
    async function checkAndAnnounce() {
        const found = await getLatest();
        if (!found) {
            return 0;
        }
        const announced = await loadAnnounced();
        if (!announced) {
            await saveAnnounced(found.version);
            return 0;
        }
        if (!isNewerVersion(found.version, announced)) {
            return 0;
        }

        await saveAnnounced(found.version);
        let sent = 0;
        for (const userId of await listUserIds()) {
            try {
                await sendToUser(userId, buildUpdateSpec(found.version));
                sent += 1;
            } catch (error) {
                log.info("app-update", "Could not send the update notice:", error.message);
            }
        }
        return sent;
    }

    return { getLatest, checkAndAnnounce };
}

/** @type {?ReturnType<typeof createAppUpdateChecker>} */
let defaultChecker = null;

/**
 * @returns {ReturnType<typeof createAppUpdateChecker>} The checker shared by the route and the hourly check
 */
function getDefaultAppUpdateChecker() {
    defaultChecker ??= createAppUpdateChecker();
    return defaultChecker;
}

/**
 * Checks for a new app release now and then every hour. Call once after the server is listening.
 * @returns {void}
 */
function startAppUpdateChecks() {
    const check = () =>
        getDefaultAppUpdateChecker()
            .checkAndAnnounce()
            .catch((error) => log.info("app-update", "Update check failed:", error.message));
    void check();
    setInterval(check, CACHE_MS).unref();
}

module.exports = {
    ANNOUNCED_SETTING_KEY,
    CACHE_MS,
    createAppUpdateChecker,
    getDefaultAppUpdateChecker,
    isNewerVersion,
    pickLatestAppRelease,
    startAppUpdateChecks,
};
