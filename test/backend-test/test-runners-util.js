const { test } = require("node:test");
const assert = require("node:assert");

const { eventLabel, markMatches, MAX_MATCHES, mergeSteps, searchLog, stepState, runState, slowRatio, avgCores, memShare, webhookUrl, lanePosition, progressPercent, runDuration, foldHours, attentionText, RUNNER_PAGES, percentText, parseQuery, toQuery, debounce,
    SLOW_FACTOR, localMidnight, dayLabel, clockText, dayTicks, labelEvery, barCountVisible, perDay, failedFromDays,
    pointKind, timeShare, niceMax, barPercent, growthBar, repoTo, workflowTo, busyText, firstString,
    axisGutter, plotX, barLayout, countScale, pluralKey, markStep, usualShown, axisTop } = require("../../src/util-runners");
const { zoneOffset } = require("../../src/util-zone");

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
    const options = { repo: "a/b", result: "failure", serverId: 3, flag: "slow", job: { workflow: "CI", job: "build" }, sort: "duration", dir: "asc", page: 4, view: "jobs" };
    assert.deepStrictEqual(parseQuery(toQuery(options)), options);
    const runs = { ...options, flag: null, job: null, sort: "time", dir: "desc", view: "runs" };
    assert.deepStrictEqual(parseQuery(toQuery(runs)), runs);
    assert.deepStrictEqual(parseQuery(toQuery({ ...runs, view: "jobs" })), { ...runs, view: "jobs" });
    assert.deepStrictEqual(toQuery(parseQuery({})), {});
});

