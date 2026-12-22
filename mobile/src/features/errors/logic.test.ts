import type { Breadcrumb, ErrorEvent, Frame, Issue, IssueStatus } from "@/core/errors/types";
import {
    activityText,
    filterOfView,
    issuesOfView,
    returnText,
    sameFilter,
    viewQuery,
    activityLabel,
    contextGroups,
    createLatestGate,
    crumbView,
    DEFAULT_FILTER,
    foldFrames,
    levelTone,
    listFilter,
    noteProblem,
    sourceLines,
    statusLabel,
    tagShare,
    valueText,
} from "./logic";

const frame = (overrides: Partial<Frame> = {}): Frame => ({
    filename: "app/cart/CartLine.tsx",
    abs_path: "",
    module: "",
    function: "CartLine",
    pre_context: [],
    post_context: [],
    ...overrides,
});

function event(overrides: Partial<ErrorEvent> = {}): ErrorEvent {
    return {
        eventId: "9f3b",
        level: "error",
        platform: "javascript",
        environment: "production",
        release: "",
        serverName: "",
        transaction: "",
        logger: "",
        message: "",
        exceptions: [],
        breadcrumbs: [],
        request: null,
        user: null,
        tags: {},
        contexts: {},
        extra: {},
        sdk: "",
        receivedAt: "2026-12-10 08:02:11",
        ...overrides,
    };
}

describe("valueText()", () => {
    it("turns every JSON type into text", () => {
        expect(valueText("plain")).toBe("plain");
        expect(valueText(42)).toBe("42");
        expect(valueText(false)).toBe("false");
        expect(valueText(null)).toBe("");
        expect(valueText(undefined)).toBe("");
        expect(valueText({ cart: 3 })).toBe('{\n  "cart": 3\n}');
        expect(valueText([1, 2])).toBe("[\n  1,\n  2\n]");
    });

    it("cuts a very long value", () => {
        const text = valueText("x".repeat(5000), 100);
        expect(text).toHaveLength(103);
        expect(text.endsWith("...")).toBe(true);
    });
});

describe("crumbView()", () => {
    it("names the category, falls back to type and then log", () => {
        expect(crumbView({ category: "ui.click", message: "Pay" }).category).toBe("ui.click");
        expect(crumbView({ type: "http" }).category).toBe("http");
        expect(crumbView({}).category).toBe("log");
    });

    it("uses the message, else a summary of the data, and never an object", () => {
        expect(crumbView({ message: "Tapped Pay" }).text).toBe("Tapped Pay");
        expect(crumbView({ data: { url: "/cart", status: 500 } }).text).toBe("url: /cart, status: 500");
        const weird: Breadcrumb = { message: { nested: true }, category: ["a"], level: 7 };
        const view = crumbView(weird);
        expect(typeof view.text).toBe("string");
        expect(typeof view.category).toBe("string");
    });

    it("maps level to a tone", () => {
        expect(crumbView({ level: "fatal" }).tone).toBe("down");
        expect(crumbView({ level: "error" }).tone).toBe("down");
        expect(crumbView({ level: "warning" }).tone).toBe("warn");
        expect(crumbView({ level: "info" }).tone).toBe("secondary");
    });

    it("formats a numeric timestamp in seconds and an ISO string, and leaves a bad one empty", () => {
        expect(crumbView({ timestamp: 1765353731.5 }).time).toMatch(/^\d{2}:\d{2}:\d{2}$/);
        expect(crumbView({ timestamp: "2026-12-10T08:02:11Z" }).time).toMatch(/^\d{2}:\d{2}:\d{2}$/);
        expect(crumbView({ timestamp: "garbage" }).time).toBe("");
        expect(crumbView({}).time).toBe("");
    });
});

