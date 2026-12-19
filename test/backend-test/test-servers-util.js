const { describe, test } = require("node:test");
const assert = require("node:assert");

const {
    formatBytes,
    formatRate,
    formatPercent,
    formatDuration,
    cpuPercent,
    seriesColor,
    toChartData,
    summarise,
} = require("../../src/util-servers");

describe("servers utilities", () => {
    test("formatBytes formats bytes into readable units", () => {
        assert.strictEqual(formatBytes(0), "0 B");
        assert.strictEqual(formatBytes(512), "512 B");
        assert.strictEqual(formatBytes(1536 * 1024 * 1024), "1.5 GB");
    });

    test("formatRate formats bytes per second", () => {
        assert.strictEqual(formatRate(0), "0 B/s");
        assert.strictEqual(formatRate(1.2 * 1024 * 1024), "1.2 MB/s");
    });

    test("formatPercent shows one decimal below 10 and whole numbers above", () => {
        assert.strictEqual(formatPercent(0.04), "0.0%");
        assert.strictEqual(formatPercent(5.55), "5.5%");
        assert.strictEqual(formatPercent(12.34), "12%");
    });

    test("formatDuration formats seconds into compact units", () => {
        assert.strictEqual(formatDuration(93784), "1d 2h");
        assert.strictEqual(formatDuration(3660), "1h 1m");
        assert.strictEqual(formatDuration(45), "45s");
    });

    test("cpuPercent converts millicores to percentage of host CPUs", () => {
        assert.strictEqual(cpuPercent(2000, 4), 50);
        assert.strictEqual(cpuPercent(500, 0), 0);
    });

    test("seriesColor wraps at 8 and uses tertiary text for -1", () => {
        assert.strictEqual(seriesColor(0), "var(--series-1)");
        assert.strictEqual(seriesColor(7), "var(--series-8)");
        assert.strictEqual(seriesColor(8), "var(--series-1)");
        assert.strictEqual(seriesColor(-1), "var(--text-tertiary)");
    });

    test("toChartData builds sorted union timestamps and preserves stack order", () => {
        const result = toChartData([
            {
                name: "web",
                color: "#4f7cff",
                points: [
                    { ts: 3000, value: 30 },
                    { ts: 1000, value: 10 },
                ],
            },
            {
                name: "api",
                color: "#2dd4bf",
                points: [
                    { ts: 2000, value: 25 },
                    { ts: 3000, value: 40 },
                ],
            },
            {
                name: "Other",
                color: "#8b93a1",
                points: [
                    { ts: 1000, value: 5 },
                    { ts: 2000, value: 8 },
                    { ts: 3000, value: 0 },
                ],
            },
        ]);

        assert.deepStrictEqual(result.labels, [ 1000, 2000, 3000 ]);
        assert.strictEqual(result.datasets.length, 3);
        assert.deepStrictEqual(result.datasets.map((d) => d.label), [ "web", "api", "Other" ]);
        assert.deepStrictEqual(result.datasets[0].data, [ 10, null, 30 ]);
        assert.deepStrictEqual(result.datasets[1].data, [ null, 25, 40 ]);
        assert.deepStrictEqual(result.datasets[2].data, [ 5, 8, 0 ]);
        assert.strictEqual(result.datasets[0].borderColor, "#4f7cff");
        assert.strictEqual(result.datasets[0].fill, "origin");
        assert.strictEqual(result.datasets[1].fill, "-1");
        assert.strictEqual(result.datasets[0].stack, "usage");
        assert.strictEqual(result.datasets[1].stack, "usage");
        assert.strictEqual(result.datasets[2].stack, "usage");
    });

    test("toChartData handles empty series", () => {
        assert.deepStrictEqual(toChartData([]), { labels: [],
            datasets: [] });
        assert.deepStrictEqual(toChartData(null), { labels: [],
            datasets: [] });
    });

    test("summarise returns min, max and latest numbers", () => {
        const result = summarise([
            { ts: 2000, value: 80 },
            { ts: 1000, value: 3 },
            { ts: 3000, value: 42 },
            { ts: 2500, value: null },
        ]);
        assert.deepStrictEqual(result, { min: 3,
            max: 80,
            latest: 42 });
    });

    test("summarise returns null for empty or invalid points", () => {
        assert.strictEqual(summarise([]), null);
        assert.strictEqual(summarise(null), null);
        assert.strictEqual(summarise([ { ts: 1000, value: null }, { ts: 2000, value: NaN } ]), null);
    });
});
