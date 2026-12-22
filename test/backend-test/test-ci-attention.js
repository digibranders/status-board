const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const { attentionItems, getAttention } = require("../../server/ci/attention");
const { ciSocketHandler } = require("../../server/socket-handlers/ci-socket-handler");
const { mayCall } = require("../../server/team/gate");

const testDb = new TestDB("./data/test-ci-attention");
const nowSec = 1_800_000_000;
const DAY = 86400;
let seq = 0;

/**
 * A completed PublicRun like the ones toPublicRuns returns.
 * @param {object} o Overrides
 * @returns {object} Run
 */
function run(o = {}) {
    const {
        startedAt = nowSec - DAY,
        seconds = 100,
        conclusion = "success",
        waitSeconds = 0,
        memPeak = 1e9,
        memTotal = 8e9,
        ...rest
    } = o;
    return {
        id: ++seq,
        repo: "digibranders/app",
        workflowName: "CI",
        jobName: "build",
        status: "completed",
        conclusion,
        queuedAt: startedAt - waitSeconds,
        startedAt,
        completedAt: startedAt + seconds,
        waitSeconds,
        durationSeconds: seconds,
        memPeak,
        memTotal,
        heavy: memPeak >= 0.8 * memTotal,
        waited: waitSeconds > 120,
        ...rest,
    };
}

/**
 * @param {number} count How many runs
 * @param {number} seconds Duration of each
 * @param {number} firstStart Start of the first one, each next is 100 s later
 * @param {object} extra Overrides for every run
 * @returns {object[]} Runs
 */
function runs(count, seconds, firstStart, extra = {}) {
    return Array.from({ length: count }, (_, i) => run({ startedAt: firstStart + i * 100, seconds, ...extra }));
}

