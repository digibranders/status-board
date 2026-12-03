import { buildSaveConfig, iconFor, normalizeSlug, selectedIds, selectMonitors, slugFromTitle, validateNewPage, validateUpdate } from "./edit";
import type { PageConfig, PublicGroup } from "./types";

describe("slugFromTitle()", () => {
    it("makes a lower case address with single hyphens", () => {
        expect(slugFromTitle("Payments status")).toBe("payments-status");
        expect(slugFromTitle("  Kestrel & Co.  ")).toBe("kestrel-co");
    });

    it("drops characters that are not ASCII letters or digits", () => {
        expect(slugFromTitle("Über uptime")).toBe("ber-uptime");
    });

    it("is empty for an empty title", () => {
        expect(slugFromTitle("")).toBe("");
    });

    it("cuts to 40 characters without a trailing hyphen", () => {
        const slug = slugFromTitle("Payments platform status for every customer region");
        expect(slug.length).toBeLessThanOrEqual(40);
        expect(slug.endsWith("-")).toBe(false);
        expect(slug).toBe("payments-platform-status-for-every-custo");
        expect(slugFromTitle("a".repeat(39) + " bcd")).toBe("a".repeat(39));
    });
});

describe("normalizeSlug()", () => {
    it("lower-cases and trims", () => {
        expect(normalizeSlug("  Storefront-Status ")).toBe("storefront-status");
    });
});

describe("validateNewPage()", () => {
    it("accepts a title and a good address", () => {
        expect(validateNewPage({ title: "Storefront", slug: "storefront-status" })).toEqual({});
    });

    it("asks for a title and an address", () => {
        expect(validateNewPage({ title: "  ", slug: "" })).toEqual({ title: "Enter a title", slug: "Enter an address" });
    });

    it("rejects a bad address but accepts one that only needs normalizing", () => {
        const message = "Use lowercase letters, numbers and single hyphens";
        expect(validateNewPage({ title: "x", slug: "has space" })).toEqual({ slug: message });
        expect(validateNewPage({ title: "x", slug: "double--hyphen" })).toEqual({ slug: message });
        expect(validateNewPage({ title: "x", slug: "-lead" })).toEqual({ slug: message });
        expect(validateNewPage({ title: "x", slug: " Storefront " })).toEqual({});
    });
});

describe("validateUpdate()", () => {
    it("asks for a title and a message", () => {
        expect(validateUpdate({ title: " ", content: "" })).toEqual({ title: "Enter a title", content: "Enter a message" });
        expect(validateUpdate({ title: "Card payments are slow", content: "  " })).toEqual({ content: "Enter a message" });
    });

    it("accepts both", () => {
        expect(validateUpdate({ title: "Card payments are slow", content: "We are looking into it" })).toEqual({});
    });
});

describe("selectMonitors()", () => {
    const groups = (): PublicGroup[] => [
        {
            id: 4,
            name: "Core",
            weight: 1,
            monitorList: [
                { id: 1, name: "Payments API" },
                { id: 2, name: "Orders API", sendUrl: true, url: "https://api.example.com" },
            ],
        },
        { id: 9, name: "Edge", weight: 2, monitorList: [{ id: 3, name: "Storefront" }] },
    ];

    it("keeps groups, ids and monitor fields when everything stays selected", () => {
        expect(selectMonitors(groups(), [1, 2, 3])).toEqual([
            { id: 4, name: "Core", monitorList: [{ id: 1 }, { id: 2, sendUrl: true, url: "https://api.example.com" }] },
            { id: 9, name: "Edge", monitorList: [{ id: 3 }] },
        ]);
    });

    it("removes unselected monitors and drops a group left empty", () => {
        expect(selectMonitors(groups(), [1])).toEqual([{ id: 4, name: "Core", monitorList: [{ id: 1 }] }]);
    });

    it("adds new monitors to a new Services group after the existing groups", () => {
        const result = selectMonitors(groups(), [1, 2, 3, 8]);
        expect(result).toHaveLength(3);
        expect(result[2]).toEqual({ name: "Services", monitorList: [{ id: 8 }] });
        expect(result[2]).not.toHaveProperty("id");
    });

    it("appends new monitors to an existing Services group", () => {
        const input: PublicGroup[] = [{ id: 2, name: "Services", monitorList: [{ id: 1, name: "Payments API" }] }];
        expect(selectMonitors(input, [1, 8])).toEqual([{ id: 2, name: "Services", monitorList: [{ id: 1 }, { id: 8 }] }]);
    });

    it("refills an existing Services group that would have been left empty", () => {
        const input: PublicGroup[] = [{ id: 2, name: "Services", monitorList: [{ id: 1, name: "Payments API" }] }];
        expect(selectMonitors(input, [8])).toEqual([{ id: 2, name: "Services", monitorList: [{ id: 8 }] }]);
    });

    it("makes one Services group when there are no groups", () => {
        expect(selectMonitors([], [5, 6])).toEqual([{ name: "Services", monitorList: [{ id: 5 }, { id: 6 }] }]);
        expect(selectMonitors([], [])).toEqual([]);
    });

    it("does not mutate the input", () => {
        const input = groups();
        const copy = structuredClone(input);
        selectMonitors(input, [1, 8]);
        expect(input).toEqual(copy);
    });
});

describe("selectedIds()", () => {
    it("lists every monitor in the groups", () => {
        expect(selectedIds([{ name: "Core", monitorList: [{ id: 1, name: "a" }, { id: 2, name: "b" }] }, { name: "Edge", monitorList: [{ id: 3, name: "c" }] }])).toEqual([1, 2, 3]);
        expect(selectedIds([])).toEqual([]);
    });
});

describe("buildSaveConfig()", () => {
    const config = (): PageConfig => ({ slug: "storefront-status", title: "Storefront", theme: "auto", icon: "/icon.svg", footerText: "Run by Kestrel", analyticsType: undefined });

    it("applies the trimmed title and the theme and keeps unknown keys", () => {
        const result = buildSaveConfig(config(), { title: "  Storefront uptime ", theme: "dark" });
        expect(result).toMatchObject({ title: "Storefront uptime", theme: "dark", footerText: "Run by Kestrel", icon: "/icon.svg" });
    });

    it("keeps the title and theme when no change is given", () => {
        expect(buildSaveConfig(config(), {})).toMatchObject({ title: "Storefront", theme: "auto" });
    });

    it("fixes the two fields the server cannot take as undefined", () => {
        const result = buildSaveConfig(config(), {});
        expect(result.analyticsType).toBeNull();
        expect(result.domainNameList).toEqual([]);
        expect(buildSaveConfig({ ...config(), analyticsType: "umami", domainNameList: ["status.example.com"] }, {})).toMatchObject({
            analyticsType: "umami",
            domainNameList: ["status.example.com"],
        });
    });

    it("does not mutate the original", () => {
        const original = config();
        buildSaveConfig(original, { title: "Other", theme: "light" });
        expect(original).toEqual(config());
    });
});

describe("iconFor()", () => {
    it("is always a string", () => {
        expect(iconFor({ slug: "a", title: "A", theme: "auto", icon: "/icon.svg" })).toBe("/icon.svg");
        expect(iconFor({ slug: "a", title: "A", theme: "auto", icon: null })).toBe("");
        expect(iconFor({ slug: "a", title: "A", theme: "auto" })).toBe("");
    });
});
