const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const { getRepo, getRepos, getWorkflow, getWorkflows, getCapacity } = require("../../server/ci/aggregates");
const { getAttention } = require("../../server/ci/attention");
const { USUAL_WINDOW } = require("../../server/ci/constants");

const testDb = new TestDB("./data/test-ci-aggregates");
const HOUR = 3600;
const DAY = 86400;
// 1_800_000_000 is on the hour (500000 hours), so this is half past the hour.
const hourStart = 1_800_000_000;
const nowSec = hourStart + 1800;
let seq = 0;

describe("repo, workflow and capacity aggregates", () => {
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
    });

    after(async () => {
        await testDb.destroy();
    });

    beforeEach(async () => {
        await R.knex("ci_run").del();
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

    describe("getRepos", () => {
        test("two repos with 300 s and 100 s get shares 75 and 25, biggest first", async () => {
            await addRun(nowSec - DAY, 100, { repo: "digibranders/small" });
            await addRun(nowSec - DAY, 300, { repo: "digibranders/big" });
            const answer = await getRepos("alice", { days: 7 }, nowSec);
            assert.strictEqual(answer.totalSeconds, 400);
            assert.strictEqual(answer.totalRuns, 2);
            assert.deepStrictEqual(
                answer.repos.map((r) => [r.repo, r.seconds, r.share, r.runs]),
                [
                    ["digibranders/big", 300, 75, 1],
                    ["digibranders/small", 100, 25, 1],
                ]
            );
        });

        test("equal seconds sort by repo name", async () => {
            await addRun(nowSec - DAY, 100, { repo: "b/two" });
            await addRun(nowSec - DAY, 100, { repo: "a/one" });
            const { repos } = await getRepos("alice", {}, nowSec);
            assert.deepStrictEqual(
                repos.map((r) => r.repo),
                ["a/one", "b/two"]
            );
        });

        test("usualSeconds is null under 5 successes and the median of the latest USUAL_WINDOW after that", async () => {
            for (let i = 0; i < 4; i++) {
                await addRun(nowSec - 3 * DAY + i * 100, 50);
            }
            assert.strictEqual((await getRepos("alice", {}, nowSec)).repos[0].usualSeconds, null);

            await R.knex("ci_run").del();
            // Two old runs of 1000 s fall outside the latest USUAL_WINDOW successes.
            await addRun(nowSec - 5 * DAY, 1000);
            await addRun(nowSec - 5 * DAY + 100, 1000);
            for (let i = 0; i < USUAL_WINDOW; i++) {
                await addRun(nowSec - 3 * DAY + i * 100, 50);
            }
            assert.strictEqual((await getRepos("alice", {}, nowSec)).repos[0].usualSeconds, 50);
        });

        test("failedShare counts failure and timed_out, keeps cancelled runs in the total, and heavy and memPeak come along", async () => {
            const base = nowSec - DAY;
            await addRun(base, 10, { conclusion: "failure", mem_peak: 9e9, mem_total: 10e9 });
            await addRun(base + 100, 10, { conclusion: "timed_out", mem_peak: 2e9, mem_total: 10e9 });
            await addRun(base + 200, 10, { conclusion: "cancelled" });
            await addRun(base + 300, 10, { conclusion: "success" });
            const [repo] = (await getRepos("alice", {}, nowSec)).repos;
            assert.strictEqual(repo.runs, 4);
            assert.strictEqual(repo.failedShare, 50);
            assert.strictEqual(repo.memPeak, 9e9);
            assert.strictEqual(repo.heavy, 1);
        });

        test("memPeak is null when no run has one", async () => {
            await addRun(nowSec - DAY, 10);
            assert.strictEqual((await getRepos("alice", {}, nowSec)).repos[0].memPeak, null);
        });

        test("days 7 leaves out an older run, days 30 keeps it, and any other days means 7", async () => {
            await addRun(nowSec - DAY, 100);
            await addRun(nowSec - 10 * DAY, 200);
            assert.strictEqual((await getRepos("alice", { days: 7 }, nowSec)).totalSeconds, 100);
            assert.strictEqual((await getRepos("alice", { days: 30 }, nowSec)).totalSeconds, 300);
            for (const days of [14, 0, -7, "30", null, undefined, NaN]) {
                assert.strictEqual((await getRepos("alice", { days }, nowSec)).totalSeconds, 100, String(days));
            }
            assert.strictEqual((await getRepos("alice", undefined, nowSec)).totalSeconds, 100);
        });

        test("running, queued and stale runs are left out", async () => {
            await addRun(nowSec - DAY, 100);
            await addRun(nowSec - 60, 0, { status: "in_progress", conclusion: null, completed_at: null });
            await addRun(nowSec - 2 * DAY, 0, { status: "in_progress", conclusion: null, completed_at: null });
            await addRun(nowSec - 30, 0, { status: "queued", conclusion: null, started_at: null, completed_at: null });
            const answer = await getRepos("alice", {}, nowSec);
            assert.strictEqual(answer.totalRuns, 1);
            assert.strictEqual(answer.totalSeconds, 100);
        });

        test("a user with no runs gets zeros and an empty list, and bob sees none of alice's", async () => {
            await addRun(nowSec - DAY, 100);
            assert.deepStrictEqual(await getRepos("bob", {}, nowSec), { totalSeconds: 0, totalRuns: 0, repos: [] });
        });

        test("share is 0 when the total is 0", async () => {
            await addRun(nowSec - DAY, 0);
            const answer = await getRepos("alice", {}, nowSec);
            assert.strictEqual(answer.repos[0].share, 0);
        });
    });

    describe("getWorkflows", () => {
        test("one entry per job with runs, worst, failed share and a trend oldest first", async () => {
            const durations = [10, 40, 20, 30];
            for (const [i, seconds] of durations.entries()) {
                await addRun(nowSec - 2 * DAY + i * 100, seconds, { conclusion: i === 3 ? "failure" : "success" });
            }
            const { jobs } = await getWorkflows("alice", { days: 7 }, nowSec);
            assert.strictEqual(jobs.length, 1);
            const [job] = jobs;
            assert.strictEqual(job.repo, "digibranders/app");
            assert.strictEqual(job.workflowName, "CI");
            assert.strictEqual(job.jobName, "build");
            assert.strictEqual(job.runs, 4);
            assert.strictEqual(job.worstSeconds, 40);
            assert.strictEqual(job.failedShare, 25);
            assert.strictEqual(job.usualSeconds, null);
            assert.deepStrictEqual(job.trend, durations);
        });

        test("the trend keeps the last 20 runs and usualSeconds comes from successes", async () => {
            for (let i = 0; i < 25; i++) {
                await addRun(nowSec - 3 * DAY + i * 100, i + 1);
            }
            const [job] = (await getWorkflows("alice", {}, nowSec)).jobs;
            assert.strictEqual(job.runs, 25);
            assert.deepStrictEqual(
                job.trend,
                Array.from({ length: 20 }, (_, i) => i + 6)
            );
            assert.strictEqual(job.usualSeconds, 15.5);
        });

        test("a job with 6 old successes and 1 inside the range has a usual, as on its run page", async () => {
            for (let i = 0; i < 6; i++) {
                await addRun(nowSec - 20 * DAY + i * 100, 100);
            }
            await addRun(nowSec - DAY, 100);
            const [job] = (await getWorkflows("alice", { days: 7 }, nowSec)).jobs;
            assert.strictEqual(job.runs, 1);
            assert.strictEqual(job.usualSeconds, 100);
            // The range toggle does not change it
            assert.strictEqual((await getWorkflows("alice", { days: 30 }, nowSec)).jobs[0].usualSeconds, 100);
        });

        test("a job with fewer than 5 successes of any age has no usual", async () => {
            for (let i = 0; i < 4; i++) {
                await addRun(nowSec - 20 * DAY + i * 100, 100);
            }
            await addRun(nowSec - DAY, 100, { conclusion: "failure" });
            assert.strictEqual((await getWorkflows("alice", { days: 7 }, nowSec)).jobs[0].usualSeconds, null);
        });

        test("a job counts its heavy runs", async () => {
            await addRun(nowSec - DAY, 10, { mem_peak: 9e9, mem_total: 10e9 });
            await addRun(nowSec - DAY + 100, 10, { mem_peak: 2e9, mem_total: 10e9 });
            assert.strictEqual((await getWorkflows("alice", {}, nowSec)).jobs[0].heavy, 1);
        });

        test("jobs sort by repo, then workflow, then job name; memPeak is the highest", async () => {
            const at = nowSec - DAY;
            await addRun(at, 10, { repo: "b/x", job_name: "a" });
            await addRun(at, 10, { repo: "a/x", workflow_name: "Deploy", job_name: "z" });
            await addRun(at, 10, { repo: "a/x", workflow_name: "CI", job_name: "z", mem_peak: 5 });
            await addRun(at + 1, 10, { repo: "a/x", workflow_name: "CI", job_name: "z", mem_peak: 7 });
            await addRun(at, 10, { repo: "a/x", workflow_name: "CI", job_name: "a" });
            const { jobs } = await getWorkflows("alice", {}, nowSec);
            assert.deepStrictEqual(
                jobs.map((j) => [j.repo, j.workflowName, j.jobName]),
                [
                    ["a/x", "CI", "a"],
                    ["a/x", "CI", "z"],
                    ["a/x", "Deploy", "z"],
                    ["b/x", "CI", "a"],
                ]
            );
            assert.strictEqual(jobs[1].memPeak, 7);
        });

        test("days applies, running runs are left out, and bob gets an empty list", async () => {
            await addRun(nowSec - 10 * DAY, 10);
            await addRun(nowSec - 60, 0, { status: "in_progress", conclusion: null, completed_at: null });
            assert.deepStrictEqual((await getWorkflows("alice", { days: 7 }, nowSec)).jobs, []);
            assert.strictEqual((await getWorkflows("alice", { days: 30 }, nowSec)).jobs.length, 1);
            assert.deepStrictEqual(await getWorkflows("bob", { days: 30 }, nowSec), { jobs: [] });
        });
    });

    describe("getCapacity", () => {
        const zeros = (answer) => answer.hours.every(([, busy, waited]) => busy === 0 && waited === 0);

        test("hours has days * 24 entries on the hour, oldest first, the last one holding now", async () => {
            for (const [days, count] of [
                [7, 168],
                [30, 720],
                [3, 168],
            ]) {
                const answer = await getCapacity("alice", { days }, nowSec);
                assert.strictEqual(answer.hours.length, count);
                assert.strictEqual(answer.windowSeconds, count * HOUR);
                assert.strictEqual(answer.hours.at(-1)[0], hourStart);
                assert.strictEqual(answer.hours[0][0], hourStart - (count - 1) * HOUR);
                assert.ok(answer.hours.every(([ts], i) => i === 0 || ts - answer.hours[i - 1][0] === HOUR));
            }
        });

        test("a run from 09:50 to 10:20 puts 600 s in the 09:00 hour and 1200 s in the 10:00 hour", async () => {
            const nine = hourStart - 5 * HOUR;
            await addRun(nine + 50 * 60, 30 * 60);
            const answer = await getCapacity("alice", { days: 7 }, nowSec);
            const byHour = new Map(answer.hours.map(([ts, busy]) => [ts, busy]));
            assert.strictEqual(byHour.get(nine), 600);
            assert.strictEqual(byHour.get(nine + HOUR), 1200);
            assert.strictEqual(answer.busySeconds, 1800);
            assert.strictEqual(answer.totalRuns, 1);
        });

        test("only waits over 120 s count, in the hour that holds queuedAt, and the longest wait is reported", async () => {
            const at = hourStart - 3 * HOUR;
            await addRun(at + 600, 10, { queued_at: at + 600 - 121 }); // waited, queued in the hour
            await addRun(at + 700, 10, { queued_at: at + 700 - 120 }); // exactly 120 s: not waited
            await addRun(at + 10, 10, { queued_at: at - 500 }); // queued in the previous hour
            const answer = await getCapacity("alice", { days: 7 }, nowSec);
            const waited = new Map(answer.hours.map(([ts, , w]) => [ts, w]));
            assert.strictEqual(waited.get(at), 1);
            assert.strictEqual(waited.get(at - HOUR), 1);
            assert.strictEqual(answer.waitedCount, 2);
            assert.strictEqual(answer.longestWaitSeconds, 510);
            assert.strictEqual(answer.totalRuns, 3);
        });

        test("a still-running run is busy until now, and a stale one counts nothing", async () => {
            await addRun(hourStart + 600, 0, { status: "in_progress", conclusion: null, completed_at: null });
            await addRun(nowSec - 2 * DAY, 0, { status: "in_progress", conclusion: null, completed_at: null });
            const answer = await getCapacity("alice", {}, nowSec);
            assert.strictEqual(answer.busySeconds, 1200);
            assert.strictEqual(answer.hours.at(-1)[1], 1200);
            assert.strictEqual(answer.totalRuns, 1);
        });

        test("a run that starts before the window and ends inside it counts only the part inside", async () => {
            const windowStart = hourStart - (168 - 1) * HOUR;
            await addRun(windowStart - 600, 1000);
            const answer = await getCapacity("alice", { days: 7 }, nowSec);
            assert.strictEqual(answer.busySeconds, 400);
            assert.strictEqual(answer.hours[0][1], 400);
            assert.strictEqual(answer.totalRuns, 0);
        });

        test("a run outside the window counts nothing", async () => {
            await addRun(nowSec - 20 * DAY, 100);
            const answer = await getCapacity("alice", { days: 7 }, nowSec);
            assert.strictEqual(answer.busySeconds, 0);
            assert.strictEqual(answer.totalRuns, 0);
        });

        test("with offsetMinutes 330 the buckets are local clock hours, on the half hour in UTC", async () => {
            const half = hourStart - 5 * HOUR + 1800; // 04:30 UTC-style: half past an hour
            await addRun(half, HOUR);
            const answer = await getCapacity("alice", { days: 7, offsetMinutes: 330 }, nowSec);
            assert.strictEqual(answer.hours.length, 168);
            assert.ok(answer.hours.every(([ts]) => ts % HOUR === 1800));
            assert.ok(answer.hours.every(([ts], i) => i === 0 || ts - answer.hours[i - 1][0] === HOUR));
            const byHour = new Map(answer.hours.map(([ts, busy]) => [ts, busy]));
            assert.strictEqual(byHour.get(half), HOUR);
            assert.strictEqual(answer.busySeconds, HOUR);
            // The last bucket is the local hour that holds now
            assert.strictEqual(answer.hours.at(-1)[0], nowSec);
            assert.strictEqual(answer.windowSeconds, 7 * DAY);
        });

        test("an invalid offsetMinutes means 0, and 0 equals no offset", async () => {
            await addRun(hourStart - 5 * HOUR + 50 * 60, 30 * 60);
            const plain = await getCapacity("alice", { days: 7 }, nowSec);
            assert.ok(plain.hours.some(([, busy]) => busy > 0));
            for (const offsetMinutes of ["330", 1000, -721, 12.5, null, NaN, undefined, 0]) {
                assert.deepStrictEqual(
                    await getCapacity("alice", { days: 7, offsetMinutes }, nowSec),
                    plain,
                    String(offsetMinutes)
                );
            }
        });

        test("two machines share the window, and one machine is never busy for more than the hour", async () => {
            const at = hourStart - 3 * HOUR;
            const second = (await servers.createServer("alice", { name: "second", runner: true })).server.id;
            try {
                await addRun(at, HOUR);
                await addRun(at, HOUR, { job_name: "overlap" });
                await addRun(at, HOUR / 2, { server_id: second });
                const answer = await getCapacity("alice", { days: 7 }, nowSec);
                assert.strictEqual(answer.machines, 2);
                assert.strictEqual(answer.windowSeconds, 2 * 7 * DAY);
                assert.strictEqual(answer.busySeconds, 1.5 * HOUR);
                // The hour is the average machine's
                assert.strictEqual(new Map(answer.hours.map(([ts, busy]) => [ts, busy])).get(at), 0.75 * HOUR);
            } finally {
                await R.knex("server").where({ id: second }).del();
            }
        });

        test("a user with no runs gets zeros, and bob sees none of alice's", async () => {
            await addRun(nowSec - HOUR, 100, { queued_at: nowSec - HOUR - 500 });
            const bob = await getCapacity("bob", { days: 7 }, nowSec);
            assert.strictEqual(bob.busySeconds, 0);
            assert.strictEqual(bob.waitedCount, 0);
            assert.strictEqual(bob.totalRuns, 0);
            assert.strictEqual(bob.longestWaitSeconds, 0);
            assert.strictEqual(bob.windowSeconds, 7 * DAY);
            assert.strictEqual(bob.hours.length, 168);
            assert.ok(zeros(bob));
        });
    });

    describe("getRepo", () => {
        // Midnight UTC of the day that holds nowSec (08:30 UTC)
        const midnight = hourStart - 8 * HOUR;

        test("days has one bucket per local day, oldest first, zero days included, failures counted apart, one extra for the partial first day", async () => {
            await addRun(midnight - 2 * DAY + HOUR, 10);
            await addRun(midnight + HOUR, 10, { conclusion: "failure" });
            await addRun(midnight + 2 * HOUR, 10, { conclusion: "timed_out" });
            await addRun(midnight + 3 * HOUR, 10);
            const answer = await getRepo("alice", "digibranders/app", { days: 7 }, nowSec);
            assert.deepStrictEqual(
                answer.days.map(([ts]) => ts),
                [7, 6, 5, 4, 3, 2, 1, 0].map((back) => midnight - back * DAY)
            );
            assert.deepStrictEqual(
                answer.days.map(([, runs, failed]) => [runs, failed]),
                [
                    [0, 0],
                    [0, 0],
                    [0, 0],
                    [0, 0],
                    [0, 0],
                    [1, 0],
                    [0, 0],
                    [3, 2],
                ]
            );
            assert.strictEqual((await getRepo("alice", "digibranders/app", { days: 30 }, nowSec)).days.length, 31);
            assert.strictEqual((await getRepo("alice", "digibranders/app", { days: 5 }, nowSec)).days.length, 8);
        });

        test("at offsetMinutes 330 a run that started at 19:00 UTC lands in the next local day", async () => {
            await addRun(midnight - 5 * HOUR, 10);
            const utc = await getRepo("alice", "digibranders/app", { days: 7 }, nowSec);
            assert.deepStrictEqual(utc.days.at(-2).slice(1), [1, 0]);
            assert.deepStrictEqual(utc.days.at(-1).slice(1), [0, 0]);
            const local = await getRepo("alice", "digibranders/app", { days: 7, offsetMinutes: 330 }, nowSec);
            assert.deepStrictEqual(local.days.at(-2).slice(1), [0, 0]);
            assert.deepStrictEqual(local.days.at(-1).slice(1), [1, 0]);
            // Local midnight of 05:30 ahead sits at 18:30 UTC of the day before
            assert.strictEqual(local.days.at(-1)[0], midnight - 330 * 60);
        });

        test("days follow the viewer's time zone across a clock change", async () => {
            // New York goes from UTC-4 to UTC-5 on 1 November 2026
            const utc = (...parts) => Date.UTC(...parts) / 1000;
            const now = utc(2026, 10, 3, 17);
            await addRun(utc(2026, 9, 31, 4, 30), 10); // 00:30 on 31 October
            await addRun(utc(2026, 10, 2, 4, 30), 10); // 23:30 on 1 November
            const { days } = await getRepo("alice", "digibranders/app", { days: 7, timeZone: "America/New_York", offsetMinutes: 330 }, now);
            const byStart = new Map(days.map(([ts, runs]) => [ts, runs]));
            assert.strictEqual(byStart.get(utc(2026, 9, 31, 4)), 1);
            assert.strictEqual(byStart.get(utc(2026, 10, 1, 4)), 1);
            assert.strictEqual(byStart.get(utc(2026, 10, 2, 5)), 0);
            assert.strictEqual(days.length, 8);
        });

        test("an unusable time zone falls back to the offset", async () => {
            await addRun(midnight - 5 * HOUR, 10);
            const plain = await getRepo("alice", "digibranders/app", { offsetMinutes: 330 }, nowSec);
            for (const timeZone of ["Mars/Base", "", 5, null, {}, "x".repeat(5000)]) {
                assert.deepStrictEqual(await getRepo("alice", "digibranders/app", { offsetMinutes: 330, timeZone }, nowSec), plain);
            }
        });

        test("runs, seconds, share, usualSeconds and jobs agree with getRepos and getWorkflows", async () => {
            for (let i = 0; i < 5; i++) {
                await addRun(nowSec - 3 * DAY + i * 100, 60, { repo: "digibranders/big" });
            }
            await addRun(nowSec - DAY, 100, { repo: "digibranders/small", conclusion: "failure" });
            await addRun(nowSec - DAY, 100, { repo: "digibranders/small", job_name: "lint" });
            const { repos } = await getRepos("alice", { days: 7 }, nowSec);
            const { jobs } = await getWorkflows("alice", { days: 7 }, nowSec);
            for (const row of repos) {
                const answer = await getRepo("alice", row.repo, { days: 7 }, nowSec);
                assert.strictEqual(answer.runs, row.runs);
                assert.strictEqual(answer.seconds, row.seconds);
                assert.strictEqual(answer.share, row.share);
                assert.strictEqual(answer.failedShare, row.failedShare);
                assert.strictEqual(answer.usualSeconds, row.usualSeconds);
                assert.deepStrictEqual(
                    answer.jobs,
                    jobs.filter((j) => j.repo === row.repo)
                );
            }
            assert.strictEqual((await getRepo("alice", "digibranders/big", {}, nowSec)).usualSeconds, 60);
        });

        test("bucket runs and failures sum to runs and the failed count, the first hour of the window lands in the first bucket", async () => {
            for (const days of [7, 30]) {
                await R.knex("ci_run").del();
                const from = nowSec - days * DAY;
                await addRun(from, 10, { conclusion: "failure" });
                await addRun(from + HOUR, 10);
                await addRun(from + DAY, 10, { conclusion: "timed_out" });
                await addRun(midnight - 1, 10);
                await addRun(midnight + 5 * HOUR, 10);
                await addRun(from - 1, 10);
                for (const offsetMinutes of [0, 330, -480]) {
                    const answer = await getRepo("alice", "digibranders/app", { days, offsetMinutes }, nowSec);
                    assert.strictEqual(answer.runs, 5, `${days} ${offsetMinutes}`);
                    assert.strictEqual(
                        answer.days.reduce((sum, [, runs]) => sum + runs, 0),
                        answer.runs
                    );
                    assert.strictEqual(
                        answer.days.reduce((sum, [, , failed]) => sum + failed, 0),
                        2
                    );
                    assert.strictEqual(answer.failedShare, 40);
                    assert.deepStrictEqual(answer.days[0].slice(1), [2, 1]);
                }
            }
        });

        test("the length is days + 1 when the window starts mid-day and days when it starts on a local midnight", async () => {
            await addRun(nowSec - DAY, 10);
            for (const days of [7, 30]) {
                assert.strictEqual(
                    (await getRepo("alice", "digibranders/app", { days }, nowSec)).days.length,
                    days + 1
                );
                const onMidnight = await getRepo("alice", "digibranders/app", { days }, midnight);
                assert.strictEqual(onMidnight.days.length, days);
                assert.strictEqual(onMidnight.days[0][0], midnight - days * DAY);
            }
        });

        test("recent is the newest 10 runs of the repo in any state, newest first", async () => {
            for (let i = 0; i < 11; i++) {
                await addRun(nowSec - 40 * DAY + i * 100, 10);
            }
            await addRun(nowSec - 600, 0, { status: "in_progress", conclusion: null, completed_at: null });
            await addRun(nowSec - 100, 10, { repo: "digibranders/other" });
            const { recent } = await getRepo("alice", "digibranders/app", { days: 7 }, nowSec);
            assert.strictEqual(recent.length, 10);
            assert.strictEqual(recent[0].status, "in_progress");
            assert.ok(recent.every((r) => r.repo === "digibranders/app"));
            assert.ok(recent.every((r, i) => i === 0 || r.startedAt <= recent[i - 1].startedAt));
        });

        test("a repo with runs only outside the window returns zeros, not an error", async () => {
            await addRun(nowSec - 40 * DAY, 100);
            const answer = await getRepo("alice", "digibranders/app", { days: 7 }, nowSec);
            assert.strictEqual(answer.runs, 0);
            assert.strictEqual(answer.seconds, 0);
            assert.strictEqual(answer.share, 0);
            assert.strictEqual(answer.failedShare, 0);
            assert.strictEqual(answer.usualSeconds, null);
            assert.deepStrictEqual(answer.jobs, []);
            assert.strictEqual(answer.days.length, 8);
            assert.ok(answer.days.every(([, runs, failed]) => runs === 0 && failed === 0));
            assert.strictEqual(answer.recent.length, 1);
        });

        test("an unknown repo rejects, and bob cannot see alice's repo", async () => {
            await addRun(nowSec - DAY, 100);
            await assert.rejects(() => getRepo("alice", "digibranders/nope", {}, nowSec), {
                message: "Repo not found",
            });
            await assert.rejects(() => getRepo("bob", "digibranders/app", {}, nowSec), { message: "Repo not found" });
        });
    });

    describe("getWorkflow", () => {
        const job = { repo: "digibranders/app", workflowName: "CI", jobName: "build" };

        /**
         * @param {...[string, number]} list Step name and length in seconds
         * @returns {string} steps column
         */
        const steps = (...list) =>
            JSON.stringify(list.map(([name, seconds]) => ({ name, startedAt: 1000, completedAt: 1000 + seconds })));

        test("a step at 40 s for 20 runs then 318 s for 20 runs has growth 7.95; steps sort by growth, nulls last, then name", async () => {
            for (let i = 0; i < 20; i++) {
                await addRun(nowSec - 20 * DAY + i * 100, 60, {
                    steps: steps(["Install", 40], ["Test", 50], ["Zeta", 5], ["Alpha", 5]),
                });
            }
            for (let i = 0; i < 20; i++) {
                await addRun(nowSec - 5 * DAY + i * 100, 400, {
                    steps: steps(
                        ["Install", 318],
                        ["Test", 100],
                        ["Zeta", 5],
                        ["Alpha", 5],
                        ...(i < 4 ? [["Fresh", 9]] : [])
                    ),
                });
            }
            const answer = await getWorkflow("alice", job, nowSec);
            assert.deepStrictEqual(answer.steps, [
                { name: "Install", usualSeconds: 318, earlierSeconds: 40, growth: 7.95 },
                { name: "Test", usualSeconds: 100, earlierSeconds: 50, growth: 2 },
                { name: "Alpha", usualSeconds: 5, earlierSeconds: 5, growth: 1 },
                { name: "Zeta", usualSeconds: 5, earlierSeconds: 5, growth: 1 },
                { name: "Fresh", usualSeconds: null, earlierSeconds: null, growth: null },
            ]);
        });

        test("under 5 runs with a step on either side gives null for that side and null growth; an earlier 0 gives null growth", async () => {
            for (let i = 0; i < 20; i++) {
                await addRun(nowSec - 20 * DAY + i * 100, 60, {
                    steps: steps(["Old", 10], ["Zero", 0], ...(i < 4 ? [["Late", 8]] : [])),
                });
            }
            for (let i = 0; i < 20; i++) {
                await addRun(nowSec - 5 * DAY + i * 100, 60, {
                    steps: steps(["Zero", 7], ["Late", 8], ...(i < 4 ? [["Old", 3]] : [])),
                });
            }
            const byName = Object.fromEntries((await getWorkflow("alice", job, nowSec)).steps.map((s) => [s.name, s]));
            assert.deepStrictEqual(byName.Old, { name: "Old", usualSeconds: null, earlierSeconds: 10, growth: null });
            assert.deepStrictEqual(byName.Late, { name: "Late", usualSeconds: 8, earlierSeconds: null, growth: null });
            assert.deepStrictEqual(byName.Zero, { name: "Zero", usualSeconds: 7, earlierSeconds: 0, growth: null });
        });

        test("a step name repeated inside one run counts once per run, as the sum of its occurrences", async () => {
            for (let i = 0; i < 20; i++) {
                await addRun(nowSec - 20 * DAY + i * 100, 60, { steps: steps(["Build", 10]) });
            }
            for (let i = 0; i < 20; i++) {
                await addRun(nowSec - 5 * DAY + i * 100, 60, {
                    steps: steps(
                        ["Build", 10],
                        ...(i < 3
                            ? [
                                  ["Test", 4],
                                  ["Test", 4],
                                  ["Test", 4],
                              ]
                            : []),
                        ...(i < 10
                            ? [
                                  ["Lint", 2],
                                  ["Lint", 3],
                              ]
                            : [])
                    ),
                });
            }
            const byName = Object.fromEntries((await getWorkflow("alice", job, nowSec)).steps.map((s) => [s.name, s]));
            // 3 runs with three occurrences each are still only 3 runs
            assert.strictEqual(byName.Test.usualSeconds, null);
            assert.strictEqual(byName.Test.growth, null);
            // 10 runs with 2 s and 3 s count as 10 values of 5 s
            assert.strictEqual(byName.Lint.usualSeconds, 5);
        });

        test("the usual comes from the history of any age, and the window only limits runs and points", async () => {
            for (let i = 0; i < 6; i++) {
                await addRun(nowSec - 200 * DAY + i * 100, 60);
            }
            await addRun(nowSec - DAY, 90);
            const answer = await getWorkflow("alice", job, nowSec);
            assert.strictEqual(answer.usualSeconds, 60);
            assert.strictEqual(answer.runs, 1);
            assert.strictEqual(answer.worstSeconds, 90);
            assert.strictEqual(answer.points.length, 1);
            const listed = (await getWorkflows("alice", { days: 30 }, nowSec)).jobs[0];
            assert.strictEqual(answer.usualSeconds, listed.usualSeconds);
            assert.strictEqual(answer.failedShare, listed.failedShare);
        });

        test("days is 7, 30 or 90, anything else 30", async () => {
            await addRun(nowSec - 3 * DAY, 10);
            await addRun(nowSec - 20 * DAY, 10);
            await addRun(nowSec - 60 * DAY, 10);
            const counts = {};
            for (const days of [7, 30, 90, 14, undefined]) {
                counts[days] = (await getWorkflow("alice", { ...job, days }, nowSec)).points.length;
            }
            assert.deepStrictEqual(counts, { 7: 1, 14: 2, 30: 2, 90: 3, undefined: 2 });
        });

        test("points leave out a stale run and a run in progress; a run without totals has null cpuSeconds and memPeak", async () => {
            await addRun(nowSec - 3 * DAY, 100, { cpu_seconds: 12, mem_peak: 5e9, mem_total: 10e9 });
            await addRun(nowSec - 2 * DAY, 80, { conclusion: "failure" });
            await addRun(nowSec - 8 * HOUR, 0, { status: "in_progress", conclusion: null, completed_at: null });
            await addRun(nowSec - 600, 0, { status: "in_progress", conclusion: null, completed_at: null });
            const { points, recent } = await getWorkflow("alice", job, nowSec);
            assert.deepStrictEqual(
                points.map((p) => [p.startedAt, p.durationSeconds, p.conclusion, p.slow, p.cpuSeconds, p.memPeak]),
                [
                    [nowSec - 3 * DAY, 100, "success", false, 12, 5e9],
                    [nowSec - 2 * DAY, 80, "failure", false, null, null],
                ]
            );
            assert.ok(points.every((p) => Number.isInteger(p.id)));
            assert.deepStrictEqual(
                points.map((p) => [p.memTotal, p.heavy]),
                [
                    [10e9, false],
                    [null, false],
                ]
            );
            await addRun(nowSec - HOUR, 20, { mem_peak: 9e9, mem_total: 10e9 });
            const heavy = (await getWorkflow("alice", job, nowSec)).points.at(-1);
            assert.deepStrictEqual([heavy.memTotal, heavy.heavy], [10e9, true]);
            assert.strictEqual(recent.length, 4);
            assert.strictEqual(recent[0].startedAt, nowSec - 600);
        });

        test("slow is the flag the run carries", async () => {
            for (let i = 0; i < 5; i++) {
                await addRun(nowSec - 4 * DAY + i * 100, 100);
            }
            await addRun(nowSec - 2 * DAY, 400);
            const { points } = await getWorkflow("alice", job, nowSec);
            assert.deepStrictEqual(
                points.map((p) => p.slow),
                [false, false, false, false, false, true]
            );
        });

        test("slower is null for a steady job and set for a job whose last 4 runs slowed down", async () => {
            for (let i = 0; i < 24; i++) {
                await addRun(nowSec - 5 * DAY + i * 100, 235);
            }
            assert.strictEqual((await getWorkflow("alice", job, nowSec)).slower, null);
            await R.knex("ci_run").del();
            for (let i = 0; i < 20; i++) {
                await addRun(nowSec - 5 * DAY + i * 100, 235, { steps: steps(["Install", 40]) });
            }
            for (let i = 0; i < 4; i++) {
                await addRun(nowSec - DAY + i * 100, 542, { steps: steps(["Install", 347]) });
            }
            const { slower } = await getWorkflow("alice", job, nowSec);
            assert.strictEqual(slower.value, 542 / 235);
            assert.strictEqual(slower.detail.usualSeconds, 235);
            assert.strictEqual(slower.detail.recentSeconds, 542);
            assert.strictEqual(slower.detail.step, "Install");
        });

        test("when the job got slower the steps compare the same runs as the sentence", async () => {
            for (let i = 0; i < 40; i++) {
                await addRun(nowSec - 5 * DAY + i * 100, 235, { steps: steps(["Install", 40]) });
            }
            for (let i = 0; i < 4; i++) {
                await addRun(nowSec - DAY + i * 100, 542, { steps: steps(["Install", 200], ["Install", 147]) });
            }
            const answer = await getWorkflow("alice", job, nowSec);
            assert.deepStrictEqual(answer.steps, [{ name: "Install", usualSeconds: 347, earlierSeconds: 40, growth: 8.68 }]);
            assert.strictEqual(answer.slower.detail.stepRatio, 347 / 40);
        });

        test("the reply names its window, and a busy job sends its newest points but counts every run", async () => {
            await addRun(nowSec - 6 * DAY, 900, { conclusion: "failure" });
            const worst = await R.knex("ci_run").first("id");
            for (let i = 0; i < 11; i++) {
                await R.knex("ci_run").insert(
                    Array.from({ length: 100 }, (_, n) => ({
                        server_id: serverId,
                        job_id: ++seq,
                        repo: job.repo,
                        workflow_name: job.workflowName,
                        job_name: job.jobName,
                        status: "completed",
                        conclusion: "success",
                        started_at: nowSec - 5 * DAY + i * 1000 + n * 10,
                        completed_at: nowSec - 5 * DAY + i * 1000 + n * 10 + 60,
                    }))
                );
            }
            const answer = await getWorkflow("alice", { ...job, days: 7 }, nowSec);
            assert.strictEqual(answer.from, nowSec - 7 * DAY);
            assert.strictEqual(answer.to, nowSec);
            assert.strictEqual(answer.runs, 1101);
            assert.strictEqual(answer.failed, 1);
            assert.strictEqual(answer.worstSeconds, 900);
            assert.strictEqual(answer.worstId, worst.id);
            assert.strictEqual(answer.points.length, 1000);
            assert.strictEqual(answer.points.at(-1).startedAt, nowSec - 5 * DAY + 10990);
        });

        describe("the slower badge is the Needs attention rule for the job", () => {
            const cases = [
                ["20 successes 40 to 60 days ago, then 4 slow ones this week", [[-60, 20, 235], [-1, 4, 542]], false],
                ["4 slow runs about 10 days ago and nothing since", [[-20, 20, 235], [-10, 4, 542]], false],
                ["20 fast runs then 4 slow ones, all inside the last week", [[-5, 20, 235], [-1, 4, 542]], true],
                ["a steady job", [[-5, 24, 235]], false],
            ];
            for (const [name, groups, flags] of cases) {
                test(name, async () => {
                    for (const [daysAgo, count, seconds] of groups) {
                        for (let i = 0; i < count; i++) {
                            await addRun(nowSec + daysAgo * DAY + i * 100, seconds);
                        }
                    }
                    const { slower } = await getWorkflow("alice", job, nowSec);
                    const item = (await getAttention("alice", nowSec)).find((i) => i.kind === "slower" && i.jobName === job.jobName);
                    assert.strictEqual(slower !== null, flags);
                    assert.strictEqual(item !== undefined, flags);
                    assert.deepStrictEqual(slower, item ? { value: item.value, detail: item.detail } : null);
                });
            }
        });

        test("with 30 successes at 235 s and then 12 at 540 s, the baseline of the sentence is 235 while usualSeconds is 540", async () => {
            for (let i = 0; i < 30; i++) {
                await addRun(nowSec - 20 * DAY + i * 100, 235);
            }
            for (let i = 0; i < 12; i++) {
                await addRun(nowSec - DAY + i * 100, 540);
            }
            const answer = await getWorkflow("alice", job, nowSec);
            assert.strictEqual(answer.slower.detail.usualSeconds, 235);
            assert.strictEqual(answer.usualSeconds, 540);
        });

        test("an empty workflowName works, and the job triple keeps jobs apart", async () => {
            await addRun(nowSec - DAY, 50, { workflow_name: "" });
            await addRun(nowSec - DAY, 70);
            const answer = await getWorkflow("alice", { ...job, workflowName: "" }, nowSec);
            assert.strictEqual(answer.runs, 1);
            assert.strictEqual(answer.worstSeconds, 50);
        });

        test("an unknown job rejects, and bob cannot see alice's job", async () => {
            await addRun(nowSec - DAY, 100);
            await assert.rejects(() => getWorkflow("alice", { ...job, jobName: "nope" }, nowSec), {
                message: "Workflow not found",
            });
            await assert.rejects(() => getWorkflow("bob", job, nowSec), { message: "Workflow not found" });
        });

        test("a job with runs only outside the window returns zeros, not an error", async () => {
            await addRun(nowSec - 200 * DAY, 100);
            const answer = await getWorkflow("alice", job, nowSec);
            assert.strictEqual(answer.runs, 0);
            assert.strictEqual(answer.failedShare, 0);
            assert.strictEqual(answer.worstSeconds, 0);
            assert.deepStrictEqual(answer.points, []);
            assert.strictEqual(answer.recent.length, 1);
        });
    });
});
