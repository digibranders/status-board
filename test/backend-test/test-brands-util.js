const { describe, test } = require("node:test");
const assert = require("node:assert");

const {
    buildBrands,
    buildServices,
    emptyBrandConfig,
    normalizeBrandConfig,
    brandSlug,
    UNGROUPED_ID,
} = require("../../src/util-brands");

/**
 * Minimal unified item as produced by buildAllProjects.
 * @param {object} over Fields to override
 * @returns {object} Item
 */
function item(over) {
    return {
        key: `${over.kind}:${over.id}`,
        status: "up",
        ...over,
    };
}

const SAMPLE = [
    item({ kind: "server", id: 1, name: "Brandbasket", serverName: "firstfold-vps", cpu: 120 }),
    item({ kind: "errors", id: 5, name: "Brandbasket Platform", unresolved: 3 }),
    item({ kind: "errors", id: 6, name: "Brandbasket Console", unresolved: 1, status: "degraded" }),
    item({ kind: "uptime", id: 9, name: "Brandbasket Platform", url: "https://platform.brandbasket.in" }),
    item({ kind: "status-page", id: 2, name: "Brandbasket Status", slug: "brandbasket" }),
    item({ kind: "server", id: 2, name: "System", serverName: "oyechats-vps" }),
    item({ kind: "uptime", id: 11, name: "Fynix Website", status: "down" }),
    item({ kind: "errors", id: 9, name: "Fynix Website" }),
];

describe("brandSlug", () => {
    test("lowercases and joins words with dashes", () => {
        assert.strictEqual(brandSlug("Brand Basket"), "brand-basket");
        assert.strictEqual(brandSlug("  OyeChats! "), "oyechats");
    });
});

describe("normalizeBrandConfig", () => {
    test("returns an empty config for anything malformed", () => {
        for (const raw of [null, undefined, 5, "x", [], { assignments: 3, aliases: "no" }]) {
            assert.deepStrictEqual(normalizeBrandConfig(raw), emptyBrandConfig());
        }
    });

    test("keeps only string values and trims names", () => {
        const out = normalizeBrandConfig({
            assignments: { "errors:1": " Acme ", "errors:2": 7, "errors:3": "" },
            aliases: { Oyechat: " OyeChats ", bad: null },
        });
        assert.deepStrictEqual(out.assignments, { "errors:1": "Acme", "errors:3": "" });
        assert.deepStrictEqual(out.aliases, { oyechat: "OyeChats" });
    });
});

