const net = require("node:net");
const { Globalping } = require("globalping");
const { Settings } = require("../settings");
const { version } = require("../../package.json");

const LOCATIONS = [{ continent: "EU" }, { continent: "AS" }, { continent: "NA" }];
const TIMEOUT_MS = 25 * 1000;
const HTTP_TYPES = ["http", "keyword", "json-query", "real-browser"];

/**
 * @param {string} host Hostname
 * @returns {boolean} True when the name can only work inside a private network
 */
function isPrivateHost(host) {
    if (host.startsWith("[") || net.isIP(host)) {
        return true;
    }
    return !host.includes(".") || /\.(local|localhost|internal|lan|home|test|intranet)$/i.test(host);
}

/**
 * @param {object} monitor Monitor
 * @returns {?URL} Address to ask other locations about, or null when they could not or should not see it
 */
function publicTarget(monitor) {
    if (!HTTP_TYPES.includes(monitor.type) || monitor.proxy_id) {
        return null;
    }
    let url;
    try {
        url = new URL(monitor.url);
    } catch {
        return null;
    }
    // The address is sent to a public service, so one that carries a login or a query stays here
    if (!/^https?:$/.test(url.protocol) || url.username || url.search || isPrivateHost(url.hostname)) {
        return null;
    }
    return url;
}

/**
 * @param {{probe: object, result: object}} entry One Globalping result
 * @returns {{region: string, place: string, ok: boolean, status: ?number, totalMs: ?number}} What that location saw
 */
function describeProbe({ probe, result }) {
    const status = Number.isInteger(result?.statusCode) ? result.statusCode : null;
    return {
        region: probe?.continent ?? "",
        place: [probe?.city, probe?.country].filter(Boolean).join(", "),
        // Any answer below 500 proves that the server is reachable from there
        ok: result?.status === "finished" && status !== null && status < 500,
        status,
        totalMs: result?.timings?.total ?? null,
    };
}

/**
 * Load the address of a monitor from a few places in the world.
 * @param {object} monitor Monitor
 * @param {object} client Globalping client, replaceable in tests
 * @returns {Promise<object[]>} What each place saw. Empty when nobody can be asked. Never throws.
 */
async function measurePlaces(monitor, client = null) {
    const url = publicTarget(monitor);
    if (!url) {
        return [];
    }
    let timer;
    try {
        const probe =
            client ??
            new Globalping({
                auth: await Settings.get("globalpingApiToken"),
                agent: `Statusboard/${version}`,
            });
        const measure = async () => {
            const created = await probe.createMeasurement({
                type: "http",
                target: url.hostname,
                inProgressUpdates: false,
                locations: LOCATIONS,
                measurementOptions: {
                    protocol: url.protocol === "https:" ? "HTTPS" : "HTTP",
                    ...(url.port ? { port: Number(url.port) } : {}),
                    request: { method: "GET", path: url.pathname },
                },
            });
            if (!created.ok) {
                return [];
            }
            const measurement = await probe.awaitMeasurement(created.data.id);
            return measurement.ok ? (measurement.data.results ?? []).map(describeProbe) : [];
        };
        const timeout = new Promise((resolve) => {
            timer = setTimeout(() => resolve([]), TIMEOUT_MS);
        });
        return await Promise.race([measure(), timeout]);
    } catch {
        return [];
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Ask a few places in the world whether they can reach a monitor.
 * @param {object} monitor Monitor
 * @param {object} client Globalping client, replaceable in tests
 * @returns {Promise<{state: "confirmed"|"local"|"unknown", places: object[]}>} "local" when most places get an answer.
 * Never throws: when nobody can be asked the state is "unknown" and the alert goes out.
 */
async function askOtherLocations(monitor, client = null) {
    const places = await measurePlaces(monitor, client);
    if (places.length === 0) {
        return { state: "unknown", places };
    }
    const reached = places.filter((place) => place.ok).length;
    return { state: reached * 2 > places.length ? "local" : "confirmed", places };
}

module.exports = { askOtherLocations, measurePlaces, publicTarget };