describe("attentionItems", () => {
    test("a job that went from 235 s to 542 s is slower with the unrounded ratio", () => {
        const history = [...runs(20, 235, nowSec - 5 * DAY), ...runs(4, 542, nowSec - DAY)];
        const items = attentionItems(history, nowSec);
        assert.strictEqual(items.length, 1);
        const [item] = items;
        assert.strictEqual(item.kind, "slower");
        assert.strictEqual(item.repo, "digibranders/app");
        assert.strictEqual(item.workflowName, "CI");
        assert.strictEqual(item.jobName, "build");
        assert.strictEqual(Math.round(item.value * 10) / 10, 2.3);
        assert.strictEqual(item.value, 542 / 235);
        assert.deepStrictEqual(item.detail, { usualSeconds: 235, recentSeconds: 542, step: null, stepRatio: null });
    });

    test("4 runs of 350 s against 235 s is under the factor and gives nothing", () => {
        assert.deepStrictEqual(attentionItems([...runs(20, 235, nowSec - 5 * DAY), ...runs(4, 350, nowSec - DAY)], nowSec), []);
    });

    test("slower needs the usual minimum of earlier runs and a newest run inside the week", () => {
        assert.deepStrictEqual(attentionItems([...runs(4, 235, nowSec - 5 * DAY), ...runs(4, 542, nowSec - DAY)], nowSec), []);
        const five = [...runs(5, 235, nowSec - 5 * DAY), ...runs(4, 542, nowSec - DAY)];
        assert.strictEqual(attentionItems(five, nowSec).length, 1);
        const old = [...runs(20, 235, nowSec - 20 * DAY), ...runs(4, 542, nowSec - 9 * DAY)];
        assert.deepStrictEqual(attentionItems(old, nowSec), []);
    });

    test("slower names the step whose median grew most", () => {
        const withSteps = (list, install, test_) => list.map((r) => ({ ...r, steps: [{ name: "install", seconds: install }, { name: "test", seconds: test_ }] }));
        const history = [
            ...withSteps(runs(20, 235, nowSec - 5 * DAY), 50, 100),
            ...withSteps(runs(4, 542, nowSec - DAY), 60, 400),
        ];
        const [item] = attentionItems(history, nowSec);
        assert.strictEqual(item.detail.step, "test");
        assert.strictEqual(item.detail.stepRatio, 4);
    });

    test("19 runs with 3 failures is a failing job at 16 percent; cancelled runs are not failures", () => {
        const history = [
            ...runs(16, 60, nowSec - 3 * DAY),
            ...runs(3, 60, nowSec - 2 * DAY, { conclusion: "failure" }),
        ];
        const [item] = attentionItems(history, nowSec);
        assert.strictEqual(item.kind, "fails");
        assert.strictEqual(Math.round(item.value), 16);
        assert.deepStrictEqual(item.detail, { failed: 3, total: 19 });

        const cancelled = [...runs(4, 60, nowSec - 3 * DAY), ...runs(5, 60, nowSec - 2 * DAY, { conclusion: "cancelled" })];
        assert.deepStrictEqual(attentionItems(cancelled, nowSec), []);
        const timedOut = [...runs(3, 60, nowSec - 3 * DAY), ...runs(2, 60, nowSec - 2 * DAY, { conclusion: "timed_out" })];
        assert.strictEqual(attentionItems(timedOut, nowSec)[0].detail.failed, 2);
    });

    test("5 runs with 1 failure, or a failure share under 10 percent, gives nothing", () => {
        assert.deepStrictEqual(attentionItems([...runs(4, 60, nowSec - 3 * DAY), ...runs(1, 60, nowSec - 2 * DAY, { conclusion: "failure" })], nowSec), []);
        // 2 failures in 30 runs is 6.7 percent
        assert.deepStrictEqual(attentionItems([...runs(28, 60, nowSec - 3 * DAY), ...runs(2, 60, nowSec - 2 * DAY, { conclusion: "failure" })], nowSec), []);
    });

    test("fails only counts runs from the last 7 days", () => {
        const old = [...runs(2, 60, nowSec - 9 * DAY, { conclusion: "failure" }), ...runs(3, 60, nowSec - 9 * DAY)];
        assert.deepStrictEqual(attentionItems(old, nowSec), []);
    });

    test("4 heavy runs in one repo give one memory item with the highest peak", () => {
        const heavy = [7e9, 6.5e9, 6.6e9, 6.9e9].map((memPeak, i) => run({ memPeak, startedAt: nowSec - DAY + i, jobName: `j${i}` }));
        const items = attentionItems([...heavy, run({ memPeak: 1e9 })], nowSec);
        assert.strictEqual(items.length, 1);
        assert.strictEqual(items[0].kind, "memory");
        assert.strictEqual(items[0].repo, "digibranders/app");
        assert.strictEqual(items[0].workflowName, null);
        assert.strictEqual(items[0].jobName, null);
        assert.strictEqual(items[0].value, 7e9);
        assert.deepStrictEqual(items[0].detail, { count: 4 });
    });

    test("memory is per repo", () => {
        const items = attentionItems(
            [run({ memPeak: 7e9, repo: "b/two" }), run({ memPeak: 7.5e9, repo: "a/one" }), run({ memPeak: 7.5e9, repo: "a/one" })],
            nowSec
        );
        assert.deepStrictEqual(items.map((i) => [i.repo, i.detail.count]), [["a/one", 2], ["b/two", 1]]);
    });

    test("5 waits over 120 s give a queue item for the busiest UTC hour; 4 give nothing", () => {
        const base = nowSec - (nowSec % DAY) - DAY; // midnight UTC yesterday
        const waits = [130, 300, 200, 150, 900].map((waitSeconds, i) =>
            run({ waitSeconds, startedAt: base + 14 * 3600 + 600 + i * 60 + waitSeconds, jobName: `j${i}` })
        );
        const [item] = attentionItems(waits, nowSec);
        assert.strictEqual(item.kind, "queue");
        assert.strictEqual(item.repo, null);
        assert.strictEqual(item.workflowName, null);
        assert.strictEqual(item.jobName, null);
        assert.strictEqual(item.value, 900);
        assert.deepStrictEqual(item.detail, { count: 5, fromHour: 14, toHour: 15 });
        assert.deepStrictEqual(attentionItems(waits.slice(0, 4), nowSec), []);
        // exactly 120 s is not a wait
        assert.deepStrictEqual(attentionItems([...waits.slice(0, 4), run({ waitSeconds: 120 })], nowSec), []);
    });

    test("queue hour ties go to the earlier hour and 23 wraps to 0", () => {
        const base = nowSec - (nowSec % DAY) - DAY;
        const at = (hour, i) => run({ waitSeconds: 200, startedAt: base + hour * 3600 + 500 + i, queuedAt: base + hour * 3600 + 300 + i });
        const [tie] = attentionItems([at(9, 0), at(9, 1), at(5, 2), at(5, 3), at(20, 4)], nowSec);
        assert.strictEqual(tie.detail.fromHour, 5);
        const [wrap] = attentionItems([0, 1, 2, 3, 4].map((i) => at(23, i)), nowSec);
        assert.deepStrictEqual([wrap.detail.fromHour, wrap.detail.toHour], [23, 0]);
    });

    test("the queue hour is on the viewer's clock: a wait queued at 10:10 UTC lands in 15:00 at offset 330", () => {
        const base = nowSec - (nowSec % DAY) - DAY;
        const waits = [0, 1, 2, 3, 4].map((i) => run({ waitSeconds: 200, startedAt: base + 10 * 3600 + 600 + 200 + i, queuedAt: base + 10 * 3600 + 600 + i }));
        const detailAt = (offset) => attentionItems(waits, nowSec, () => offset)[0].detail;
        assert.deepStrictEqual([detailAt(330).fromHour, detailAt(330).toHour], [15, 16]);
        assert.strictEqual(detailAt(0).fromHour, 10);
        // west of UTC the hour moves back and wraps past midnight
        assert.deepStrictEqual([detailAt(-660).fromHour, detailAt(-660).toHour], [23, 0]);
    });

    test("six qualifying jobs still return 5 items, in the kind order", () => {
        const failing = [1, 2, 3, 4, 5, 6].flatMap((n) => [
            ...runs(3, 60, nowSec - 3 * DAY, { jobName: `fail${n}` }),
            ...runs(2, 60, nowSec - 2 * DAY, { jobName: `fail${n}`, conclusion: "failure" }),
        ]);
        const slower = [...runs(20, 235, nowSec - 5 * DAY, { jobName: "slow" }), ...runs(4, 542, nowSec - DAY, { jobName: "slow" })];
        const items = attentionItems([...failing, ...slower], nowSec);
        assert.strictEqual(items.length, 5);
        assert.deepStrictEqual(items.map((i) => i.kind), ["slower", "fails", "fails", "fails", "fails"]);
        assert.deepStrictEqual(items.slice(1).map((i) => i.jobName), ["fail1", "fail2", "fail3", "fail4"]);
    });

    test("an empty week, or no runs at all, gives []", () => {
        assert.deepStrictEqual(attentionItems([], nowSec), []);
        assert.deepStrictEqual(attentionItems(runs(10, 60, nowSec - 20 * DAY, { conclusion: "failure" }), nowSec), []);
    });
});