describe("contextGroups()", () => {
    it("builds the groups of the web page and leaves empty ones out", () => {
        const groups = contextGroups(
            event({
                user: { id: 4411, email: "" },
                request: { url: "https://shop.example/cart", headers: { accept: "*/*" } },
                tags: { browser: "Chrome" },
                contexts: { browser: { name: "Chrome", version: "131", type: "browser" }, empty: null },
                extra: { cartId: "c-90", note: "" },
            })
        );
        expect(groups.map((g) => g.title)).toEqual(["User", "Request", "Tags", "Context", "Additional data"]);
        expect(groups[0]?.pairs).toEqual([{ name: "id", value: "4411" }]);
        expect(groups[1]?.pairs[1]).toEqual({ name: "headers", value: '{\n  "accept": "*/*"\n}' });
        expect(groups[3]?.pairs).toEqual([{ name: "browser", value: "name: Chrome, version: 131" }]);
        expect(groups[4]?.pairs).toEqual([{ name: "cartId", value: "c-90" }]);
    });

    it("returns nothing for an event without data", () => {
        expect(contextGroups(event())).toEqual([]);
    });
});

describe("sourceLines()", () => {
    it("numbers the lines around the failing one and marks it", () => {
        const lines = sourceLines(frame({ lineno: 41, pre_context: ["const a = 1;", "const b = 2;"], context_line: "total(a, b.c);", post_context: ["return a;"] }));
        expect(lines).toEqual([
            { number: 39, text: "const a = 1;", hit: false },
            { number: 40, text: "const b = 2;", hit: false },
            { number: 41, text: "total(a, b.c);", hit: true },
            { number: 42, text: "return a;", hit: false },
        ]);
    });

    it("is empty without a source line and counts from 1 without a line number", () => {
        expect(sourceLines(frame())).toEqual([]);
        expect(sourceLines(frame({ pre_context: ["a"], context_line: "b" }))).toEqual([
            { number: 1, text: "a", hit: false },
            { number: 2, text: "b", hit: true },
        ]);
    });
});

describe("foldFrames()", () => {
    const own = (name: string) => frame({ function: name, in_app: true });
    const lib = (name: string) => frame({ function: name, in_app: false });

    it("folds runs of library frames and keeps own frames open", () => {
        const groups = foldFrames([own("a"), lib("b"), lib("c"), own("d")]);
        expect(groups.map((g) => [g.library, g.frames.map((f) => f.key)])).toEqual([
            [false, [0]],
            [true, [1, 2]],
            [false, [3]],
        ]);
    });

    it("does not fold when every frame is library code", () => {
        const groups = foldFrames([lib("a"), lib("b")]);
        expect(groups).toHaveLength(1);
        expect(groups[0]?.library).toBe(false);
    });

    it("treats a frame without in_app as the app's own", () => {
        expect(foldFrames([frame(), lib("x")]).map((g) => g.library)).toEqual([false, true]);
    });

    it("gives each group the key of its first frame", () => {
        expect(foldFrames([own("a"), lib("b"), own("c")]).map((g) => g.key)).toEqual([0, 1, 2]);
    });
});

describe("listFilter()", () => {
    it("sends the defaults without project, environment, search or hours", () => {
        expect(listFilter(DEFAULT_FILTER)).toEqual({ status: "unresolved", sort: "lastSeen", trend: "24h" });
    });

    it("sends what is chosen and trims the search", () => {
        expect(listFilter({ ...DEFAULT_FILTER, status: "all", projectId: 3, environment: "staging", hours: 168, search: "  TypeError ", sort: "events" })).toEqual({
            status: "all",
            projectId: 3,
            environment: "staging",
            hours: 168,
            search: "TypeError",
            sort: "events",
            trend: "24h",
        });
    });
});