test("parseQuery drops what it does not understand and takes the first of a repeated value", () => {
    const parsed = parseQuery({ repo: [ "a/b", "c/d" ], result: "bogus", server: "-2", flag: "x", sort: "nope", dir: "up", page: "0" });
    assert.deepStrictEqual(parsed, { repo: "a/b", result: null, serverId: null, flag: null, job: null, sort: "time", dir: "desc", page: 1, view: "runs" });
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

const DAY = 86400;
// Wednesday 16 December 2026, 12:00 UTC
const WED_NOON = Date.UTC(2026, 11, 16, 12) / 1000;

test("localMidnight finds the start of the viewer's day", () => {
    assert.strictEqual(localMidnight(WED_NOON, 0), Date.UTC(2026, 11, 16) / 1000);
    // 20:00 UTC is 01:30 the next day in IST, whose midnight is 18:30 UTC
    assert.strictEqual(localMidnight(Date.UTC(2026, 11, 16, 20) / 1000, 330), Date.UTC(2026, 11, 16, 18, 30) / 1000);
    assert.strictEqual(localMidnight(Date.UTC(2026, 11, 16, 2) / 1000, -480), Date.UTC(2026, 11, 15, 8) / 1000);
});

test("dayLabel and clockText read the viewer's wall clock", () => {
    assert.strictEqual(dayLabel(WED_NOON, 0, "en-US"), "Wed 16");
    assert.strictEqual(dayLabel(Date.UTC(2026, 11, 16, 20) / 1000, 330, "en-US"), "Thu 17");
    assert.strictEqual(clockText(Date.UTC(2026, 11, 16, 20, 5) / 1000, 330), "01:35");
    assert.strictEqual(clockText(WED_NOON, 0), "12:00");
    // A bad locale falls back instead of throwing
    assert.strictEqual(dayLabel(WED_NOON, 0, "not a locale"), "Wed 16");
});

test("dayTicks gives one tick per local day, the first for the partial day the window starts in", () => {
    const ticks = dayTicks(WED_NOON, WED_NOON + 7 * DAY, 0, 8, "en-US");
    assert.strictEqual(ticks.length, 8);
    assert.deepStrictEqual(ticks.map((t) => t.label), [ "Wed 16", "Thu 17", "Fri 18", "Sat 19", "Sun 20", "Mon 21", "Tue 22", "Wed 23" ]);
    assert.strictEqual(ticks[0].pos, 0);
    assert.strictEqual(ticks[1].pos, (12 / 168) * 100);
    // The label of a day sits in the middle of the part of the day inside the window
    assert.strictEqual(ticks[0].mid, (6 / 168) * 100);
    assert.strictEqual(ticks[1].mid, (24 / 168) * 100);
    // The last day is cut at the end of the window
    assert.strictEqual(ticks[7].mid, ((7 * 24 - 12 + 6) / 168) * 100);
});

test("dayTicks leaves out ticks so a long window never has more labels than it can hold", () => {
    for (const days of [ 30, 90 ]) {
        const ticks = dayTicks(WED_NOON, WED_NOON + days * DAY, 0, 8, "en-US");
        assert.ok(ticks.length <= 8 && ticks.length >= 4, `${days} days gave ${ticks.length}`);
        assert.strictEqual(ticks[0].label, "Wed 16");
    }
    assert.deepStrictEqual(dayTicks(5, 5, 0, 8), []);
});

test("labelEvery names every bar of a short range and fewer of a long one", () => {
    assert.strictEqual(labelEvery(7), 1);
    assert.strictEqual(labelEvery(8), 1);
    assert.strictEqual(labelEvery(30), 4);
    assert.strictEqual(labelEvery(31), 4);
});

test("barCountVisible prints every count on a short range and only failed days on a long one", () => {
    assert.strictEqual(barCountVisible(8, 0), true);
    assert.strictEqual(barCountVisible(31, 0), false);
    assert.strictEqual(barCountVisible(31, 2), true);
});

test("perDay rounds runs over days and stays quiet below one a day", () => {
    assert.strictEqual(perDay(41, 7), 6);
    assert.strictEqual(perDay(24, 7), 3);
    assert.strictEqual(perDay(3, 7), null);
    assert.strictEqual(perDay(0, 7), null);
    assert.strictEqual(perDay(5, 0), null);
    assert.strictEqual(perDay(null, 7), null);
});

test("failed counts come from the day buckets", () => {
    assert.strictEqual(failedFromDays([ [ 1, 7, 0 ], [ 2, 8, 1 ], [ 3, 9, 2 ] ]), 3);
    assert.strictEqual(failedFromDays([]), 0);
});

test("pointKind: a failed run is failed even when it was also slow", () => {
    assert.strictEqual(pointKind({ conclusion: "failure", slow: true }), "failed");
    assert.strictEqual(pointKind({ conclusion: "timed_out", slow: false }), "failed");
    assert.strictEqual(pointKind({ conclusion: "success", slow: true }), "slow");
    assert.strictEqual(pointKind({ conclusion: "success", slow: false }), "passed");
    assert.strictEqual(pointKind({ conclusion: "cancelled", slow: false }), "passed");
    assert.strictEqual(pointKind({ conclusion: null, slow: false }), "passed");
});

test("timeShare places a time on the axis in percent and holds it inside", () => {
    assert.strictEqual(timeShare(150, 100, 200), 50);
    assert.strictEqual(timeShare(50, 100, 200), 0);
    assert.strictEqual(timeShare(250, 100, 200), 100);
    assert.strictEqual(timeShare(150, 100, 100), 0);
});

test("niceMax rounds the tallest duration up to an axis end", () => {
    assert.strictEqual(niceMax(538), 600);
    assert.strictEqual(niceMax(600), 600);
    assert.strictEqual(niceMax(601), 900);
    assert.strictEqual(niceMax(0), 60);
    assert.strictEqual(niceMax(null), 60);
    assert.strictEqual(niceMax(100000), 2 * DAY);
});

test("barPercent scales against the largest value and says null for a missing one", () => {
    assert.strictEqual(barPercent(5, 10), 50);
    assert.strictEqual(barPercent(20, 10), 100);
    assert.strictEqual(barPercent(0, 10), 0);
    assert.strictEqual(barPercent(null, 10), null);
    assert.strictEqual(barPercent(5, 0), null);
});

test("growthBar fills a short bar for a small change and caps a big one", () => {
    assert.strictEqual(growthBar(8), 100);
    assert.strictEqual(growthBar(20), 100);
    assert.strictEqual(growthBar(4), 50);
    assert.strictEqual(growthBar(0.01), 2);
    assert.strictEqual(SLOW_FACTOR, 1.5);
});

test("dayLabel and dayTicks add the short month for a long range", () => {
    assert.strictEqual(dayLabel(WED_NOON, 0, "en-US", true), "16 Dec");
    assert.strictEqual(dayLabel(Date.UTC(2026, 11, 16, 20) / 1000, 330, "en-US", true), "17 Dec");
    const ticks = dayTicks(WED_NOON, WED_NOON + 30 * DAY, 0, 8, "en-US", true);
    assert.strictEqual(ticks[0].label, "16 Dec");
    assert.strictEqual(ticks[1].label, "20 Dec");
    // The short range keeps the weekday form
    assert.strictEqual(dayTicks(WED_NOON, WED_NOON + 7 * DAY, 0, 8, "en-US")[1].label, "Thu 17");
});

test("axisGutter is wide enough for the longest label of the scale", () => {
    // 12 px mono text is 7.2 px a character, plus room on both sides
    assert.strictEqual(axisGutter([ "0s", "5m 00s", "10m 00s" ], 12), Math.ceil(7 * 7.2) + 14);
    assert.ok(axisGutter([ "1h 30m" ], 12) >= 6 * 7.2);
    assert.strictEqual(axisGutter([], 12), 14);
});

test("plotX maps a percent into the plot area in pixels", () => {
    assert.strictEqual(plotX(0, 50, 250), 50);
    assert.strictEqual(plotX(50, 50, 250), 150);
    assert.strictEqual(plotX(100, 50, 250), 250);
});

test("barLayout centres each bar in its slot and caps the bar width", () => {
    const first = barLayout(0, 4, 0, 400, 56);
    assert.deepStrictEqual(first, { x: (100 - 56) / 2, width: 56 });
    const narrow = barLayout(1, 40, 0, 400, 56);
    assert.strictEqual(narrow.width, 10 * 0.64);
    assert.strictEqual(narrow.x, 10 + (10 - 6.4) / 2);
    assert.deepStrictEqual(barLayout(0, 0, 0, 400, 56), { x: 0, width: 0 });
});

test("countScale gives whole-number ticks", () => {
    for (const most of [ 0, 1, 2, 5, 7, 9, 13, 41 ]) {
        const { max, ticks } = countScale(most);
        assert.ok(max >= most && max >= 4);
        assert.ok(ticks.every((t) => Number.isInteger(t)), `most ${most} gave ${ticks}`);
        assert.deepStrictEqual(ticks, [ 0, max / 2, max ]);
    }
    assert.strictEqual(countScale(9).max, 12);
});

test("pluralKey picks the singular key for exactly one", () => {
    assert.strictEqual(pluralKey(1, "one", "many"), "one");
    assert.strictEqual(pluralKey(0, "one", "many"), "many");
    assert.strictEqual(pluralKey(2, "one", "many"), "many");
});

test("markStep moves the roving focus one run, to the ends, and never past them", () => {
    assert.strictEqual(markStep(5, 2, "ArrowLeft"), 1);
    assert.strictEqual(markStep(5, 2, "ArrowRight"), 3);
    assert.strictEqual(markStep(5, 0, "ArrowLeft"), 0);
    assert.strictEqual(markStep(5, 4, "ArrowRight"), 4);
    assert.strictEqual(markStep(5, 2, "Home"), 0);
    assert.strictEqual(markStep(5, 2, "End"), 4);
    assert.strictEqual(markStep(5, 2, "ArrowUp"), 2);
    assert.strictEqual(markStep(1, 0, "ArrowRight"), 0);
});

test("markStep has nothing to move to in an empty list and clamps a stale index", () => {
    assert.strictEqual(markStep(0, 0, "End"), -1);
    assert.strictEqual(markStep(0, -1, "ArrowRight"), -1);
    assert.strictEqual(markStep(3, 9, "ArrowLeft"), 1);
    assert.strictEqual(markStep(3, -1, "ArrowRight"), 1);
});

test("usualShown prefers the baseline of the slower sentence", () => {
    assert.strictEqual(usualShown(540, { value: 2.3, detail: { usualSeconds: 235 } }), 235);
    assert.strictEqual(usualShown(540, null), 540);
    assert.strictEqual(usualShown(null, null), null);
    assert.strictEqual(usualShown(540, undefined), 540);
});

test("axisTop keeps a normal spread, caps one huge run at 4 times the usual, and falls back without a usual", () => {
    assert.strictEqual(axisTop(538, 235), niceMax(538));
    assert.strictEqual(axisTop(900, 240), 900);
    assert.strictEqual(axisTop(6 * 3600, 240), 1200);
    assert.strictEqual(axisTop(6 * 3600, null), niceMax(6 * 3600));
    assert.strictEqual(axisTop(6 * 3600, 0), niceMax(6 * 3600));
    // The usual line always fits under the top
    assert.ok(axisTop(100, 235) >= 235);
});

test("the time helpers follow a clock change inside the window", () => {
    const newYork = zoneOffset("America/New_York");
    // Clocks go back on 1 Nov 2026, so that day has 25 hours
    const from = Date.UTC(2026, 9, 31, 16) / 1000;
    const ticks = dayTicks(from, from + 3 * DAY, newYork, 8, "en-US");
    assert.deepStrictEqual(ticks.map((t) => t.label), [ "Sat 31", "Sun 1", "Mon 2", "Tue 3" ]);
    assert.strictEqual(ticks[1].ts, Date.UTC(2026, 10, 1, 4) / 1000);
    assert.strictEqual(ticks[2].ts, Date.UTC(2026, 10, 2, 5) / 1000);
    assert.strictEqual(clockText(from, newYork), "12:00");
    assert.strictEqual(clockText(from + 2 * DAY, newYork), "11:00");
    assert.strictEqual(localMidnight(from + 2 * DAY, newYork), ticks[2].ts);
    // Monday 11:00 in winter time
    assert.strictEqual(foldHours([ [ from + 2 * DAY, 60, 0 ] ], newYork).grid[0][11], 60);
});

test("parseQuery takes only whole numbers for the machine and the page", () => {
    for (const bad of [ "30abc", "1.5", "1e3", " 3", "", "99999999999999999999" ]) {
        const parsed = parseQuery({ server: bad, page: bad });
        assert.deepStrictEqual([ parsed.serverId, parsed.page ], [ null, 1 ], JSON.stringify(bad));
    }
});

test("firstString reads the first of a repeated value", () => {
    assert.strictEqual(firstString([ "a", "b" ]), "a");
    assert.strictEqual(firstString(undefined), null);
});

test("links to a repo and to a job keep names with special characters", () => {
    assert.strictEqual(repoTo("a/b c#d"), "/runners/repos/a/b%20c%23d");
    assert.deepStrictEqual(workflowTo({ repo: "a/b", workflowName: "", jobName: "build", runs: 3 }), {
        path: "/runners/workflows/view",
        query: { repo: "a/b", workflow: "", job: "build" },
    });
});

test("busyText words one machine, several machines and a long range", () => {
    assert.deepStrictEqual(busyText(3360, 7, 1), [ "busy {min} of 60 min", { min: 56 } ]);
    assert.deepStrictEqual(busyText(3360, 7, 2), [ "busy {min} of 60 min on average per machine", { min: 56 } ]);
    assert.deepStrictEqual(busyText(6000, 30, 1), [ "busy {min} min in total over the weeks shown", { min: 100 } ]);
    assert.deepStrictEqual(busyText(6000, 30, 2), [ "busy {min} min per machine in total over the weeks shown", { min: 100 } ]);
});

test("links about single jobs open the jobs view", () => {
    for (const query of [{ flag: "waited" }, { repo: "a/b", workflow: "CI", job: "build" }, { sort: "mem" }, { dir: "asc" }, { view: "jobs" }]) {
        assert.strictEqual(parseQuery(query).view, "jobs", JSON.stringify(query));
    }
    assert.strictEqual(parseQuery({ repo: "a/b", result: "failure", page: "2" }).view, "runs");
});

test("mergeSteps takes GitHub's steps and keeps the usual times", () => {
    const stored = [{ number: 2, name: "Test", conclusion: "success", seconds: 9, usualSeconds: 4, slow: true }];
    assert.deepStrictEqual(mergeSteps(stored, [], 100), [{ ...stored[0], status: "completed" }]);
    const live = [
        { number: 1, name: "Set up", status: "completed", conclusion: "success", startedAt: 10, completedAt: 12 },
        { number: 2, name: "Test", status: "in_progress", conclusion: null, startedAt: 12, completedAt: null },
        { number: 3, name: "Build", status: "pending", conclusion: null, startedAt: null, completedAt: null },
    ];
    assert.deepStrictEqual(mergeSteps(stored, live, 40).map((s) => [ s.seconds, s.usualSeconds, s.slow ]), [[ 2, null, false ], [ 28, 4, true ], [ null, null, false ]]);
});

test("stepState tells running, waiting and skipped steps apart", () => {
    assert.strictEqual(stepState({ status: "in_progress" }).label, "Running");
    assert.strictEqual(stepState({ status: "pending" }).label, "Waiting");
    assert.strictEqual(stepState({ status: "completed", conclusion: "skipped" }).label, "Skipped");
    assert.strictEqual(stepState({ status: "completed", conclusion: "failure" }).tone, "down");
});

test("eventLabel names the common events and never invents one", () => {
    assert.deepStrictEqual([ "push", "merge_group", null ].map(eventLabel), [ "Push", "merge group", "" ]);
});

test("searchLog finds lines in every step and caps what it returns", () => {
    const steps = [
        { number: 1, lines: [{ n: 1, text: "Error: no" }, { n: 2, text: "fine" }] },
        { number: 2, lines: [{ n: 1, text: "fine" }] },
        { number: 3, lines: Array.from({ length: MAX_MATCHES + 5 }, (_, i) => ({ n: i + 1, text: "an ERROR" })) },
    ];
    const found = searchLog(steps, " error ");
    assert.deepStrictEqual([ ...found.keys() ], [ 1, 3 ]);
    assert.deepStrictEqual([ found.get(3).count, found.get(3).lines.length ], [ MAX_MATCHES + 5, MAX_MATCHES ]);
    assert.strictEqual(searchLog(steps, "  ").size, 0);
});

test("markMatches keeps the line whole", () => {
    assert.deepStrictEqual(markMatches("npm ERR! err", "err"), [
        { text: "npm ", hit: false },
        { text: "ERR", hit: true },
        { text: "! ", hit: false },
        { text: "err", hit: true },
    ]);
    assert.deepStrictEqual(markMatches("\u0130 err", "err"), [{ text: "\u0130 err", hit: false }]);
    assert.deepStrictEqual(markMatches("(a+b)", "(a+"), [{ text: "(a+", hit: true }, { text: "b)", hit: false }]);
});
