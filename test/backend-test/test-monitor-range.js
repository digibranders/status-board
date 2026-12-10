const { describe, test } = require("node:test");
const assert = require("node:assert");
const dayjs = require("dayjs");
dayjs.extend(require("dayjs/plugin/utc"));
dayjs.extend(require("../../server/modules/dayjs/plugin/timezone"));
dayjs.extend(require("dayjs/plugin/customParseFormat"));
const { UptimeCalculator } = require("../../server/uptime-calculator");
const { getRangeData, buildEventQuery } = require("../../server/socket-handlers/chart-socket-handler");
const { UP, DOWN } = require("../../src/util");

describe("Monitor date range", () => {
    test("picks the bucket size from the age of the start and drops points after the end", async () => {
        const calculator = new UptimeCalculator();
        const now = dayjs.utc("2023-08-12 12:00:00");

        for (const daysAgo of [40, 10, 0]) {
            UptimeCalculator.currentDate = now.subtract(daysAgo, "day");
            await calculator.update(daysAgo === 10 ? DOWN : UP, 100);
        }
        UptimeCalculator.currentDate = now;
        const end = now.unix();
        const day = 86400;

        const lastDay = getRangeData(calculator, end - day, end);
        assert.strictEqual(lastDay.bucket, 60);
        assert.strictEqual(lastDay.data.length, 1);

        const month = getRangeData(calculator, end - 30 * day, end);
        assert.strictEqual(month.bucket, 3600);
        assert.strictEqual(month.data.length, 2);

        const past = getRangeData(calculator, end - 45 * day, end - 5 * day);
        assert.strictEqual(past.bucket, day);
        assert.deepStrictEqual(past.data.map((point) => point.down), [1, 0]);
    });

    test("rejects bad ranges", () => {
        const calculator = new UptimeCalculator();
        for (const [from, to] of [[2, 1], ["1", 2], [undefined, 2], [0, Infinity]]) {
            assert.throws(() => getRangeData(calculator, from, to), /Invalid date range/);
        }
    });

    test("builds a parameterised event query", () => {
        const { where, params } = buildEventQuery(7, { from: 0, to: 60, status: DOWN, search: " 50%_! " });
        assert.strictEqual(
            where,
            "monitor_id = ? AND important = 1 AND time >= ? AND time <= ? AND status = ? AND msg LIKE ? ESCAPE '!'"
        );
        assert.deepStrictEqual(params, [7, "1970-01-01 00:00:00", "1970-01-01 00:01:00.999", DOWN, "%50!%!_!!%"]);
        assert.deepStrictEqual(buildEventQuery(7, { status: -1, search: "" }).params, [7]);
    });
});
