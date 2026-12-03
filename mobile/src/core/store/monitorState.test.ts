import {
    applyHeartbeat,
    applyMonitorUpdate,
    downSince,
    applyHeartbeatList,
    applyMonitorList,
    emptyMonitorState,
    latestState,
    removeMonitor,
    summarize,
    type Monitor,
} from "./monitorState";

const monitor = (id: number, name: string, extra: Partial<Monitor> = {}): Monitor => ({
    id,
    name,
    type: "http",
    active: true,
    severity: "normal",
    interval: 60,
    ...extra,
});

const beat = (monitorID: number, status: number, time: string, extra = {}) => ({
    monitorID,
    status,
    time,
    msg: "",
    ping: 100,
    important: false,
    ...extra,
});

describe("applyMonitorList()", () => {
    it("indexes monitors by numeric id and drops monitors that were removed", () => {
        const first = applyMonitorList(emptyMonitorState(), { "1": monitor(1, "A"), "2": monitor(2, "B") });
        const second = applyMonitorList(first, { "2": monitor(2, "B") });

        expect(Object.keys(first.monitors)).toEqual(["1", "2"]);
        expect(Object.keys(second.monitors)).toEqual(["2"]);
    });
});

describe("applyHeartbeat()", () => {
    it("keeps only the newest 100 beats per monitor", () => {
        let state = emptyMonitorState();
        for (let i = 0; i < 120; i++) {
            state = applyHeartbeat(state, beat(1, 1, `2026-12-03 09:${String(i % 60).padStart(2, "0")}:00.${i}`, { ping: i }));
        }

        const beats = state.beats[1] ?? [];
        expect(beats).toHaveLength(100);
        expect(beats[beats.length - 1]?.ping).toBe(119);
        expect(beats[0]?.ping).toBe(20);
    });

    it("does not mutate the previous state", () => {
        const before = emptyMonitorState();
        applyHeartbeat(before, beat(1, 1, "2026-12-03 09:00:00.000"));

        expect(before.beats).toEqual({});
    });
});

describe("applyHeartbeatList()", () => {
    it("replaces the beats when overwrite is set and merges otherwise", () => {
        const start = applyHeartbeat(emptyMonitorState(), beat(1, 1, "2026-12-03 09:00:00.000"));
        const list = [beat(1, 0, "2026-12-03 08:00:00.000"), beat(1, 1, "2026-12-03 08:30:00.000")];

        expect(applyHeartbeatList(start, 1, list, true).beats[1]).toHaveLength(2);
        expect(applyHeartbeatList(start, 1, list, false).beats[1]).toHaveLength(3);
    });
});

describe("latestState()", () => {
    it("is paused for an inactive monitor, unknown before any beat and follows the last beat otherwise", () => {
        let state = applyMonitorList(emptyMonitorState(), {
            "1": monitor(1, "A"),
            "2": monitor(2, "B", { active: false }),
            "3": monitor(3, "C"),
        });
        state = applyHeartbeat(state, beat(1, 0, "2026-12-03 09:00:00.000"));
        state = applyHeartbeat(state, beat(3, 3, "2026-12-03 09:00:00.000"));

        expect(latestState(state, 1)).toBe("down");
        expect(latestState(state, 2)).toBe("paused");
        expect(latestState(state, 3)).toBe("maintenance");
        expect(latestState(applyMonitorList(emptyMonitorState(), { "4": monitor(4, "D") }), 4)).toBe("unknown");
    });
});

describe("summarize()", () => {
    const build = (specs: [number, string, number | null, boolean?][]) => {
        let state = emptyMonitorState();
        const list: Record<string, Monitor> = {};
        for (const [id, name, , active = true] of specs) {
            list[String(id)] = monitor(id, name, { active });
        }
        state = applyMonitorList(state, list);
        for (const [id, , status] of specs) {
            if (status !== null) {
                state = applyHeartbeat(state, beat(id, status, "2026-12-03 09:00:00.000"));
            }
        }
        return state;
    };

    it("says nothing is monitored yet when there are no monitors", () => {
        expect(summarize(emptyMonitorState())).toMatchObject({ kind: "empty", total: 0 });
    });

    it("reports all up and does not count paused monitors as up", () => {
        const summary = summarize(build([[1, "A", 1], [2, "B", 1], [3, "C", null, false]]));

        expect(summary).toMatchObject({ kind: "allUp", up: 2, down: 0, paused: 1, total: 3 });
    });

    it("names the monitor when exactly one is down", () => {
        const summary = summarize(build([[1, "Payments API", 0], [2, "B", 1]]));

        expect(summary).toMatchObject({ kind: "oneDown", down: 1, downNames: ["Payments API"] });
    });

    it("counts several down monitors", () => {
        const summary = summarize(build([[1, "A", 0], [2, "B", 0], [3, "C", 1]]));

        expect(summary).toMatchObject({ kind: "someDown", down: 2 });
    });

    it("reports that checks are running while a monitor has no result yet and nothing is down", () => {
        expect(summarize(build([[1, "A", 1], [2, "B", null]]))).toMatchObject({ kind: "checking", up: 1, down: 0 });
    });

    it("reports when every monitor is paused", () => {
        expect(summarize(build([[1, "A", null, false]]))).toMatchObject({ kind: "allPaused", paused: 1 });
    });
});

describe("applyMonitorUpdate()", () => {
    it("merges changed monitors into the list without dropping the others", () => {
        const start = applyMonitorList(emptyMonitorState(), { "1": monitor(1, "A"), "2": monitor(2, "B") });

        const next = applyMonitorUpdate(start, { "2": monitor(2, "B renamed", { active: false }) });

        expect(next.monitors[1]?.name).toBe("A");
        expect(next.monitors[2]).toMatchObject({ name: "B renamed", active: false });
    });
});

describe("downSince()", () => {
    const at = (status: number, time: string) => beat(1, status, time);

    it("returns the time of the first beat of the current run of failures", () => {
        const beats = [at(1, "09:00"), at(0, "09:01"), at(0, "09:02"), at(0, "09:03")];

        expect(downSince(beats)).toBe("09:01");
    });

    it("returns null when the latest beat is not a failure or there are no beats", () => {
        expect(downSince([at(0, "09:00"), at(1, "09:01")])).toBeNull();
        expect(downSince([])).toBeNull();
    });

    it("counts pending beats inside a run as part of it only when they follow a failure", () => {
        expect(downSince([at(1, "09:00"), at(2, "09:01"), at(0, "09:02")])).toBe("09:02");
    });
});

describe("removeMonitor()", () => {
    it("removes the monitor and its beats and leaves the others", () => {
        let state = applyMonitorList(emptyMonitorState(), { "1": monitor(1, "A"), "2": monitor(2, "B") });
        state = applyHeartbeat(state, beat(1, 1, "2026-12-03 09:00:00.000"));
        state = applyHeartbeat(state, beat(2, 1, "2026-12-03 09:00:00.000"));

        const next = removeMonitor(state, 1);

        expect(Object.keys(next.monitors)).toEqual(["2"]);
        expect(Object.keys(next.beats)).toEqual(["2"]);
    });

    it("ignores an id that is not there", () => {
        const state = applyMonitorList(emptyMonitorState(), { "1": monitor(1, "A") });

        expect(removeMonitor(state, 99).monitors[1]?.name).toBe("A");
    });
});