/**
 * Create a minimal mock socket for testing ciSocketHandler.
 * @param {?string} userID Authenticated user ID
 * @returns {object} Mock socket with call(event, ...args)
 */
function makeSocket(userID) {
    const handlers = new Map();
    return {
        userID,
        session: userID ? { user: { id: userID } } : null,
        on(event, fn) {
            handlers.set(event, fn);
        },
        async call(event, ...args) {
            const fn = handlers.get(event);
            assert.ok(fn, `Handler for ${event} not registered`);
            return await new Promise((resolve) => {
                fn(...args, resolve);
            });
        },
    };
}

describe("getAttention and getCiAttention", () => {
    let serverId;

    before(async () => {
        await testDb.create();
        for (const id of ["alice", "bob"]) {
            await R.knex("better_auth_user").insert({
                id,
                name: id,
                email: `${id}@example.com`,
                emailVerified: false,
                createdAt: new Date(),
                updatedAt: new Date(),
            });
        }
        serverId = (await servers.createServer("alice", { name: "laptop", runner: true })).server.id;
        await servers.createServer("bob", { name: "bobs", runner: true });
        await R.knex("server").where({ id: serverId }).update({ runner_name: "digi-01" });
    });

    after(async () => {
        await testDb.destroy();
    });

    /**
     * @param {number} startedAt Start
     * @param {number} seconds Duration
     * @param {object} extra ci_run columns
     * @returns {Promise<void>}
     */
    async function addRun(startedAt, seconds, extra = {}) {
        await R.knex("ci_run").insert({
            server_id: serverId,
            job_id: ++seq,
            repo: "digibranders/app",
            workflow_name: "CI",
            job_name: "build",
            status: "completed",
            conclusion: "success",
            queued_at: startedAt,
            started_at: startedAt,
            completed_at: startedAt + seconds,
            ...extra,
        });
    }

    test("the loader reads the user's own runs with their steps and finds the slower job", async () => {
        const steps = (a, b) =>
            JSON.stringify([
                { name: "install", startedAt: 0, completedAt: a },
                { name: "test", startedAt: a, completedAt: a + b },
            ]);
        for (let i = 0; i < 20; i++) {
            await addRun(nowSec - 5 * DAY + i * 100, 235, { steps: steps(50, 100) });
        }
        for (let i = 0; i < 4; i++) {
            await addRun(nowSec - DAY + i * 100, 542, { steps: steps(60, 400) });
        }
        const items = await getAttention("alice", nowSec);
        assert.strictEqual(items.length, 1);
        assert.strictEqual(items[0].kind, "slower");
        assert.strictEqual(items[0].detail.step, "test");
        assert.strictEqual(items[0].detail.stepRatio, 4);
        assert.deepStrictEqual(await getAttention("bob", nowSec), []);
    });

    test("a busy job does not push a quiet one out", async () => {
        await R.knex("ci_run").del();
        for (let i = 0; i < 5; i++) {
            await addRun(nowSec - 6 * DAY + i * 100, 30, { job_name: "quiet", conclusion: "failure" });
        }
        for (let i = 0; i < 52; i++) {
            await R.knex("ci_run").insert(
                Array.from({ length: 100 }, (_, n) => ({
                    server_id: serverId,
                    job_id: ++seq,
                    repo: "digibranders/app",
                    workflow_name: "CI",
                    job_name: "busy",
                    status: "completed",
                    conclusion: "success",
                    started_at: nowSec - 5 * DAY + i * 1000 + n * 10,
                    completed_at: nowSec - 5 * DAY + i * 1000 + n * 10 + 5,
                }))
            );
        }
        assert.deepStrictEqual((await getAttention("alice", nowSec)).map((i) => [i.kind, i.jobName]), [["fails", "quiet"]]);
    });

    test("getAttention reads the viewer's time zone at the time of each wait", async () => {
        await R.knex("ci_run").del();
        // 10:10 UTC is 05:10 in New York in winter
        const now = Date.UTC(2026, 11, 20) / 1000;
        const queued = Date.UTC(2026, 11, 18, 10, 10) / 1000;
        for (let i = 0; i < 5; i++) {
            await addRun(queued + 200 + i, 30, { job_name: `q${i}`, queued_at: queued + i });
        }
        const [item] = await getAttention("alice", now, { timeZone: "America/New_York", offsetMinutes: 330 });
        assert.strictEqual(item.detail.fromHour, 5);
    });

    test("getAttention reads the viewer's offset and ignores one that is not an integer in range", async () => {
        await R.knex("ci_run").del();
        const now = Math.floor(Date.now() / 1000);
        const base = now - (now % DAY) - DAY;
        for (let i = 0; i < 5; i++) {
            await addRun(base + 10 * 3600 + 800 + i, 30, { job_name: `q${i}`, queued_at: base + 10 * 3600 + 600 + i });
        }
        assert.strictEqual((await getAttention("alice", now, { offsetMinutes: 330 }))[0].detail.fromHour, 15);
        assert.strictEqual((await getAttention("alice", now, { offsetMinutes: "330" }))[0].detail.fromHour, 10);
        assert.strictEqual((await getAttention("alice", now))[0].detail.fromHour, 10);
    });

    test("the socket event answers items and bob sees none of alice's data", async () => {
        await R.knex("ci_run").del();
        const now = Math.floor(Date.now() / 1000);
        for (let i = 0; i < 5; i++) {
            await addRun(now - 3600 + i * 10, 30, { job_name: "flaky", conclusion: i < 3 ? "failure" : "success" });
        }
        const alice = makeSocket("alice");
        ciSocketHandler(alice);
        const answer = await alice.call("getCiAttention");
        assert.strictEqual(answer.ok, true);
        assert.ok(Array.isArray(answer.items));
        assert.strictEqual(answer.items[0].kind, "fails");
        assert.strictEqual(answer.items[0].jobName, "flaky");

        const bob = makeSocket("bob");
        ciSocketHandler(bob);
        const bobs = await bob.call("getCiAttention");
        assert.strictEqual(bobs.ok, true);
        assert.deepStrictEqual(bobs.items, []);

        const anon = makeSocket(null);
        ciSocketHandler(anon);
        assert.strictEqual((await anon.call("getCiAttention")).ok, false);
    });

    test("the gate lets viewers read it and refuses brand-limited people", async () => {
        const viewer = { role: "viewer", ownerId: "alice", brands: null };
        assert.strictEqual(await mayCall({ ...viewer }, "getCiAttention", []), true);
        assert.strictEqual(await mayCall({ ...viewer, brands: ["Acme"] }, "getCiAttention", []), false);
    });
});
