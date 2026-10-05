const { describe, test } = require("node:test");
const assert = require("node:assert");

const { deriveIncidents } = require("../../src/util-incidents");

const DOWN = 0;
const UP = 1;
const PENDING = 2;

describe("deriveIncidents()", () => {
    test("returns nothing without events", () => {
        assert.deepStrictEqual(deriveIncidents([]), []);
    });

    test("pairs a Down event with the next Up event of the same monitor", () => {
        const incidents = deriveIncidents([
            { monitorID: 1,
                status: UP,
                time: "2026-10-05 10:10:00",
                msg: "200 - OK" },
            { monitorID: 1,
                status: DOWN,
                time: "2026-10-05 10:00:00",
                msg: "Timeout" },
        ]);
        assert.strictEqual(incidents.length, 1);
        assert.strictEqual(incidents[0].startedAt, "2026-10-05 10:00:00");
        assert.strictEqual(incidents[0].resolvedAt, "2026-10-05 10:10:00");
        assert.strictEqual(incidents[0].cause, "Timeout");
    });

    test("keeps an incident ongoing when no Up event follows", () => {
        const incidents = deriveIncidents([ { monitorID: 2,
            status: DOWN,
            time: "2026-10-05 11:00:00",
            msg: "Status 502" } ]);
        assert.strictEqual(incidents[0].resolvedAt, null);
    });

    test("folds repeated Down events into one incident and ignores pending events", () => {
        const incidents = deriveIncidents([
            { monitorID: 3,
                status: PENDING,
                time: "2026-10-05 09:59:00",
                msg: "retry" },
            { monitorID: 3,
                status: DOWN,
                time: "2026-10-05 10:00:00",
                msg: "first" },
            { monitorID: 3,
                status: DOWN,
                time: "2026-10-05 10:05:00",
                msg: "second" },
            { monitorID: 3,
                status: UP,
                time: "2026-10-05 10:20:00",
                msg: "ok" },
        ]);
        assert.strictEqual(incidents.length, 1);
        assert.strictEqual(incidents[0].cause, "first");
        assert.strictEqual(incidents[0].resolvedAt, "2026-10-05 10:20:00");
    });

    test("tracks monitors independently and sorts newest first", () => {
        const incidents = deriveIncidents([
            { monitorID: 1,
                status: DOWN,
                time: "2026-10-05 08:00:00",
                msg: "a" },
            { monitorID: 2,
                status: DOWN,
                time: "2026-10-05 09:00:00",
                msg: "b" },
            { monitorID: 1,
                status: UP,
                time: "2026-10-05 08:30:00",
                msg: "ok" },
        ]);
        assert.deepStrictEqual(incidents.map((i) => i.monitorID), [ 2, 1 ]);
        assert.strictEqual(incidents[0].resolvedAt, null);
        assert.strictEqual(incidents[1].resolvedAt, "2026-10-05 08:30:00");
    });

    test("an Up event with no open incident is ignored", () => {
        assert.deepStrictEqual(deriveIncidents([ { monitorID: 1,
            status: UP,
            time: "2026-10-05 08:00:00",
            msg: "ok" } ]), []);
    });
});