describe("saved views", () => {
    it("reads what the web page saves and writes it back the same way", () => {
        const query = { status: "all", projectId: "3", assigneeId: "u1", view: "high", release: "1.2", hours: "24" };
        const state = filterOfView(query);
        expect(state).toMatchObject({ status: "all", projectId: 3, assigneeId: "u1", view: "high", release: "1.2", hours: 24, environment: "", sort: "lastSeen" });
        expect(viewQuery(state)).toEqual(query);
        expect(listFilter(state)).toMatchObject({ priority: "high", assigneeId: "u1", release: "1.2" });
    });

    it("falls back to the defaults for values it does not know", () => {
        const state = filterOfView({ environment: "all", assigneeId: "anyone", view: "newer", sort: "newer", layout: "board" });
        expect(sameFilter(state, DEFAULT_FILTER)).toBe(true);
        expect(viewQuery(state)).toEqual({});
    });

    it("decides the stage views on the phone", () => {
        const issues = [{ id: 1, stage: "pr" }, { id: 2, stage: "triage" }] as Issue[];
        expect(issuesOfView(issues, "ready").map(({ id }) => id)).toEqual([1]);
        expect(issuesOfView(issues, "escalating")).toHaveLength(2);
    });
});

describe("triage texts", () => {
    it("says when an issue comes back", () => {
        const at = (time: string) => `<${time}>`;
        expect(returnText({ count: 5, ignoreUntil: "2026-12-23 09:00:00" }, at)).toBe("Ignored until <2026-12-23 09:00:00>");
        expect(returnText({ count: 5, ignoreAtCount: 105 }, at)).toBe("Ignored for 100 more events");
        expect(returnText({ count: 500, ignoreAtCount: 105 }, at)).toBe("Ignored for 1 more event");
        expect(returnText({ count: 5 }, at)).toBe("");
    });

    it("explains an entry of the history", () => {
        expect(activityText({ kind: "priority", note: "high" })).toBe("High");
        expect(activityText({ kind: "assigned", note: "" })).toBe("Nobody");
        expect(activityText({ kind: "resolved", note: "hidden" })).toBe("");
    });
});

describe("createLatestGate()", () => {
    it("accepts only the newest request", () => {
        const gate = createLatestGate();
        const first = gate.next();
        const second = gate.next();
        expect(gate.isLatest(first)).toBe(false);
        expect(gate.isLatest(second)).toBe(true);
    });
});

describe("small helpers", () => {
    it("rounds a tag share to a whole percent", () => {
        expect(tagShare(1, 3)).toBe(33);
        expect(tagShare(2, 3)).toBe(67);
        expect(tagShare(5, 0)).toBe(0);
    });

    it("tones levels", () => {
        expect(levelTone("fatal")).toBe("down");
        expect(levelTone("error")).toBe("down");
        expect(levelTone("warning")).toBe("warn");
        expect(levelTone("info")).toBe("secondary");
    });

    it("words the status, with regressed first", () => {
        const base = { status: "unresolved" as IssueStatus, regressed: false };
        expect(statusLabel(base)).toBe("Unresolved");
        expect(statusLabel({ ...base, regressed: true })).toBe("Regressed");
        expect(statusLabel({ status: "resolved", regressed: false })).toBe("Resolved");
        expect(statusLabel({ status: "ignored", regressed: false })).toBe("Ignored");
    });

    it("words each activity kind", () => {
        expect(activityLabel("regressed")).toBe("Came back");
        expect(activityLabel("unresolved")).toBe("Reopened");
        expect(activityLabel("note")).toBe("Note");
        expect(activityLabel("autofix")).toBe("Auto-fix started");
        expect(activityLabel("autofix_pr")).toBe("Auto-fix opened a pull request");
        expect(activityLabel("autofix_none")).toBe("Auto-fix found no code fix");
        expect(activityLabel("autofix_failed")).toBe("Auto-fix failed");
    });

    it("accepts a note of 1 to 2000 characters", () => {
        expect(noteProblem("   ")).toBe("Write a note first");
        expect(noteProblem("Rolled back the 4.2 release")).toBeNull();
        expect(noteProblem("x".repeat(2000))).toBeNull();
        expect(noteProblem("x".repeat(2001))).toBe("A note can have at most 2000 characters");
    });
});
