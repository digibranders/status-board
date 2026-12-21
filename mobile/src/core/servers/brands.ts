import { PROJECT_STATUS_RANK, type UnifiedProject, type UnifiedProjectStatus } from "./projects";

export const UNGROUPED_ID = "ungrouped";

const STOP_WORDS = new Set(["the", "a", "an", "my", "our"]);
const SECOND_LEVEL_LABELS = new Set(["co", "com", "org", "net", "gov", "ac", "edu"]);
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

export interface BrandConfig {
    assignments: Record<string, string>;
    aliases: Record<string, string>;
}

export interface BrandCounts {
    server: number;
    errors: number;
    uptime: number;
    statusPage: number;
}

export interface BrandGroup {
    id: string;
    name: string;
    tokens: string[];
    items: UnifiedProject[];
    status: UnifiedProjectStatus;
    counts: BrandCounts;
    downCount: number;
    attentionCount: number;
    unresolved: number;
    serverNames: string[];
    iconUrl: string | null;
}

export interface BrandServiceRow {
    key: string;
    name: string;
    items: UnifiedProject[];
    status: UnifiedProjectStatus;
    server: UnifiedProject | null;
    errors: UnifiedProject | null;
    uptime: UnifiedProject | null;
    statusPage: UnifiedProject | null;
}

function tokenOf(text: unknown): string {
    return String(text ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "");
}

