const axios = require("axios");
const { MonitorType } = require("./monitor-type");
const { UP } = require("../../src/util");
const { optionsOf } = require("../monitors/options");

const STATUSPAGE = "/api/v2/summary.json";

/** Services with a feed that is known to work. Any other page made with Statuspage works by its address. */
const VENDORS = {
    vercel: { name: "Vercel", feed: `https://www.vercel-status.com${STATUSPAGE}` },
    cloudflare: { name: "Cloudflare", feed: `https://www.cloudflarestatus.com${STATUSPAGE}` },
    github: { name: "GitHub", feed: `https://www.githubstatus.com${STATUSPAGE}` },
    brevo: { name: "Brevo", feed: `https://status.brevo.com${STATUSPAGE}` },
    firebase: { name: "Firebase", feed: "https://status.firebase.google.com/incidents.json" },
    googlecloud: { name: "Google Cloud", feed: "https://status.cloud.google.com/incidents.json" },
};

const CACHE_MS = 60 * 1000;
const cache = new Map();

/** How bad a word from a feed is: 0 fine, 1 slower than usual, 2 out of order */
const LEVELS = {
    degraded_performance: 1,
    minor: 1,
    SERVICE_DISRUPTION: 1,
    partial_outage: 2,
    major_outage: 2,
    major: 2,
    critical: 2,
    SERVICE_OUTAGE: 2,
};

/**
 * @param {string} vendor Key of VENDORS, or "custom"
 * @param {?string} url Address of the status page, for "custom"
 * @returns {string} Address of the feed
 * @throws {Error} When the service is not known
 */
function feedOf(vendor, url) {
    if (vendor !== "custom") {
        if (!Object.hasOwn(VENDORS, vendor)) {
            throw new Error("Unknown service");
        }
        return VENDORS[vendor].feed;
    }
    const page = new URL(url);
    if (page.protocol !== "https:" && page.protocol !== "http:") {
        throw new Error("Only http and https are allowed");
    }
    return new URL(STATUSPAGE, page).href;
}

/**
 * Bring the two kinds of feed into one shape.
 * @param {unknown} data Decoded feed
 * @returns {{level: number, summary: string, components: {id: string, name: string, level: number}[]}} State
 * @throws {Error} When it is neither kind
 */
function readFeed(data) {
    if (Array.isArray(data)) {
        const levels = new Map();
        const titles = [];
        for (const incident of data) {
            const level = incident.end ? 0 : (LEVELS[incident.status_impact] ?? 0);
            if (level > 0) {
                titles.push(incident.external_desc);
            }
            for (const { title } of incident.affected_products ?? []) {
                levels.set(title, Math.max(levels.get(title) ?? 0, level));
            }
        }
        return {
            level: Math.max(0, ...levels.values()),
            summary: titles[0] ?? "",
            components: [...levels].map(([name, level]) => ({ id: name, name, level })),
        };
    }
    if (!Array.isArray(data?.components)) {
        throw new Error("This address has no status feed that Statusboard can read");
    }
    return {
        level: LEVELS[data.status?.indicator] ?? 0,
        summary: data.incidents?.[0]?.name ?? "",
        components: data.components
            .filter((component) => !component.group)
            .map(({ id, name, status }) => ({ id: String(id), name: String(name), level: LEVELS[status] ?? 0 })),
    };
}

/**
 * @param {string} vendor Key of VENDORS, or "custom"
 * @param {?string} url Address of the status page, for "custom"
 * @returns {Promise<object>} State, see readFeed. Monitors of the same service share one request a minute.
 */
async function loadVendor(vendor, url) {
    const feed = feedOf(vendor, url);
    const known = cache.get(feed);
    if (known && Date.now() - known.at < CACHE_MS) {
        return known.state;
    }
    const state = axios
        .get(feed, { timeout: 20 * 1000, maxContentLength: 5 * 1024 * 1024 })
        .then((response) => readFeed(response.data));
    cache.set(feed, { at: Date.now(), state });
    state.catch(() => cache.delete(feed));
    return state;
}

/**
 * @param {object} state State, see readFeed
 * @param {{components: string[], degraded: boolean}} options Options of the monitor
 * @returns {string} What is wrong, empty when nothing is
 */
function problemOf(state, { components = [], degraded = false }) {
    const limit = degraded ? 1 : 2;
    if (components.length === 0) {
        return state.level >= limit ? state.summary || "The service reports a problem" : "";
    }
    const bad = state.components.filter(({ id, level }) => components.includes(id) && level >= limit);
    return bad.length > 0 ? `${bad.map(({ name }) => name).join(", ")}: ${state.summary || "reports a problem"}` : "";
}

class VendorMonitorType extends MonitorType {
    name = "vendor";

    /**
     * @inheritdoc
     */
    async check(monitor, heartbeat, _server) {
        const options = optionsOf(monitor);
        const problem = problemOf(await loadVendor(options.vendor, monitor.url), options);
        if (problem) {
            throw new Error(problem);
        }
        heartbeat.status = UP;
        heartbeat.msg = "The service reports no problem";
    }
}

module.exports = { VENDORS, VendorMonitorType, loadVendor, problemOf, readFeed };
