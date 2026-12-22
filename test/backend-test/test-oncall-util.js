const { describe, test } = require("node:test");
const assert = require("node:assert");
const { normalizeOnCall, onCallAt, shiftsFrom } = require("../../src/util-oncall");

const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse("2026-12-21T09:00:00Z");
const rota = (extra = {}) =>
    normalizeOnCall({ members: ["a", "b", "c"], startsAt: "2026-12-21T09:00:00Z", shiftDays: 7, ...extra });

describe("on-call rota", () => {
    test("people take turns, and nobody has one before the start", () => {
        assert.strictEqual(onCallAt(rota(), START - 1), null);
        assert.strictEqual(onCallAt(rota(), START), "a");
        assert.strictEqual(onCallAt(rota(), START + 7 * DAY - 1), "a");
        assert.strictEqual(onCallAt(rota(), START + 7 * DAY), "b");
        assert.strictEqual(onCallAt(rota(), START + 21 * DAY), "a");
        assert.deepStrictEqual(
            shiftsFrom(rota(), START + 8 * DAY, 3).map(({ accountId }) => accountId),
            ["b", "c", "a"]
        );
    });

    test("a cover replaces the turn, and the newest cover wins", () => {
        const cover = (accountId, from, to) => ({ accountId, from: new Date(from).toISOString(), to: new Date(to).toISOString() });
        const covered = rota({ covers: [cover("b", START, START + DAY), cover("c", START, START + DAY / 2)] });
        assert.strictEqual(onCallAt(covered, START), "c");
        assert.strictEqual(onCallAt(covered, START + DAY / 2), "b");
        assert.strictEqual(onCallAt(covered, START + DAY), "a");
    });

    test("bad input becomes a safe rota", () => {
        assert.strictEqual(onCallAt(normalizeOnCall(null), START), null);
        const clean = normalizeOnCall({
            members: ["a", "a", 5, ""], startsAt: "2026-12-21", shiftDays: 0, everyoneAfterMinutes: 600,
            covers: [{ accountId: "a", from: "x", to: "y" }, { accountId: "a", from: "2026-12-23", to: "2026-12-22" }],
        });
        assert.deepStrictEqual([clean.members, clean.shiftDays, clean.everyoneAfterMinutes, clean.covers], [["a"], 7, 5, []]);
        assert.deepStrictEqual(normalizeOnCall({ members: ["a"], startsAt: "soon" }).members, []);
    });
});
