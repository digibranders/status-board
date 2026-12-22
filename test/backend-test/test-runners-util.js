const { test } = require("node:test");
const assert = require("node:assert");

const { runState, slowRatio, avgCores, memShare, webhookUrl } = require("../../src/util-runners");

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
