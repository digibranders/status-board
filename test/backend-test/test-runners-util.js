const { test } = require("node:test");
const assert = require("node:assert");

const { runState, slowRatio, avgCores, memShare, webhookUrl, lanePosition, progressPercent, runDuration, foldHours, attentionText, RUNNER_PAGES, percentText, parseQuery, toQuery, debounce } = require("../../src/util-runners");

test("runState covers every status", () => {
    assert.strictEqual(runState({ status: "queued" }).key, "queued");
    assert.strictEqual(runState({ status: "in_progress" }).tone, "accent");
    assert.strictEqual(runState({ status: "in_progress", stale: true }).label, "Unknown result");
    assert.strictEqual(runState({ status: "completed", conclusion: "success" }).tone, "up");
    assert.strictEqual(runState({ status: "completed", conclusion: "timed_out" }).key, "failed");
    assert.strictEqual(runState({ status: "completed", conclusion: "cancelled" }).label, "Cancelled");
});

test("runState reads a stale queued run as unknown, like a stale running one", () => {
    assert.strictEqual(runState({ status: "queued", stale: true }).key, "stale");
    assert.strictEqual(runState({ status: "queued", stale: false }).key, "queued");
});

test("any other conclusion is Other with the neutral tone, not Cancelled", () => {
    for (const conclusion of [ "skipped", "neutral", "action_required", null ]) {
        const state = runState({ status: "completed", conclusion });
        assert.deepStrictEqual([ state.key, state.label, state.tone ], [ "other", "Other", "neutral" ]);
    }
});

test("parseQuery and toQuery round trip every option", () => {
    const options = { repo: "a/b", result: "failure", serverId: 3, flag: "slow", job: { workflow: "CI", job: "build" }, sort: "duration", dir: "asc", page: 4 };
    assert.deepStrictEqual(parseQuery(toQuery(options)), options);
    assert.deepStrictEqual(toQuery(parseQuery({})), {});
});

test("parseQuery drops what it does not understand and takes the first of a repeated value", () => {
    const parsed = parseQuery({ repo: [ "a/b", "c/d" ], result: "bogus", server: "-2", flag: "x", sort: "nope", dir: "up", page: "0" });
    assert.deepStrictEqual(parsed, { repo: "a/b", result: null, serverId: null, flag: null, job: null, sort: "time", dir: "desc", page: 1 });
    // A job needs its repo and a job name
    assert.strictEqual(parseQuery({ workflow: "CI", job: "build" }).job, null);
});

test("a job whose workflow name is empty keeps its filter", () => {
    const query = { repo: "a/b", workflow: "", job: "build" };
    const parsed = parseQuery(query);
    assert.deepStrictEqual(parsed.job, { workflow: "", job: "build" });
    assert.deepStrictEqual(toQuery(parsed), query);
});

