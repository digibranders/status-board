import { barHeights, describeSummary, formatClock, formatDuration, formatUptime, parseServerTime, timeAgo } from "./format";
import type { Summary } from "../core/store/monitorState";

const summary = (extra: Partial<Summary>): Summary => ({ kind: "allUp", total: 8, up: 8, down: 0, paused: 0, downNames: [], ...extra });

describe("parseServerTime()", () => {
    it("reads the server's UTC time strings", () => {
        expect(parseServerTime("2026-12-03 09:14:02.000")).toBe(Date.UTC(2026, 11, 3, 9, 14, 2));
        expect(parseServerTime("2026-12-03 09:14:02")).toBe(Date.UTC(2026, 11, 3, 9, 14, 2));
    });

    it("returns null for anything else", () => {
        expect(parseServerTime("")).toBeNull();
        expect(parseServerTime(null)).toBeNull();
        expect(parseServerTime("yesterday")).toBeNull();
    });
});

describe("formatDuration()", () => {
    it.each([
        [0, "0 s"],
        [45, "45 s"],
        [60, "1 min"],
        [4 * 60 + 20, "4 min"],
        [3600, "1 h"],
        [3600 + 18 * 60, "1 h 18 min"],
        [26 * 3600, "1 d 2 h"],
        [3 * 24 * 3600, "3 d"],
    ])("formats %i seconds as %s", (seconds, text) => {
        expect(formatDuration(seconds)).toBe(text);
    });

    it("never shows a negative duration", () => {
        expect(formatDuration(-5)).toBe("0 s");
    });
});

describe("formatUptime()", () => {
    it("shows two decimals, and 100% only when it is exactly 100", () => {
        expect(formatUptime(0.9994)).toBe("99.94%");
        expect(formatUptime(1)).toBe("100%");
        expect(formatUptime(0.99996)).toBe("99.99%");
        expect(formatUptime(0)).toBe("0%");
    });

    it("shows a dash when there is no data", () => {
        expect(formatUptime(undefined)).toBe("-");
        expect(formatUptime(null)).toBe("-");
    });
});

describe("timeAgo()", () => {
    const now = Date.UTC(2026, 11, 3, 10, 0, 0);

    it("describes how long ago a server time was", () => {
        expect(timeAgo("2026-12-03 09:59:30.000", now)).toBe("30 s ago");
        expect(timeAgo("2026-12-03 09:56:00.000", now)).toBe("4 min ago");
        expect(timeAgo("2026-12-03 07:00:00.000", now)).toBe("3 h ago");
        expect(timeAgo("2026-12-01 10:00:00.000", now)).toBe("2 d ago");
    });

    it("says just now for the future and a dash for bad input", () => {
        expect(timeAgo("2026-12-03 10:00:05.000", now)).toBe("just now");
        expect(timeAgo("nope", now)).toBe("-");
    });
});

describe("describeSummary()", () => {
    it("words each state of the system", () => {
        expect(describeSummary(summary({ kind: "empty", total: 0, up: 0 }))).toEqual({ headline: "Nothing monitored yet", detail: "Add a monitor to start." });
        expect(describeSummary(summary({}))).toEqual({ headline: "All systems up", detail: "8 of 8 monitors up" });
        expect(describeSummary(summary({ kind: "oneDown", up: 7, down: 1, downNames: ["Payments API"] }))).toEqual({
            headline: "Payments API is down",
            detail: "7 of 8 monitors up",
        });
        expect(describeSummary(summary({ kind: "someDown", up: 5, down: 3 }))).toEqual({ headline: "3 monitors are down", detail: "5 of 8 monitors up" });
        expect(describeSummary(summary({ kind: "checking", up: 6 }))).toEqual({ headline: "Checking your monitors", detail: "6 of 8 monitors up so far" });
        expect(describeSummary(summary({ kind: "allPaused", total: 2, up: 0, paused: 2 }))).toEqual({ headline: "All monitors are paused", detail: "2 paused" });
    });

    it("mentions paused monitors next to the up count", () => {
        expect(describeSummary(summary({ up: 7, paused: 1 })).detail).toBe("7 of 8 monitors up, 1 paused");
    });
});

describe("formatClock()", () => {
    it("shows local time as HH:mm with leading zeros", () => {
        expect(formatClock(new Date(2026, 11, 3, 9, 5).getTime())).toBe("09:05");
        expect(formatClock(new Date(2026, 11, 3, 23, 40).getTime())).toBe("23:40");
    });
});

describe("barHeights()", () => {
    it("scales to the tallest value and keeps a one point stub for zero", () => {
        expect(barHeights([0, 5, 10], 20)).toEqual([1, 10, 20]);
    });

    it("keeps a stub for every bar when nothing happened", () => {
        expect(barHeights([0, 0], 20)).toEqual([1, 1]);
        expect(barHeights([], 20)).toEqual([]);
    });
});
