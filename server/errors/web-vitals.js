const { R } = require("redbean-node");
const { requireProject } = require("./projects");

const HOUR = 3600;
const DAY = 24 * HOUR;
const KEEP_DAYS = 90;
const RANGES = [1, 7, 30, 90];
const MAX_PATHS = 200;
const OTHER = "(other)";
/**
 * Lower edges of the buckets. The limits Google uses for good and poor are edges too, so ratings are exact.
 * Milliseconds for LCP and INP, a score for CLS.
 */
const METRICS = {
    lcp: { good: 2500, poor: 4000, max: 120000, edges: [0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 6000, 10000] },
    inp: { good: 200, poor: 500, max: 60000, edges: [0, 50, 100, 150, 200, 300, 400, 500, 750, 1000, 2000] },
    cls: { good: 0.1, poor: 0.25, max: 100, edges: [0, 0.01, 0.025, 0.05, 0.1, 0.15, 0.2, 0.25, 0.5, 1] },
};

/** @type {Map<number, {day: number, paths: Set<string>}>} */
const knownPaths = new Map();

/**
 * Make one name for pages that differ only by an id, and drop everything a visitor could be recognised by.
 * @param {unknown} raw Path from the browser
 * @returns {string} Path to store
 */
function normalizePath(raw) {
    const path = String(raw ?? "").split(/[?#]/)[0];
    const parts = path
        .split("/")
        .filter(Boolean)
        .map((part) => (/^\d+$|^[0-9a-f-]{16,}$|@|%40|^(?=.*\d)[\w-]{20,}$/i.test(part) ? ":id" : part));
    return `/${parts.join("/")}`.slice(0, 200);
}

/**
 * @param {number} projectId Project
 * @param {string} path Clean path
 * @param {number} day Day number
 * @returns {string} The path, or one shared name once a project has too many
 */
function limitPath(projectId, path, day) {
    let known = knownPaths.get(projectId);
    if (known?.day !== day) {
        // shortcut: counted in memory, so a restart allows another 200 that day; count rows if tables grow too large
        known = { day, paths: new Set() };
        knownPaths.set(projectId, known);
    }
    if (!known.paths.has(path) && known.paths.size >= MAX_PATHS) {
        return OTHER;
    }
    known.paths.add(path);
    return path;
}

/**
 * Count one page visit.
 * @param {{id: number}} project Project
 * @param {{path: string, lcp: ?number, inp: ?number, cls: ?number}} visit What the script measured
 * @param {number} now Current time, milliseconds
 * @returns {Promise<void>}
 */
async function recordVisit(project, visit, now = Date.now()) {
    const seconds = Math.floor(now / 1000);
    const rows = [];
    for (const [metric, { edges, max }] of Object.entries(METRICS)) {
        const value = visit?.[metric];
        if (typeof value === "number" && value >= 0 && value <= max) {
            rows.push({ metric, bucket: edges.findLastIndex((edge) => value >= edge) });
        }
    }
    if (rows.length === 0) {
        return;
    }
    const path = limitPath(project.id, normalizePath(visit.path), Math.floor(seconds / DAY));
    const base = { project_id: project.id, hour: seconds - (seconds % HOUR), path, samples: 1 };
    await R.knex("web_vital")
        .insert(rows.map((row) => ({ ...base, ...row })))
        .onConflict(["project_id", "hour", "path", "metric", "bucket"])
        .merge({ samples: R.knex.raw("web_vital.samples + 1") });
}

/**
 * Work out the value three in four visits stay under.
 * @param {string} metric lcp, inp or cls
 * @param {Map<number, number>} buckets Visits per bucket
 * @returns {{samples: number, p75: number, rating: "good"|"fair"|"poor"}} Summary
 */
function summarize(metric, buckets) {
    const { edges, good, poor } = METRICS[metric];
    const samples = [...buckets.values()].reduce((sum, count) => sum + count, 0);
    let left = samples * 0.75;
    let bucket = 0;
    while (left > (buckets.get(bucket) ?? 0)) {
        left -= buckets.get(bucket) ?? 0;
        bucket++;
    }
    const from = edges[bucket];
    // Nothing is known about the size of values in the last bucket, so it answers with its lower edge
    const p75 = from + ((edges[bucket + 1] ?? from) - from) * (left / buckets.get(bucket));
    // The bucket decides, as a value on its upper edge would already count as the next rating
    const rating = from >= poor ? "poor" : from >= good ? "fair" : "good";
    return { samples, p75: Number(p75.toFixed(3)), rating };
}

/**
 * @param {object[]} rows Rows with metric, bucket and samples
 * @returns {Record<string, object>} Summary per metric that has visits
 */
function summarizeAll(rows) {
    const metrics = {};
    for (const { metric, bucket, samples } of rows) {
        const buckets = (metrics[metric] ??= new Map());
        buckets.set(bucket, (buckets.get(bucket) ?? 0) + Number(samples));
    }
    return Object.fromEntries(Object.entries(metrics).map(([metric, buckets]) => [metric, summarize(metric, buckets)]));
}

/**
 * @param {string} userId Owner
 * @param {number} projectId Project
 * @param {number} days How far back
 * @param {number} now Current time, milliseconds
 * @returns {Promise<{total: object, daily: object[], pages: object[]}>} Totals, one entry per day, and pages by visits
 */
async function getWebVitals(userId, projectId, days, now = Date.now()) {
    const project = await requireProject(userId, projectId);
    if (!RANGES.includes(days)) {
        throw new Error(`Invalid range, expected one of ${RANGES.join(", ")}`);
    }
    const rows = await R.knex("web_vital")
        .where({ project_id: project.id })
        .andWhere("hour", ">", Math.floor(now / 1000) - days * DAY)
        .select("hour", "path", "metric", "bucket", "samples");
    const byDay = Object.groupBy(rows, ({ hour }) => hour - (hour % DAY));
    const byPath = Object.groupBy(rows, ({ path }) => path);
    const visits = (page) => Math.max(...["lcp", "inp", "cls"].map((metric) => page[metric]?.samples ?? 0));
    return {
        total: summarizeAll(rows),
        daily: Object.entries(byDay)
            .map(([ts, own]) => ({ ts: Number(ts), ...summarizeAll(own) }))
            .sort((a, b) => a.ts - b.ts),
        pages: Object.entries(byPath)
            .map(([path, own]) => ({ path, ...summarizeAll(own) }))
            .map((page) => ({ ...page, visits: visits(page) }))
            .sort((a, b) => b.visits - a.visits),
    };
}

/**
 * @param {number} now Current time, milliseconds
 * @returns {Promise<void>}
 */
async function clearOldVitals(now = Date.now()) {
    await R.knex("web_vital").where("hour", "<", Math.floor(now / 1000) - KEEP_DAYS * DAY).delete();
}

module.exports = { clearOldVitals, getWebVitals, normalizePath, recordVisit };
