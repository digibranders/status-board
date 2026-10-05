const { setSetting, setting } = require("./util-server");
const axios = require("axios");
const compareVersions = require("compare-versions");
const { log } = require("../src/util");

exports.version = require("../package.json").version;
exports.latestVersion = null;

// How much time in ms to wait between update checks
const UPDATE_CHECKER_INTERVAL_MS = 1000 * 60 * 60 * 48;
const UPDATE_CHECKER_RELEASES_URL = "https://api.github.com/repos/digibranders/status-board/releases?per_page=20";

let interval;

/**
 * Pick the newest stable ("slow") and pre-release ("beta") version out of a GitHub releases response
 * @param {object[]} releases Response of the GitHub "list releases" API, newest first
 * @returns {{slow: (string|null), beta: (string|null)}} Latest versions without the leading "v"
 */
exports.parseReleases = (releases) => {
    const versions = { slow: null, beta: null };

    if (!Array.isArray(releases)) {
        return versions;
    }

    for (const release of releases) {
        if (release.draft || typeof release.tag_name !== "string") {
            continue;
        }

        const version = release.tag_name.replace(/^v/, "");
        if (!compareVersions.validate(version)) {
            continue;
        }

        const key = release.prerelease ? "beta" : "slow";
        if (!versions[key] || compareVersions.compare(version, versions[key], ">")) {
            versions[key] = version;
        }
    }

    return versions;
};

exports.startInterval = () => {
    let check = async () => {
        if ((await setting("checkUpdate")) === false) {
            return;
        }

        log.debug("update-checker", "Retrieving latest versions");

        try {
            const res = await axios.get(UPDATE_CHECKER_RELEASES_URL, {
                headers: {
                    Accept: "application/vnd.github+json",
                },
                timeout: 15000,
            });

            const versions = exports.parseReleases(res.data);

            // For debug
            if (process.env.TEST_CHECK_VERSION === "1") {
                versions.slow = "1000.0.0";
            }

            let checkBeta = await setting("checkBeta");

            if (checkBeta && versions.beta) {
                if (!versions.slow || compareVersions.compare(versions.beta, versions.slow, ">")) {
                    exports.latestVersion = versions.beta;
                    return;
                }
            }

            if (versions.slow) {
                exports.latestVersion = versions.slow;
            }
        } catch (_) {
            log.info("update-checker", "Failed to check for new versions");
        }
    };

    check();
    interval = setInterval(check, UPDATE_CHECKER_INTERVAL_MS);
};

/**
 * Enable the check update feature
 * @param {boolean} value Should the check update feature be enabled?
 * @returns {Promise<void>}
 */
exports.enableCheckUpdate = async (value) => {
    await setSetting("checkUpdate", value);

    clearInterval(interval);

    if (value) {
        exports.startInterval();
    }
};

exports.socket = null;