test("debounce runs once after the quiet period and can be cancelled", async () => {
    let calls = 0;
    const run = debounce(() => calls++, 10);
    run();
    run();
    run();
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.strictEqual(calls, 1);
    run();
    run.cancel();
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.strictEqual(calls, 1);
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

const TUE_0430_UTC = Date.UTC(2026, 11, 22, 4, 30) / 1000;

test("RUNNER_PAGES lists the six pages in order", () => {
    assert.deepStrictEqual(RUNNER_PAGES.map((p) => p.label), [ "Overview", "Runs", "Repos", "Workflows", "Capacity", "Machines" ]);
});

test("foldHours puts a busy hour in the viewer's local hour", () => {
    const folded = foldHours([ [ TUE_0430_UTC, 3360, 0 ] ], 330);
    assert.strictEqual(folded.grid.length, 7);
    assert.strictEqual(folded.grid[1].length, 24);
    assert.strictEqual(folded.grid[1][10], 3360);
    assert.deepStrictEqual(folded.peak, { day: 1, hour: 10, busySeconds: 3360 });
    assert.strictEqual(folded.waited[1][10], false);
});

test("foldHours moves the day when the offset crosses midnight", () => {
    const lateTue = Date.UTC(2026, 11, 22, 22, 0) / 1000;
    assert.strictEqual(foldHours([ [ lateTue, 100, 1 ] ], 120).grid[2][0], 100);
    assert.strictEqual(foldHours([ [ lateTue, 100, 1 ] ], 120).waited[2][0], true);
    const earlyMon = Date.UTC(2026, 11, 21, 1, 0) / 1000;
    assert.strictEqual(foldHours([ [ earlyMon, 50, 0 ] ], -180).grid[6][22], 50);
});

test("foldHours sums the weeks and has no peak when idle", () => {
    const week = 7 * 86400;
    const folded = foldHours([ [ TUE_0430_UTC, 1000, 0 ], [ TUE_0430_UTC + week, 500, 2 ] ], 0);
    assert.strictEqual(folded.grid[1][4], 1500);
    assert.strictEqual(folded.waited[1][4], true);
    assert.strictEqual(foldHours([ [ TUE_0430_UTC, 0, 0 ] ], 0).peak, null);
    assert.strictEqual(foldHours([], 0).peak, null);
});

test("attentionText for a slower job", () => {
    const text = attentionText({
        kind: "slower", repo: "acme/web", workflowName: "CI", jobName: "Build & test", value: 2.31,
        detail: { usualSeconds: 235, recentSeconds: 542, step: "Test", stepRatio: 8 },
    });
    assert.strictEqual(text.value, "2.3x");
    assert.strictEqual(text.tone, "pending");
    assert.strictEqual(text.to, "/runners/runs?repo=acme%2Fweb&workflow=CI&job=Build+%26+test");
    assert.strictEqual(text.detail[1].step, "Test");
    assert.strictEqual(text.detail[1].usual, "3m 55s");
});

test("attentionText for the other kinds", () => {
    const fails = attentionText({ kind: "fails", repo: "a/b", workflowName: "CI", jobName: "Test", value: 15.8, detail: { failed: 3, total: 19 } });
    assert.strictEqual(fails.value, "16%");
    assert.strictEqual(fails.to, "/runners/runs?repo=a%2Fb&workflow=CI&job=Test&result=failure");
    assert.deepStrictEqual(fails.detail, [ "{failed} of {total} runs failed", { failed: 3, total: 19 } ]);
    const memory = attentionText({ kind: "memory", repo: "a/b", workflowName: null, jobName: null, value: 5.9 * 1024 ** 3, detail: { count: 4 } });
    assert.strictEqual(memory.value, "5.9 GB");
    assert.strictEqual(memory.to, "/runners/runs?repo=a%2Fb&flag=heavy");
    const queue = attentionText({ kind: "queue", repo: null, workflowName: null, jobName: null, value: 430, detail: { count: 14, fromHour: 15, toHour: 16 } });
    assert.strictEqual(queue.value, "7m 10s");
    assert.strictEqual(queue.to, "/runners/runs?flag=waited");
    // The hours arrive on the viewer's clock and print as they are
    assert.strictEqual(queue.detail[1].from, "15:00");
    assert.strictEqual(queue.detail[1].to, "16:00");
});

test("percentText rounds for display only", () => {
    assert.strictEqual(percentText(15.8), "16%");
    assert.strictEqual(percentText(0.3), "<1%");
    assert.strictEqual(percentText(0), "0%");
    assert.strictEqual(percentText(null), "-");
});

test("foldHours lands a local-aligned bucket exactly on its local hour", () => {
    const tue0430 = foldHours([ [ Date.UTC(2026, 11, 22, 4, 30) / 1000, 3600, 0 ] ], 330);
    assert.deepStrictEqual(tue0430.peak, { day: 1, hour: 10, busySeconds: 3600 });
    const mon1830 = foldHours([ [ Date.UTC(2026, 11, 21, 18, 30) / 1000, 3600, 1 ] ], 330);
    assert.deepStrictEqual(mon1830.peak, { day: 1, hour: 0, busySeconds: 3600 });
    assert.strictEqual(mon1830.waited[1][0], true);
});
