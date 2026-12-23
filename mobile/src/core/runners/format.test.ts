import {
    attentionText,
    avgCores,
    axisTop,
    eventLabel,
    firstLineToShow,
    foldHours,
    githubLink,
    isGoing,
    lanePosition,
    lookOf,
    markMatches,
    MAX_MATCHES,
    mergeJobs,
    mergeSteps,
    percentOf,
    percentText,
    pointKind,
    runDuration,
    searchLog,
    slowRatio,
    webhookUrl,
} from "./format";
import type { LiveStep, StoredStep } from "./types";

const live = (extra: Partial<LiveStep>): LiveStep => ({ number: 1, name: "Test", status: "completed", conclusion: "success", startedAt: 100, completedAt: 160, ...extra });
const stored = (extra: Partial<StoredStep> = {}): StoredStep => ({
    number: 1,
    name: "Test",
    conclusion: "success",
    startedAt: 100,
    completedAt: 160,
    seconds: 60,
    usualSeconds: 30,
    slow: true,
    ...extra,
});

describe("lookOf()", () => {
    it.each([
        ["queued", null, false, "waiting"],
        ["pending", null, false, "waiting"],
        ["in_progress", null, false, "running"],
        ["in_progress", null, true, "unknown"],
        ["queued", null, true, "unknown"],
        ["completed", "success", false, "passed"],
        ["completed", "failure", false, "failed"],
        ["completed", "timed_out", false, "failed"],
        ["completed", "cancelled", false, "cancelled"],
        ["completed", "skipped", false, "skipped"],
        ["completed", "neutral", false, "unknown"],
        ["completed", null, false, "unknown"],
    ])("%s with %s, stale %s, looks %s", (status, conclusion, stale, look) => {
        expect(lookOf({ status, conclusion, stale })).toBe(look);
    });
});

describe("numbers in words", () => {
    it("writes durations", () => {
        expect([0, 58, 201, 3840, null, -1, Number.NaN].map(runDuration)).toEqual(["0s", "58s", "3m 21s", "1h 04m", "-", "-", "-"]);
    });

    it("writes percents, and never a small one as zero", () => {
        expect([0, 0.4, 41.6, null].map(percentText)).toEqual(["0%", "<1%", "42%", "-"]);
    });

    it("leaves out what cannot be worked out", () => {
        expect(slowRatio({ slow: true, durationSeconds: 230, usualSeconds: 100 })).toBe("2.3x");
        expect(slowRatio({ slow: true, durationSeconds: 230, usualSeconds: null })).toBeNull();
        expect(slowRatio({ slow: false, durationSeconds: 230, usualSeconds: 100 })).toBeNull();
        expect(avgCores(120, 60)).toBe(2);
        expect(avgCores(120, 0)).toBeNull();
        expect(percentOf(3, 4)).toBe(75);
        expect(percentOf(5, 4)).toBe(100);
        expect(percentOf(null, 4)).toBeNull();
        expect(percentOf(3, 0)).toBeNull();
    });

    it("names the event that started a run", () => {
        expect(["push", "workflow_dispatch", "merge_group", null].map(eventLabel)).toEqual(["Push", "Manual run", "merge group", ""]);
    });
});

describe("lanePosition()", () => {
    it("places a bar, cuts it at the edges and drops one outside", () => {
        expect(lanePosition(120, 140, 100, 200)).toEqual({ left: 20, width: 20 });
        expect(lanePosition(50, 150, 100, 200)).toEqual({ left: 0, width: 50 });
        expect(lanePosition(20, 90, 100, 200)).toBeNull();
        expect(lanePosition(null, 90, 100, 200)).toBeNull();
    });

    it("keeps a very short run visible inside the lane", () => {
        const spot = lanePosition(200, 200, 100, 200)!;
        expect(spot.width).toBeGreaterThan(0);
        expect(spot.left + spot.width).toBeLessThanOrEqual(100);
    });
});

describe("attentionText()", () => {
    const job = { repo: "a/b", workflowName: "CI", jobName: "build" };

    it("says which step grew when that is known", () => {
        const detail = { usualSeconds: 60, recentSeconds: 150, step: "Install", stepRatio: 3.04 };
        expect(attentionText({ ...job, kind: "slower", value: 2.5, detail })).toEqual({
            tone: "warn",
            title: "a/b: build got slower",
            detail: "Usual 1m 00s, recent runs about 2m 30s. The Install step grew 3.0x.",
            value: "2.5x",
        });
        expect(attentionText({ ...job, kind: "slower", value: 2.5, detail: { ...detail, step: null, stepRatio: null } }).detail).toBe(
            "Usual 1m 00s, recent runs about 2m 30s."
        );
    });

    it("covers failures, memory and the queue", () => {
        expect(attentionText({ ...job, kind: "fails", value: 40, detail: { failed: 2, total: 5 } }).detail).toBe("2 of 5 runs failed");
        expect(attentionText({ kind: "memory", repo: "a/b", value: 1024 ** 3, detail: { count: 3 } }).value).toBe("1.0 GB");
        expect(attentionText({ kind: "queue", value: 300, detail: { count: 6, fromHour: 23, toHour: 0 } }).detail).toBe(
            "Jobs that waited over 2 minutes: 6, mostly 23:00 to 00:00"
        );
    });
});

