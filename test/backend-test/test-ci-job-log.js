const { test } = require("node:test");
const assert = require("node:assert");
const { MAX_LINE_LENGTH, MAX_STEP_LINES, splitLog } = require("../../server/ci/job-log");

const T0 = Date.parse("2026-12-23T05:00:00Z") / 1000;

/**
 * @param {number} second Seconds after T0
 * @param {string} text Line
 * @returns {string} The line as GitHub writes it
 */
function line(second, text) {
    return `${new Date((T0 + second) * 1000).toISOString().replace("Z", "0000Z")} ${text}`;
}

/**
 * @param {number} number Step number
 * @param {?number} second Start in seconds after T0
 * @param {string} conclusion Result
 * @returns {object} Step
 */
function step(number, second, conclusion = "success") {
    return { number, startedAt: second === null ? null : T0 + second, conclusion };
}

test("lines go to the step that wrote them, also when steps begin in the same second", () => {
    const log = [
        `\uFEFF${line(0, "Current runner version: '2.330.0'")}`,
        line(1, "Complete job name: build"),
        line(1, "##[group]Run actions/checkout@v4"),
        line(1, "with:"),
        line(1, "##[endgroup]"),
        line(2, "Checked out"),
        line(2, "##[group]Run npm ci"),
        line(4, "added 812 packages"),
        line(9, "Post job cleanup."),
        line(9, "Cleaning up orphan processes"),
        "",
    ].join("\n");
    const steps = splitLog(log, [step(1, 0), step(2, 1), step(3, 2), step(4, 3, "skipped"), step(8, 9), step(9, 9)]);
    assert.deepStrictEqual(
        steps.map((s) => [s.number, s.lines.map((l) => l.text)]),
        [
            [1, ["Current runner version: '2.330.0'", "Complete job name: build"]],
            [2, ["Run actions/checkout@v4", "with:", "Checked out"]],
            [3, ["Run npm ci", "added 812 packages"]],
            [8, ["Post job cleanup."]],
            [9, ["Cleaning up orphan processes"]],
        ]
    );
    assert.deepStrictEqual(steps[1].lines[0], { n: 1, text: "Run actions/checkout@v4", kind: "group" });
});

test("markers become a kind, colours go, and a line without a time stays with the step before it", () => {
    const log = [line(0, "\u001b[31mred\u001b[0m"), "second half", line(1, "##[error]Process completed with exit code 1."), line(1, "##[custom]kept")].join("\r\n");
    assert.deepStrictEqual(splitLog(log, [step(1, 0)])[0].lines, [
        { n: 1, text: "red" },
        { n: 2, text: "second half" },
        { n: 3, text: "Process completed with exit code 1.", kind: "error" },
        { n: 4, text: "##[custom]kept" },
    ]);
});

test("a long step keeps its last lines and says how many there were", () => {
    const count = MAX_STEP_LINES * 3 + 7;
    const log = Array.from({ length: count }, (_, i) => line(0, `row ${i + 1}`)).join("\n");
    const [only] = splitLog(log, [step(1, 0)]);
    assert.strictEqual(only.total, count);
    assert.strictEqual(only.lines.length, MAX_STEP_LINES);
    assert.deepStrictEqual(only.lines.at(-1), { n: count, text: `row ${count}` });
    const [long] = splitLog(line(0, "x".repeat(MAX_LINE_LENGTH + 5)), [step(1, 0)]);
    assert.strictEqual(long.lines[0].text.length, MAX_LINE_LENGTH + 3);
});

test("nothing to split gives no steps", () => {
    assert.deepStrictEqual(splitLog("", [step(1, 0)]), []);
    assert.deepStrictEqual(splitLog(line(0, "a"), []), []);
    assert.deepStrictEqual(splitLog(line(0, "a"), [step(1, null)]), []);
});

test("colour codes and links go, and a line made to be slow does not hold up the server", () => {
    const esc = "\u001b";
    const log = [
        line(0, `${esc}[36;1mnpm ci${esc}[0m`),
        line(0, `see ${esc}]8;;https://example.com${esc}\\docs${esc}]8;;\u0007 now`),
        line(0, `${esc}(Bplain`),
    ].join("\n");
    assert.deepStrictEqual(splitLog(log, [step(1, 0)])[0].lines.map((l) => l.text), ["npm ci", "see docs now", "plain"]);

    const started = performance.now();
    for (const slow of [`${esc}${";#".repeat(250_000)}`, `${esc}[`.repeat(250_000), `${esc}]`.repeat(250_000), `${esc}[${"0;".repeat(250_000)}`]) {
        splitLog(line(0, slow), [step(1, 0)]);
    }
    assert.ok(performance.now() - started < 1000);
});
