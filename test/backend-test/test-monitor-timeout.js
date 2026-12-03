const { describe, test } = require("node:test");
const assert = require("node:assert");
const { effectiveTimeoutSeconds } = require("../../server/monitor-timeout");

describe("effectiveTimeoutSeconds()", () => {
    test("returns a positive timeout unchanged", () => {
        assert.strictEqual(effectiveTimeoutSeconds(48, 60), 48);
        assert.strictEqual(effectiveTimeoutSeconds(15, 60), 15);
    });

    test("returns a fractional timeout unchanged", () => {
        assert.strictEqual(effectiveTimeoutSeconds(12.5, 60), 12.5);
    });

    test("falls back to 80 percent of the interval in seconds when the timeout is 0", () => {
        assert.strictEqual(effectiveTimeoutSeconds(0, 60), 48);
        assert.strictEqual(effectiveTimeoutSeconds(0, 20), 16);
        assert.strictEqual(effectiveTimeoutSeconds(0, 300), 240);
    });

    test("falls back for a negative, null, undefined or NaN timeout", () => {
        assert.strictEqual(effectiveTimeoutSeconds(-5, 60), 48);
        assert.strictEqual(effectiveTimeoutSeconds(null, 20), 16);
        assert.strictEqual(effectiveTimeoutSeconds(undefined, 300), 240);
        assert.strictEqual(effectiveTimeoutSeconds(NaN, 60), 48);
    });
});
