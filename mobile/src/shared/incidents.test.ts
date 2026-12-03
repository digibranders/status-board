import { deriveIncidents } from "./incidents";

const DOWN = 0;
const UP = 1;
const PENDING = 2;

describe("deriveIncidents()", () => {
    it("returns nothing without events", () => {
        expect(deriveIncidents([])).toEqual([]);
    });

    it("pairs a Down event with the next Up event of the same monitor", () => {
        const incidents = deriveIncidents([
            { monitorID: 1, status: UP, time: "2026-10-05 10:10:00", msg: "200 - OK" },
            { monitorID: 1, status: DOWN, time: "2026-10-05 10:00:00", msg: "timeout" },
        ]);

        expect(incidents).toEqual([
            {
                id: "1@2026-10-05 10:00:00",
                monitorID: 1,
                startedAt: "2026-10-05 10:00:00",
                resolvedAt: "2026-10-05 10:10:00",
                cause: "timeout",
            },
        ]);
    });

    it("leaves an outage open until an Up event arrives and folds repeated Down events into it", () => {
        const incidents = deriveIncidents([
            { monitorID: 2, status: DOWN, time: "2026-10-05 10:00:00", msg: "first" },
            { monitorID: 2, status: DOWN, time: "2026-10-05 10:05:00", msg: "second" },
        ]);

        expect(incidents).toHaveLength(1);
        expect(incidents[0]?.resolvedAt).toBeNull();
        expect(incidents[0]?.cause).toBe("first");
    });

    it("ignores pending events and orders incidents newest first across monitors", () => {
        const incidents = deriveIncidents([
            { monitorID: 1, status: DOWN, time: "2026-10-05 09:00:00" },
            { monitorID: 1, status: PENDING, time: "2026-10-05 09:01:00" },
            { monitorID: 1, status: UP, time: "2026-10-05 09:02:00" },
            { monitorID: 2, status: DOWN, time: "2026-10-05 11:00:00" },
        ]);

        expect(incidents.map((i) => i.id)).toEqual(["2@2026-10-05 11:00:00", "1@2026-10-05 09:00:00"]);
        expect(incidents[1]?.cause).toBe("");
    });
});
