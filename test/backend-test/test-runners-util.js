const { test } = require("node:test");
const assert = require("node:assert");

const { runState, slowRatio, avgCores, memShare, webhookUrl, lanePosition, progressPercent, runDuration } = require("../../src/util-runners");

test("runState covers every status", () => {
    assert.strictEqual(runState({ status: "queued" }).key, "queued");
    assert.strictEqual(runState({ status: "in_progress" }).tone, "accent");
    assert.strictEqual(runState({ status: "in_progress", stale: true }).label, "Unknown result");
    assert.strictEqual(runState({ status: "completed", conclusion: "success" }).tone, "up");
    assert.strictEqual(runState({ status: "completed", conclusion: "timed_out" }).key, "failed");
    assert.strictEqual(runState({ status: "completed", conclusion: "skipped" }).key, "cancelled");
});

test("ratios and shares never divide by zero", () => {
    assert.strictEqual(slowRatio({ slow: true, durationSeconds: 542, usualSeconds: 235 }), "2.3x");
    assert.strictEqual(slowRatio({ slow: false, durationSeconds: 542, usualSeconds: 235 }), null);
    assert.strictEqual(avgCores(2040, 542).toFixed(1), "3.8");
    assert.strictEqual(avgCores(5, 0), null);
    assert.strictEqual(avgCores(null, 60), null);
    assert.strictEqual(memShare(5.9e9, 7.1e9).toFixed(0), "83");
    assert.strictEqual(memShare(null, 7.1e9), null);
});

test("webhookUrl trims the base", () => {
    assert.strictEqual(webhookUrl("https://sb.example.com/", 7), "https://sb.example.com/api/github/webhook/7");
});

test("lanePosition places and clamps a bar", () => {
    assert.deepStrictEqual(lanePosition(30, 60, 0, 120), { left: 25, width: 25 });
    assert.deepStrictEqual(lanePosition(-30, 30, 0, 120), { left: 0, width: 25 });
    assert.strictEqual(lanePosition(10, 10, 0, 120).width, 0.4);
    assert.strictEqual(lanePosition(200, 300, 0, 120).width, 0);
});

test("progressPercent rounds, caps at 100 and needs a usual time", () => {
    assert.strictEqual(progressPercent(185, 235), 79);
    assert.strictEqual(progressPercent(500, 235), 100);
    assert.strictEqual(progressPercent(10, null), null);
    assert.strictEqual(progressPercent(10, 0), null);
    assert.strictEqual(progressPercent(0, 235), 0);
});

test("runDuration shows seconds, minutes with seconds, or hours with minutes", () => {
    assert.strictEqual(runDuration(0), "0s");
    assert.strictEqual(runDuration(58), "58s");
    assert.strictEqual(runDuration(58.9), "58s");
    assert.strictEqual(runDuration(201), "3m 21s");
    assert.strictEqual(runDuration(542), "9m 02s");
    assert.strictEqual(runDuration(3600), "1h 00m");
    assert.strictEqual(runDuration(3864), "1h 04m");
    assert.strictEqual(runDuration(-1), "-");
    assert.strictEqual(runDuration(NaN), "-");
    assert.strictEqual(runDuration(Infinity), "-");
    assert.strictEqual(runDuration(null), "-");
});
