const { test } = require("node:test");
const assert = require("node:assert");
const { zoneOffset, localDay, localDayStart } = require("../../src/util-zone");

const utc = (...parts) => Date.UTC(...parts) / 1000;

test("zoneOffset gives the minutes east of UTC at that moment", () => {
    const newYork = zoneOffset("America/New_York");
    assert.strictEqual(newYork(utc(2026, 6, 1)), -240);
    assert.strictEqual(newYork(utc(2026, 11, 1)), -300);
    assert.strictEqual(zoneOffset("Asia/Kolkata")(utc(2026, 6, 1)), 330);
    assert.strictEqual(zoneOffset("UTC")(0), 0);
});

test("zoneOffset is null for anything that is not a time zone", () => {
    for (const bad of [ "Mars/Base", "", "x".repeat(500), 5, null, undefined, {} ]) {
        assert.strictEqual(zoneOffset(bad), null);
    }
});

test("localDayStart is the first moment of each local day across clock changes", () => {
    const cases = [
        // Clocks go back at 02:00, and forward at 02:00
        [ "America/New_York", utc(2026, 9, 28) ],
        [ "America/New_York", utc(2026, 2, 4) ],
        // Clocks change at midnight: one midnight never happens, the other happens twice
        [ "Africa/Cairo", utc(2026, 3, 20) ],
        [ "Africa/Cairo", utc(2026, 9, 26) ],
        [ "America/Havana", utc(2026, 9, 28) ],
        [ "Asia/Kolkata", utc(2026, 9, 28) ],
    ];
    for (const [ zone, from ] of cases) {
        const offset = zoneOffset(zone);
        const first = localDay(from, offset);
        for (let day = first; day < first + 9; day++) {
            const start = localDayStart(day, offset);
            assert.strictEqual(localDay(start, offset), day, `${zone} ${day}`);
            assert.strictEqual(localDay(start - 1, offset), day - 1, `${zone} ${day} starts too late`);
        }
    }
});