describe("buildBrands", () => {
    test("groups every kind that shares a first word into one brand", () => {
        const { brands } = buildBrands(SAMPLE, emptyBrandConfig());
        const bb = brands.find((b) => b.name === "Brandbasket");
        assert.ok(bb);
        assert.strictEqual(bb.items.length, 5);
        assert.deepStrictEqual(bb.counts, { server: 1, errors: 2, uptime: 1, statusPage: 1 });
        assert.strictEqual(bb.unresolved, 4);
        assert.deepStrictEqual(bb.serverNames, ["firstfold-vps"]);
    });

    test("a first word shared by only one item does not make a brand", () => {
        const { brands, ungrouped } = buildBrands(SAMPLE, emptyBrandConfig());
        assert.ok(!brands.some((b) => b.name === "System"));
        assert.ok(ungrouped.items.some((i) => i.name === "System"));
        assert.strictEqual(ungrouped.id, UNGROUPED_ID);
    });

    test("rolls up the worst status and lists brands worst first", () => {
        const { brands } = buildBrands(SAMPLE, emptyBrandConfig());
        assert.deepStrictEqual(brands.map((b) => [b.name, b.status]), [
            ["Fynix", "down"],
            ["Brandbasket", "degraded"],
        ]);
        assert.strictEqual(brands[0].downCount, 1);
        assert.strictEqual(brands[1].attentionCount, 1);
    });

    test("a brand whose items are all unknown or paused is not shown as up", () => {
        const items = [
            item({ kind: "uptime", id: 1, name: "Acme API", status: "paused" }),
            item({ kind: "uptime", id: 2, name: "Acme Web", status: "unknown" }),
        ];
        const { brands } = buildBrands(items, emptyBrandConfig());
        assert.strictEqual(brands[0].status, "unknown");
    });

    test("uses the monitor domain label as a candidate", () => {
        const items = [
            item({ kind: "uptime", id: 1, name: "API", url: "https://api.oyechats.com/health" }),
            item({ kind: "errors", id: 2, name: "OyeChats Backend" }),
        ];
        const { brands } = buildBrands(items, emptyBrandConfig());
        assert.strictEqual(brands.length, 1);
        assert.strictEqual(brands[0].name, "OyeChats");
        assert.strictEqual(brands[0].items.length, 2);
    });

    test("ignores ip addresses and hosts without a dot as domain labels", () => {
        const items = [
            item({ kind: "uptime", id: 1, name: "Cache", url: "http://10.0.0.5:6379" }),
            item({ kind: "uptime", id: 2, name: "Queue", url: "http://localhost:3000" }),
            item({ kind: "uptime", id: 3, name: "Box", url: "http://10.0.0.5/x" }),
        ];
        const { brands, ungrouped } = buildBrands(items, emptyBrandConfig());
        assert.strictEqual(brands.length, 0);
        assert.strictEqual(ungrouped.items.length, 3);
    });

    test("an explicit assignment wins and can create a brand of one", () => {
        const config = { assignments: { "server:2": "Internal" }, aliases: {} };
        const { brands } = buildBrands(SAMPLE, config);
        const internal = brands.find((b) => b.name === "Internal");
        assert.ok(internal);
        assert.strictEqual(internal.items[0].name, "System");
    });

    test("an empty assignment forces an item out of its derived brand", () => {
        const config = { assignments: { "uptime:9": "" }, aliases: {} };
        const { brands, ungrouped } = buildBrands(SAMPLE, config);
        const bb = brands.find((b) => b.name === "Brandbasket");
        assert.strictEqual(bb.items.length, 4);
        assert.ok(ungrouped.items.some((i) => i.key === "uptime:9"));
    });

    test("an alias merges spellings into one brand with the alias name", () => {
        const items = [
            item({ kind: "errors", id: 1, name: "Oyechat Dashboard" }),
            item({ kind: "errors", id: 2, name: "OyeChats Backend" }),
        ];
        const config = { assignments: {}, aliases: { oyechat: "OyeChats" } };
        const { brands } = buildBrands(items, config);
        assert.strictEqual(brands.length, 1);
        assert.strictEqual(brands[0].name, "OyeChats");
    });

    test("assignments for items that no longer exist are ignored", () => {
        const config = { assignments: { "errors:999": "Ghost" }, aliases: {} };
        const { brands } = buildBrands(SAMPLE, config);
        assert.ok(!brands.some((b) => b.name === "Ghost"));
    });

    test("returns no ungrouped bucket when every item has a brand", () => {
        const items = [
            item({ kind: "errors", id: 1, name: "Acme A" }),
            item({ kind: "errors", id: 2, name: "Acme B" }),
        ];
        assert.strictEqual(buildBrands(items, emptyBrandConfig()).ungrouped, null);
    });

    test("tolerates missing input", () => {
        assert.deepStrictEqual(buildBrands(undefined, undefined), { brands: [], ungrouped: null });
    });
});

describe("buildServices", () => {
    test("merges items of different kinds that describe the same service", () => {
        const { brands } = buildBrands(SAMPLE, emptyBrandConfig());
        const bb = brands.find((b) => b.name === "Brandbasket");
        const rows = buildServices(bb);
        const platform = rows.find((r) => r.name === "Platform");
        assert.ok(platform);
        assert.ok(platform.errors);
        assert.ok(platform.uptime);
        assert.strictEqual(platform.errors.unresolved, 3);
        assert.ok(rows.some((r) => r.name === "Console"));
        assert.ok(rows.some((r) => r.name === "Status"));
    });

    test("names the unnamed remainder after the brand and sorts worst first", () => {
        const { brands } = buildBrands(SAMPLE, emptyBrandConfig());
        const rows = buildServices(brands.find((b) => b.name === "Brandbasket"));
        assert.strictEqual(rows[0].name, "Console");
        assert.ok(rows.some((r) => r.name === "Brandbasket" && r.server));
    });
});