describe("mergeSteps()", () => {
    it("uses the stored steps when GitHub cannot be asked", () => {
        expect(mergeSteps([stored()], [], 500)).toEqual([{ ...stored(), status: "completed" }]);
    });

    it("counts a running step up to now and keeps the usual time", () => {
        const [step] = mergeSteps([stored()], [live({ status: "in_progress", conclusion: null, completedAt: null })], 145);
        expect(step).toMatchObject({ seconds: 45, usualSeconds: 30, slow: true, status: "in_progress" });
    });

    it("has no length for a step that did not start", () => {
        const [step] = mergeSteps([], [live({ status: "queued", conclusion: null, startedAt: null, completedAt: null })], 145);
        expect(step).toMatchObject({ seconds: null, usualSeconds: null, slow: false });
    });
});

describe("isGoing()", () => {
    const job = { id: 1, jobName: "build", conclusion: null, startedAt: 1, completedAt: null };

    it("believes GitHub over the stored state, and the stored state without an answer", () => {
        expect(isGoing({ status: "completed" }, { connected: true, steps: [], jobs: [{ ...job, status: "in_progress" }] })).toBe(true);
        expect(isGoing({ status: "in_progress" }, { connected: true, steps: [], jobs: [{ ...job, status: "completed" }] })).toBe(false);
        expect(isGoing({ status: "in_progress" }, { connected: false, steps: [], jobs: [] })).toBe(true);
        expect(isGoing({ status: "completed" }, null)).toBe(false);
    });
});

describe("mergeJobs()", () => {
    const job = { id: 1, jobName: "build", conclusion: null, startedAt: 1, completedAt: null };
    const ended = { ...job, status: "completed", conclusion: "success", completedAt: 9 };

    it("shows what GitHub says, and the stored jobs without an answer", () => {
        const elsewhere = { ...job, id: null, status: "queued" };
        expect(mergeJobs([{ ...job, status: "in_progress" }], [ended, elsewhere])).toEqual([ended, elsewhere]);
        expect(mergeJobs([ended], [])).toEqual([ended]);
    });

    it("keeps a stored end when GitHub's answer is older", () => {
        expect(mergeJobs([ended], [{ ...job, status: "in_progress" }])).toEqual([ended]);
    });
});

describe("log search", () => {
    const lines = Array.from({ length: MAX_MATCHES + 5 }, (_, i) => ({ n: i + 1, text: `Error ${i}` }));

    it("counts every match and returns the first ones", () => {
        const found = searchLog([{ number: 2, total: lines.length, lines }, { number: 3, total: 1, lines: [{ n: 1, text: "fine" }] }], " error ");
        expect([...found.keys()]).toEqual([2]);
        expect(found.get(2)!.count).toBe(MAX_MATCHES + 5);
        expect(found.get(2)!.lines).toHaveLength(MAX_MATCHES);
        expect(searchLog([{ number: 2, total: 1, lines }], "  ").size).toBe(0);
    });

    it("starts near the end, and never after the last error", () => {
        const kinds = (error: number | null) => Array.from({ length: 300 }, (_, i) => ({ n: i + 1, text: "x", ...(i === error ? { kind: "error" } : {}) }));
        expect(firstLineToShow(kinds(null), 50)).toBe(250);
        expect(firstLineToShow(kinds(290), 50)).toBe(250);
        expect(firstLineToShow(kinds(100), 50)).toBe(90);
        expect(firstLineToShow(kinds(3), 50)).toBe(0);
        expect(firstLineToShow([], 50)).toBe(0);
    });

    it("cuts a line around its matches", () => {
        expect(markMatches("an Error, error", "error")).toEqual([
            { text: "an ", hit: false },
            { text: "Error", hit: true },
            { text: ", ", hit: false },
            { text: "error", hit: true },
        ]);
        expect(markMatches("İstanbul", "stan")).toEqual([{ text: "İstanbul", hit: false }]);
    });
});

describe("foldHours()", () => {
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime() / 1000;

    it("adds the same hour of each week, Monday first, and finds the peak", () => {
        // 14 and 21 December 2026 are Mondays, the 20th is a Sunday
        const week = foldHours([
            [at(14, 9), 600, 0],
            [at(20, 23), 900, 2],
            [at(21, 9), 1200, 0],
        ]);
        expect(week.grid[0]![9]).toBe(1800);
        expect(week.grid[6]![23]).toBe(900);
        expect(week.waited[6]![23]).toBe(true);
        expect(week.waited[0]![9]).toBe(false);
        expect(week.peak).toEqual({ day: 0, hour: 9, busySeconds: 1800 });
    });

    it("has no peak without busy time", () => {
        expect(foldHours([]).peak).toBeNull();
        expect(foldHours([[at(14, 9), 0, 0]]).peak).toBeNull();
    });
});

describe("trend chart", () => {
    it("holds the scale at four times the usual, so one hung run does not flatten the rest", () => {
        expect(axisTop(0, null)).toBe(60);
        expect(axisTop(200, 180)).toBe(300);
        expect(axisTop(20000, 100)).toBe(600);
        expect(axisTop(100000, null)).toBe(172800);
    });

    it("marks failed before slow", () => {
        expect(pointKind({ conclusion: "timed_out", slow: true })).toBe("failed");
        expect(pointKind({ conclusion: "success", slow: true })).toBe("slow");
        expect(pointKind({ conclusion: "cancelled", slow: false })).toBe("passed");
    });
});

describe("addresses", () => {
    it("builds the webhook address", () => {
        expect(webhookUrl("https://status.example.com/", 3)).toBe("https://status.example.com/api/github/webhook/3");
    });

    it("opens only GitHub's own secure pages", () => {
        expect(githubLink("https://github.com/a/b/actions/runs/1")).toBe("https://github.com/a/b/actions/runs/1");
        for (const bad of ["http://github.com/a", "https://github.com.evil.example/a", "javascript:alert(1)", null, undefined]) {
            expect(githubLink(bad)).toBeNull();
        }
    });
});
