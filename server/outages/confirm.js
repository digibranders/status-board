const net = require("node:net");
const { Globalping } = require("globalping");
const { Settings } = require("../settings");
const { version } = require("../../package.json");

const LOCATIONS = [{ continent: "EU" }, { continent: "AS" }, { continent: "NA" }];
const TIMEOUT_MS = 25 * 1000;
const MAX_ROUTE_LENGTH = 6000;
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
 * @param {(client: object) => Promise<*>} work What to ask Globalping
 * @param {?object} client Globalping client, replaceable in tests
 * @param {*} otherwise Result when it fails or takes too long
 * @returns {Promise<*>} Result of the work. Never throws.
 */
async function ask(work, client, otherwise) {
    let timer;
    try {
        const globalping =
            client ??
            new Globalping({
                auth: await Settings.get("globalpingApiToken"),
                agent: `Statusboard/${version}`,
            });
        const timeout = new Promise((resolve) => {
            timer = setTimeout(() => resolve(otherwise), TIMEOUT_MS);
        });
        return await Promise.race([work(globalping), timeout]);
    } catch {
        return otherwise;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Follow the way to a monitor from a place that could not reach it, to see where it stops.
 * @param {object} monitor Monitor
 * @param {object[]} places What askOtherLocations() returned
 * @param {object} client Globalping client, replaceable in tests
 * @returns {Promise<string>} Table of the hops, empty when nobody can be asked. Never throws.
 */
async function traceRoute(monitor, places, client = null) {
    const url = publicTarget(monitor);
    const from = places.find((place) => !place.ok);
    if (!url || !from) {
        return "";
    }
    const work = async (globalping) => {
        const created = await globalping.createMeasurement({
            type: "mtr",
            target: url.hostname,
            inProgressUpdates: false,
            limit: 1,
            locations: from.region ? [{ continent: from.region }] : LOCATIONS,
            measurementOptions: {
                protocol: "TCP",
                port: Number(url.port) || (url.protocol === "https:" ? 443 : 80),
                packets: 3,
            },
        });
        const measurement = created.ok ? await globalping.awaitMeasurement(created.data.id) : created;
        const [entry] = measurement.ok ? (measurement.data.results ?? []) : [];
        if (entry?.result?.status !== "finished" || !entry.result.rawOutput) {
            return "";
        }
        return `${describeProbe(entry).place}\n${entry.result.rawOutput}`.slice(0, MAX_ROUTE_LENGTH);
    };
    return ask(work, client, "");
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
    const work = async (globalping) => {
        const created = await globalping.createMeasurement({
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
        const measurement = await globalping.awaitMeasurement(created.data.id);
        return measurement.ok ? (measurement.data.results ?? []).map(describeProbe) : [];
    };
    return ask(work, client, []);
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

module.exports = { askOtherLocations, measurePlaces, publicTarget, traceRoute };