export function brandSlug(name: string): string {
    return String(name ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

export function emptyBrandConfig(): BrandConfig {
    return { assignments: {}, aliases: {} };
}

export function normalizeBrandConfig(raw: unknown): BrandConfig {
    const out = emptyBrandConfig();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return out;
    }
    const obj = raw as { assignments?: unknown; aliases?: unknown };
    if (obj.assignments && typeof obj.assignments === "object" && !Array.isArray(obj.assignments)) {
        for (const [key, value] of Object.entries(obj.assignments)) {
            if (typeof value === "string") {
                out.assignments[key] = value.trim();
            }
        }
    }
    if (obj.aliases && typeof obj.aliases === "object" && !Array.isArray(obj.aliases)) {
        for (const [key, value] of Object.entries(obj.aliases)) {
            const alias = tokenOf(key);
            if (alias && typeof value === "string" && value.trim()) {
                out.aliases[alias] = value.trim();
            }
        }
    }
    return out;
}

function domainLabel(url?: string): string {
    if (!url) {
        return "";
    }
    let host: string;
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
    const last = labels[labels.length - 1] ?? "";
    const secondLast = labels[labels.length - 2] ?? "";
    const useThird = labels.length >= 3 && last.length === 2 && SECOND_LEVEL_LABELS.has(secondLast);
    return tokenOf(labels[useThird ? labels.length - 3 : labels.length - 2]);
}

function wordsOf(name: string): string[] {
    return String(name ?? "")
        .split(/[^A-Za-z0-9]+/)
        .filter(Boolean);
}

function candidatesOf(item: UnifiedProject): string[] {
    const out: string[] = [];
    const first = wordsOf(item.name).find((w) => !STOP_WORDS.has(w.toLowerCase()));
    if (first) {
        const tok = tokenOf(first);
        if (tok) {
            out.push(tok);
        }
    }
    const domain = domainLabel(item.url);
    if (domain && !out.includes(domain)) {
        out.push(domain);
    }
    return out;
}

function bySeverity<T extends { status: UnifiedProjectStatus; name: string }>(a: T, b: T): number {
    const rankA = PROJECT_STATUS_RANK[a.status] ?? 99;
    const rankB = PROJECT_STATUS_RANK[b.status] ?? 99;
    return rankA - rankB || a.name.localeCompare(b.name);
}

function worstStatus(items: { status: UnifiedProjectStatus }[]): UnifiedProjectStatus {
    let worst: UnifiedProjectStatus = "unknown";
    let worstRank = Infinity;
    for (const it of items) {
        const rank = PROJECT_STATUS_RANK[it.status] ?? 99;
        if (rank < worstRank) {
            worst = it.status;
            worstRank = rank;
        }
    }
    return worst;
}

function makeBrand(id: string, name: string, tokens: string[], items: UnifiedProject[]): BrandGroup {
    const sorted = items.slice().sort(bySeverity);
    const counts: BrandCounts = { server: 0, errors: 0, uptime: 0, statusPage: 0 };
    let unresolved = 0;
    const serverNames = new Set<string>();

    for (const it of sorted) {
        if (it.kind === "server") {
            counts.server += 1;
        } else if (it.kind === "errors") {
            counts.errors += 1;
            unresolved += Number(it.unresolved ?? 0);
        } else if (it.kind === "uptime") {
            counts.uptime += 1;
        } else if (it.kind === "status-page") {
            counts.statusPage += 1;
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
        serverNames: [...serverNames].sort(),
        iconUrl: sorted.find((i) => i.iconUrl)?.iconUrl ?? null,
    };
}

function derivedName(token: string, members: UnifiedProject[]): string {
    const seen = new Map<string, number>();
    for (const it of members) {
        const word = wordsOf(it.name).find((w) => tokenOf(w) === token);
        if (word) {
            seen.set(word, (seen.get(word) ?? 0) + 1);
        }
    }
    const best = [...seen.entries()].sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : token.charAt(0).toUpperCase() + token.slice(1);
}

/** Group unified items into brands + ungrouped bucket, matching `src/util-brands.js`. */
export function buildBrands(
    items: UnifiedProject[],
    config?: BrandConfig | null
): { brands: BrandGroup[]; ungrouped: BrandGroup | null } {
    const list = Array.isArray(items) ? items : [];
    const { assignments, aliases } = normalizeBrandConfig(config);

    const aliasName = new Map<string, string>();
    for (const name of Object.values(aliases)) {
        aliasName.set(tokenOf(name), name);
    }
    const canonical = (token: string) => (aliases[token] ? tokenOf(aliases[token]) : token);

    const explicit = new Map<string, string>();
    const assignedName = new Map<string, string>();
    for (const it of list) {
        if (Object.prototype.hasOwnProperty.call(assignments, it.key)) {
            const name = assignments[it.key] ?? "";
            const canon = tokenOf(name);
            explicit.set(it.key, canon);
            if (canon && !assignedName.has(canon)) {
                assignedName.set(canon, name);
            }
        }
    }

    const candidates = new Map<string, string[]>();
    const counts = new Map<string, number>();
    const bump = (canon: string) => counts.set(canon, (counts.get(canon) ?? 0) + 1);
    for (const it of list) {
        if (explicit.has(it.key)) {
            const exp = explicit.get(it.key);
            if (exp) {
                bump(exp);
            }
            continue;
        }
        const cands = [...new Set(candidatesOf(it).map(canonical))];
        candidates.set(it.key, cands);
        cands.forEach(bump);
    }

    const groups = new Map<string, UnifiedProject[]>();
    const loose: UnifiedProject[] = [];
    for (const it of list) {
        let canon = "";
        if (explicit.has(it.key)) {
            canon = explicit.get(it.key) ?? "";
        } else {
            canon = (candidates.get(it.key) ?? []).find((c) => (counts.get(c) ?? 0) >= 2) ?? "";
        }
        if (!canon) {
            loose.push(it);
        } else {
            const arr = groups.get(canon) ?? [];
            arr.push(it);
            groups.set(canon, arr);
        }
    }

    const taken = new Set<string>([UNGROUPED_ID]);
    const brands = [...groups.entries()].map(([canon, members]) => {
        const name = assignedName.get(canon) ?? aliasName.get(canon) ?? derivedName(canon, members);
        let id = brandSlug(name) || canon;
        if (taken.has(id)) {
            id = `${id}-brand`;
        }
        taken.add(id);
        return makeBrand(id, name, [canon], members);
    });
    brands.sort((a, b) => bySeverity(a, b) || b.attentionCount - a.attentionCount);

    return {
        brands,
        ungrouped: loose.length > 0 ? makeBrand(UNGROUPED_ID, "Ungrouped", [], loose) : null,
    };
}

/** Merge a brand's items into one row per service sharing the same sub-name. */
export function buildServices(brand: BrandGroup | null | undefined): BrandServiceRow[] {
    if (!brand) {
        return [];
    }
    const rows = new Map<string, { key: string; name: string; items: UnifiedProject[] }>();
    for (const it of brand.items) {
        const rest = wordsOf(it.name).filter((w) => !brand.tokens.includes(tokenOf(w)));
        const key = rest.map(tokenOf).join(" ");
        const rowKey = key || "main";
        const existing = rows.get(rowKey);
        if (existing) {
            existing.items.push(it);
        } else {
            rows.set(rowKey, {
                key: rowKey,
                name: rest.join(" ") || brand.name,
                items: [it],
            });
        }
    }
    return [...rows.values()]
        .map((row) => ({
            ...row,
            status: worstStatus(row.items),
            server: row.items.find((i) => i.kind === "server") ?? null,
            errors: row.items.find((i) => i.kind === "errors") ?? null,
            uptime: row.items.find((i) => i.kind === "uptime") ?? null,
            statusPage: row.items.find((i) => i.kind === "status-page") ?? null,
        }))
        .sort(bySeverity);
}
