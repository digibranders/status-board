const axios = require("axios");
const { log } = require("../../src/util");
const { Settings } = require("../settings");

const FEED = "https://endoflife.date/api";
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Products to look up, by the name an agent reports. Software that Ubuntu or Debian package themselves (nginx,
 * openssl, python3) gets their security fixes long after its own support ends, so only its container image counts.
 */
const PRODUCTS = {
    binary: { node: "nodejs", postgres: "postgresql" },
    "docker-image": {
        node: "nodejs",
        postgres: "postgresql",
        redis: "redis",
        mysql: "mysql",
        mariadb: "mariadb",
        mongo: "mongodb",
        nginx: "nginx",
        python: "python",
    },
};

/** @type {Map<string, {at: number, cycles: {cycle: string, eol: string|boolean}[]}>} */
const cache = new Map();

/**
 * @param {?object} facts Facts of a server
 * @param {object[]} software Software of a server
 * @returns {{product: string, name: string, version: string}[]} What has a known support period
 */
function supported(facts, software) {
    const found = [];
    const os = /^(Ubuntu|Debian)\D*(\d+(?:\.\d+)?)/i.exec(facts?.os ?? "");
    if (os) {
        found.push({ product: os[1].toLowerCase(), name: os[1], version: os[2] });
    }
    for (const { name, version, source } of software ?? []) {
        // Images come as "library/postgres" or "ghcr.io/x/postgres"; only the official ones follow the product
        const short = source === "docker-image" ? name.replace(/^(docker\.io\/)?library\//, "") : name;
        const product = PRODUCTS[source]?.[short];
        if (product && /^\d/.test(version)) {
            found.push({ product, name: short, version });
        }
    }
    return found;
}

/**
 * @param {{product: string, version: string}} item From supported()
 * @returns {string|boolean|null} Date support ends, true when it ended, false when no end is set, null when unknown
 */
function supportEnd({ product, version }) {
    const parts = /^\d+(\.\d+)*/.exec(version)?.[0].split(".") ?? [];
    const cycles = cache.get(product)?.cycles ?? [];
    // "20.11.1" belongs to cycle "20" for Node.js and "24.04.1" to "24.04" for Ubuntu: the longest match wins
    for (let length = parts.length; length > 0; length--) {
        const match = cycles.find(({ cycle }) => cycle === parts.slice(0, length).join("."));
        if (match) {
            return match.eol;
        }
    }
    return null;
}

/**
 * Get the support periods that are missing or a day old. Only the name of the product leaves this server.
 * @param {string[]} products Names from supported()
 * @param {(url: string) => Promise<{data: unknown}>} get Replaceable in tests
 * @returns {Promise<void>}
 */
async function refreshSupport(products, get = (url) => axios.get(url, { timeout: 10000, maxContentLength: 1024 * 1024 })) {
    if ((await Settings.get("lookUpSoftwareSupport")) === false) {
        cache.clear();
        return;
    }
    for (const product of new Set(products)) {
        if (Date.now() - (cache.get(product)?.at ?? 0) < DAY_MS) {
            continue;
        }
        try {
            const { data } = await get(`${FEED}/${product}.json`);
            if (!Array.isArray(data)) {
                throw new Error("unexpected answer");
            }
            const cycles = data
                .filter((row) => ["string", "boolean"].includes(typeof row?.eol))
                .map((row) => ({ cycle: String(row.cycle), eol: row.eol }));
            cache.set(product, { at: Date.now(), cycles });
        } catch (e) {
            log.warn("servers", `Cannot get the support dates of ${product}: ${e.message}`);
        }
    }
}

module.exports = { refreshSupport, supported, supportEnd };
