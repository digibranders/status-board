import { healthOf, monitorCount, overallBanner, pinnedUpdate, themeLabel, uptime24, updateStateLabel, updateStyleLabel } from "./overview";
import type { PageUpdate, PublicBeat, PublicGroup } from "./types";

const beat = (status: number): PublicBeat => ({ status, time: `2026-12-03 09:0${status}:00` });
const group = (ids: number[], name = "Services"): PublicGroup => ({ name, monitorList: ids.map((id) => ({ id, name: `Monitor ${id}` })) });
const update = (extra: Partial<PageUpdate>): PageUpdate => ({
    id: 1,
    style: "warning",
    title: "Card payments are slow",
    content: "We are looking into it",
    pin: true,
    active: true,
    createdDate: "2026-12-03 08:00:00",
    lastUpdatedDate: null,
    ...extra,
});

describe("healthOf()", () => {
    it("maps the last status", () => {
        expect(healthOf([beat(1), beat(0)])).toBe("down");
        expect(healthOf([beat(0), beat(1)])).toBe("up");
        expect(healthOf([beat(2)])).toBe("pending");
        expect(healthOf([beat(3)])).toBe("maintenance");
        expect(healthOf([beat(9)])).toBe("unknown");
    });

    it("is unknown without checks", () => {
        expect(healthOf(undefined)).toBe("unknown");
        expect(healthOf([])).toBe("unknown");
    });
});

describe("overallBanner()", () => {
    const groups = [group([1, 2, 3])];

    it("says all systems operational when every monitor is up", () => {
        expect(overallBanner(groups, { "1": [beat(1)], "2": [beat(1)], "3": [beat(1)] })).toEqual({ kind: "operational", label: "All systems operational" });
    });

    it("says partial outage when some are down", () => {
        expect(overallBanner(groups, { "1": [beat(1)], "2": [beat(0)], "3": [beat(1)] })).toEqual({ kind: "partial", label: "Partial outage" });
    });

    it("says major outage when none is up", () => {
        expect(overallBanner(groups, { "1": [beat(0)], "2": [beat(0)], "3": [beat(0)] })).toEqual({ kind: "major", label: "Major outage" });
    });

    it("says under maintenance when any monitor is in maintenance", () => {
        expect(overallBanner(groups, { "1": [beat(1)], "2": [beat(3)], "3": [beat(1)] })).toEqual({ kind: "maintenance", label: "Under maintenance" });
    });

    it("counts a pending check as not up", () => {
        expect(overallBanner(groups, { "1": [beat(1)], "2": [beat(2)], "3": [beat(1)] }).kind).toBe("partial");
    });

    it("has no verdict without monitors or without checks", () => {
        expect(overallBanner([], {})).toEqual({ kind: "none", label: "No monitors yet" });
        expect(overallBanner([group([])], {})).toEqual({ kind: "none", label: "No monitors yet" });
        expect(overallBanner(groups, { "1": [], "2": [] })).toEqual({ kind: "none", label: "No monitors yet" });
    });

    it("ignores monitors that have no checks", () => {
        expect(overallBanner(groups, { "1": [beat(1)] }).kind).toBe("operational");
    });
});

describe("monitorCount()", () => {
    it("counts a monitor once per group it is in", () => {
        expect(monitorCount([group([1, 2], "Core"), group([2, 3], "Edge")])).toBe(4);
        expect(monitorCount([])).toBe(0);
    });
});

describe("uptime24()", () => {
    it("looks up the 24 hour value", () => {
        expect(uptime24({ "7_24": 0.9983 }, 7)).toBe(0.9983);
        expect(uptime24({ "7_24": 0.9983 }, 8)).toBeUndefined();
    });
});

describe("pinnedUpdate()", () => {
    it("picks the first update that is pinned and active", () => {
        const updates = [update({ id: 1, pin: false }), update({ id: 2, active: false }), update({ id: 3 }), update({ id: 4 })];
        expect(pinnedUpdate(updates)?.id).toBe(3);
    });

    it("is null when none qualifies", () => {
        expect(pinnedUpdate([update({ pin: false }), update({ active: false })])).toBeNull();
        expect(pinnedUpdate([])).toBeNull();
    });
});

describe("labels", () => {
    it("names themes", () => {
        expect(themeLabel("auto")).toBe("Auto");
        expect(themeLabel("light")).toBe("Light");
        expect(themeLabel("dark")).toBe("Dark");
        expect(themeLabel("sepia")).toBe("Sepia");
    });

    it("names update styles", () => {
        expect(updateStyleLabel("info")).toBe("Info");
        expect(updateStyleLabel("warning")).toBe("Warning");
        expect(updateStyleLabel("danger")).toBe("Critical");
        expect(updateStyleLabel("primary")).toBe("Primary");
    });
});

it("names where an update stands", () => {
    expect(updateStateLabel(update({ state: "identified" }))).toBe("Identified");
    expect(updateStateLabel(update({ state: "", style: "danger" }))).toBe("Critical");
    expect(updateStateLabel(update({ active: false }))).toBe("Resolved");
});
