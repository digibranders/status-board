const { describe, test } = require("node:test");
const assert = require("node:assert");

const {
    formatBytes,
    formatRate,
    formatPercent,
    formatDuration,
    cpuPercent,
    seriesColor,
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
});
