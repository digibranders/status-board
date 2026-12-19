/*
 * Pure brand grouping for the Projects screens.
 *
 * Takes the unified items from buildAllProjects (server projects, error
 * projects, monitors, status pages) and groups them by brand. A brand comes
 * from, in order: an explicit assignment, an alias, or a word that two or more
 * items share (the first word of the name, or the domain label of a monitor URL).
 */

import { STATUS_RANK } from "./util-projects.js";

export const UNGROUPED_ID = "ungrouped";

const STOP_WORDS = new Set([ "the", "a", "an", "my", "our" ]);
const SECOND_LEVEL_LABELS = new Set([ "co", "com", "org", "net", "gov", "ac", "edu" ]);
const KIND_COUNT_KEYS = { "server": "server", "errors": "errors", "uptime": "uptime", "status-page": "statusPage" };
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Lowercase alphanumeric form of a name, used to compare brand names.
 * @param {string} text Any name
 * @returns {string} Letters and digits only, lowercase
 */
function tokenOf(text) {
    return String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/**
 * URL-safe id for a brand name.
 * @param {string} name Brand name
 * @returns {string} Lowercase words joined with dashes
 */
export function brandSlug(name) {
    return String(name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/**
 * A config with no assignments and no aliases.
 * @returns {{assignments: Record<string, string>, aliases: Record<string, string>}} Empty config
 */
export function emptyBrandConfig() {
    return { assignments: {}, aliases: {} };
}

/**
 * Accept anything read from storage or a socket and return a safe config.
 * Assignment keys are item keys and values are brand names ("" keeps the item
 * out of every brand). Alias keys are lowercase words and values are brand names.
 * @param {unknown} raw Stored value
 * @returns {{assignments: Record<string, string>, aliases: Record<string, string>}} Clean config
 */
export function normalizeBrandConfig(raw) {
    const out = emptyBrandConfig();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return out;
    }
    if (raw.assignments && typeof raw.assignments === "object" && !Array.isArray(raw.assignments)) {
        for (const [ key, value ] of Object.entries(raw.assignments)) {
            if (typeof value === "string") {
                out.assignments[key] = value.trim();
            }
        }
    }
    if (raw.aliases && typeof raw.aliases === "object" && !Array.isArray(raw.aliases)) {
        for (const [ key, value ] of Object.entries(raw.aliases)) {
            const alias = tokenOf(key);
            if (alias && typeof value === "string" && value.trim()) {
                out.aliases[alias] = value.trim();
            }
        }
    }
    return out;
}

/**
 * Registrable domain label of a monitor URL ("api.oyechats.com" gives "oyechats").
 * @param {string} url Monitor URL
 * @returns {string} Label, or "" for IPs, single-label hosts and bad URLs
 */
function domainLabel(url) {
    if (!url) {
        return "";
    }
    let host;
    try {
        host = new URL(url).hostname.toLowerCase();
    } catch {
        return "";
    }
    if (!host || host.includes(":") || IPV4.test(host)) {
        return "";
    }
    const labels = host.split(".").filter((l) => l && l !== "www");
    if (labels.length < 2) {
        return "";
    }
    const last = labels[labels.length - 1];
    const useThird = labels.length >= 3 && last.length === 2 && SECOND_LEVEL_LABELS.has(labels[labels.length - 2]);
    return tokenOf(labels[useThird ? labels.length - 3 : labels.length - 2]);
}

/**
 * Words of an item name, original casing, without empty pieces.
 * @param {string} name Item name
 * @returns {string[]} Words
 */
function wordsOf(name) {
    return String(name ?? "").split(/[^A-Za-z0-9]+/).filter(Boolean);
}

/**
 * Brand candidates for an item, most likely first.
 * @param {object} item Unified item
 * @returns {string[]} Lowercase tokens
 */
function candidatesOf(item) {
    const out = [];
    const first = wordsOf(item.name).find((w) => !STOP_WORDS.has(w.toLowerCase()));
    if (first) {
        out.push(tokenOf(first));
    }
    const domain = domainLabel(item.url);
    if (domain && !out.includes(domain)) {
        out.push(domain);
    }
    return out;
}

/**
 * Worst status first.
 * @param {object} a Item or brand with a status
 * @param {object} b Item or brand with a status
 * @returns {number} Sort order
 */
function bySeverity(a, b) {
    const rankA = STATUS_RANK[a.status] ?? 99;
    const rankB = STATUS_RANK[b.status] ?? 99;
    return rankA - rankB || String(a.name).localeCompare(String(b.name));
}

/**
 * Worst status of a list of items.
 * @param {Array<object>} items Items with a status
 * @returns {string} Status, "unknown" for an empty list
 */
function worstStatus(items) {
    let worst = "unknown";
    let worstRank = Infinity;
    for (const it of items) {
        const rank = STATUS_RANK[it.status] ?? 99;
        if (rank < worstRank) {
            worst = it.status;
            worstRank = rank;
        }
    }
    return worst;
}

/**
 * Build a brand record from its items.
 * @param {string} id Brand id
 * @param {string} name Display name
 * @param {string[]} tokens Tokens that put items in this brand
 * @param {Array<object>} items Member items
 * @returns {object} Brand
 */
function makeBrand(id, name, tokens, items) {
    const sorted = items.slice().sort(bySeverity);
    const counts = { server: 0, errors: 0, uptime: 0, statusPage: 0 };
    let unresolved = 0;
    const serverNames = new Set();
    for (const it of sorted) {
        const countKey = KIND_COUNT_KEYS[it.kind];
        if (countKey) {
            counts[countKey] += 1;
        }
        if (it.kind === "errors") {
            unresolved += Number(it.unresolved ?? 0);
        }
        if (it.kind === "server" && it.serverName) {
            serverNames.add(it.serverName);
        }
    }
    return {
        id,
        name,
        tokens,
        items: sorted,
        status: worstStatus(sorted),
        counts,
        downCount: sorted.filter((i) => i.status === "down").length,
        attentionCount: sorted.filter((i) => i.status === "down" || i.status === "degraded").length,
        unresolved,
        serverNames: [ ...serverNames ].sort(),
        iconUrl: sorted.find((i) => i.iconUrl)?.iconUrl || null,
    };
}

/**
 * Display name for a derived brand: the casing most items use for the word.
 * @param {string} token Brand token
 * @param {Array<object>} members Items in the brand
 * @returns {string} Name
 */
function derivedName(token, members) {
    const seen = new Map();
    for (const it of members) {
        const word = wordsOf(it.name).find((w) => tokenOf(w) === token);
        if (word) {
            seen.set(word, (seen.get(word) || 0) + 1);
        }
    }
    const best = [ ...seen.entries() ].sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : token.charAt(0).toUpperCase() + token.slice(1);
}

/**
 * Group unified items into brands. Brands list worst first; items that belong
 * to no brand go to the ungrouped bucket (or null when there are none).
 * @param {Array<object>} items Unified items from buildAllProjects
 * @param {object} config Brand config from normalizeBrandConfig
 * @returns {{brands: Array<object>, ungrouped: object|null}} Grouping result
 */
export function buildBrands(items, config) {
    const list = Array.isArray(items) ? items : [];
    const { assignments, aliases } = normalizeBrandConfig(config);

    const aliasName = new Map();
    for (const name of Object.values(aliases)) {
        aliasName.set(tokenOf(name), name);
    }
    const canonical = (token) => (aliases[token] ? tokenOf(aliases[token]) : token);

    // explicit: item key -> canon token ("" means keep ungrouped)
    const explicit = new Map();
    const assignedName = new Map();
    for (const it of list) {
        if (Object.prototype.hasOwnProperty.call(assignments, it.key)) {
            const name = assignments[it.key];
            const canon = tokenOf(name);
            explicit.set(it.key, canon);
            if (canon && !assignedName.has(canon)) {
                assignedName.set(canon, name);
            }
        }
    }

    const candidates = new Map();
    const counts = new Map();
    const bump = (canon) => counts.set(canon, (counts.get(canon) || 0) + 1);
    for (const it of list) {
        if (explicit.has(it.key)) {
            if (explicit.get(it.key)) {
                bump(explicit.get(it.key));
            }
            continue;
        }
        const cands = [ ...new Set(candidatesOf(it).map(canonical)) ];
        candidates.set(it.key, cands);
        cands.forEach(bump);
    }

    const groups = new Map();
    const loose = [];
    for (const it of list) {
        let canon = "";
        if (explicit.has(it.key)) {
            canon = explicit.get(it.key);
        } else {
            canon = (candidates.get(it.key) || []).find((c) => (counts.get(c) || 0) >= 2) || "";
        }
        if (!canon) {
            loose.push(it);
        } else {
            if (!groups.has(canon)) {
                groups.set(canon, []);
            }
            groups.get(canon).push(it);
        }
    }

    const taken = new Set([ UNGROUPED_ID ]);
    const brands = [ ...groups.entries() ].map(([ canon, members ]) => {
        const name = assignedName.get(canon) || aliasName.get(canon) || derivedName(canon, members);
        let id = brandSlug(name) || canon;
        if (taken.has(id)) {
            id = `${id}-brand`;
        }
        taken.add(id);
        return makeBrand(id, name, [ canon ], members);
    });
    brands.sort((a, b) => bySeverity(a, b) || b.attentionCount - a.attentionCount);

    return {
        brands,
        ungrouped: loose.length > 0 ? makeBrand(UNGROUPED_ID, "Ungrouped", [], loose) : null,
    };
}

/**
 * Merge a brand's items into one row per service: a monitor, its error
 * project and its server project that share a name are one row.
 * @param {object} brand Brand from buildBrands
 * @returns {Array<object>} Rows, worst first
 */
export function buildServices(brand) {
    const rows = new Map();
    for (const it of brand?.items || []) {
        const rest = wordsOf(it.name).filter((w) => !brand.tokens.includes(tokenOf(w)));
        const key = rest.map(tokenOf).join(" ");
        if (!rows.has(key)) {
            rows.set(key, { key: key || "main", name: rest.join(" ") || brand.name, items: [] });
        }
        rows.get(key).items.push(it);
    }
    return [ ...rows.values() ].map((row) => ({
        ...row,
        status: worstStatus(row.items),
        server: row.items.find((i) => i.kind === "server") || null,
        errors: row.items.find((i) => i.kind === "errors") || null,
        uptime: row.items.find((i) => i.kind === "uptime") || null,
        statusPage: row.items.find((i) => i.kind === "status-page") || null,
    })).sort(bySeverity);
}
