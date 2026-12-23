const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const { usualFor, listRuns, getRun, getSummary, clearOldCiRuns } = require("../../server/ci/queries");

const testDb = new TestDB("./data/test-ci-queries");
const nowSec = 1_800_000_000;
const DAY = 86400;

describe("usualFor", () => {
    test("usualFor is a median and needs five runs", () => {
        assert.strictEqual(usualFor([1, 2, 3, 4]), null);
        assert.strictEqual(usualFor([50, 10, 30, 20, 40]), 30);
        assert.strictEqual(usualFor([10, 20, 30, 40, 50, 60]), 35);
    });
});

describe("run queries", () => {
    let serverId;
    let jobSeq = 0;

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
        await R.knex("server").where({ id: serverId }).update({ runner_name: "digi-01" });
    });

    beforeEach(async () => {
        await R.knex("ci_run").del();
        await R.knex("server").where({ id: serverId }).update({ facts: null });
    });

    after(async () => {
        await testDb.destroy();
    });

    /**
     * Insert one completed run on alice's runner.
     * @param {object} o startedAt, seconds, conclusion, memPeak, queuedAt, repo, jobName, plus any ci_run column
     * @returns {Promise<number>} Row id
     */
    async function addRun(o) {
        const {
            startedAt,
            seconds,
            conclusion = "success",
            memPeak = null,
            queuedAt = null,
            repo = "digibranders/app",
            jobName = "build",
            ...rest
        } = o;
        const [id] = await R.knex("ci_run").insert({
            server_id: serverId,
            job_id: ++jobSeq,
            repo,
            workflow_name: "CI",
            job_name: jobName,
            status: "completed",
            conclusion,
            queued_at: queuedAt,
            started_at: startedAt,
            completed_at: startedAt + seconds,
            mem_peak: memPeak,
            mem_total: 8e9,
            ...rest,
        });
        return id;
    }

    test("a run is slow against the successful runs before it, and failures do not count", async () => {
        for (let i = 1; i <= 5; i++) {
            await addRun({ startedAt: nowSec - 10000 + i * 100, seconds: 240 });
        }
        await addRun({ startedAt: nowSec - 10000 + 600, seconds: 30, conclusion: "failure" });
        await addRun({ startedAt: nowSec - 10000 + 700, seconds: 542 });
        const { runs } = await listRuns("alice", {}, nowSec);
        assert.strictEqual(runs[0].usualSeconds, 240);
        assert.strictEqual(runs[0].slow, true);
        assert.strictEqual(runs[1].slow, false);
        assert.strictEqual(runs[1].usualSeconds, 240);
        assert.strictEqual(runs.at(-1).usualSeconds, null); // the first run has no history
        assert.strictEqual(runs.at(-1).slow, false);
    });

    test("an end before the start gives zero seconds, not a negative duration or wait", async () => {
        await addRun({ startedAt: nowSec - 1000, seconds: -30, queuedAt: nowSec - 900 });
        const { runs } = await listRuns("alice", {}, nowSec);
        assert.strictEqual(runs[0].durationSeconds, 0);
        assert.strictEqual(runs[0].waitSeconds, 0);
    });

    test("heavy and waited use 80 percent of RAM and two minutes", async () => {
        await addRun({ startedAt: 5000, seconds: 60, memPeak: 6.4e9, queuedAt: 5000 - 121 });
        await addRun({ startedAt: 6000, seconds: 60, memPeak: 6.3e9, queuedAt: 6000 - 120 });
        const { runs } = await listRuns("alice", {}, nowSec);
        const [second, first] = runs;
        assert.strictEqual(first.heavy, true);
        assert.strictEqual(first.waitSeconds, 121);
        assert.strictEqual(first.waited, true);
        assert.strictEqual(second.heavy, false);
        assert.strictEqual(second.waitSeconds, 120);
        assert.strictEqual(second.waited, false);
    });

    test("filters, sorting and options that are missing or the wrong type", async () => {
        await addRun({ startedAt: 1000, seconds: 100 });
        await addRun({ startedAt: 2000, seconds: 542, repo: "digibranders/web", jobName: "deploy" });
        await addRun({ startedAt: 3000, seconds: 20, conclusion: "failure" });
        await R.knex("ci_run").insert({
            server_id: serverId,
            job_id: 9001,
            repo: "digibranders/app",
            job_name: "build",
            status: "queued",
            queued_at: 4000,
        });

        const failed = await listRuns("alice", { result: "failure" }, nowSec);
        assert.strictEqual(failed.total, 1);
        assert.strictEqual(failed.runs[0].conclusion, "failure");
        assert.strictEqual((await listRuns("alice", { result: "queued" }, nowSec)).total, 1);
        assert.strictEqual((await listRuns("alice", { result: "success" }, nowSec)).total, 2);
        assert.strictEqual((await listRuns("alice", { repo: "digibranders/web" }, nowSec)).total, 1);
        assert.strictEqual((await listRuns("alice", { serverId }, nowSec)).total, 4);
        assert.strictEqual((await listRuns("alice", { serverId: serverId + 1 }, nowSec)).total, 0);

        const all = await listRuns("alice", {}, nowSec);
        assert.deepStrictEqual(all.repos, ["digibranders/app", "digibranders/web"]);
        assert.strictEqual(all.runs[0].status, "queued"); // newest by queue time

        const byDuration = await listRuns("alice", { sort: "duration", dir: "desc" }, nowSec);
        assert.strictEqual(byDuration.runs[0].durationSeconds, 542);
        assert.strictEqual(byDuration.runs.at(-1).durationSeconds, null); // nulls last
        const ascending = await listRuns("alice", { sort: "duration", dir: "asc" }, nowSec);
        assert.strictEqual(ascending.runs[0].durationSeconds, 20);
        assert.strictEqual(ascending.runs.at(-1).durationSeconds, null);

        const same = (await listRuns("alice", { sort: "nonsense", dir: "sideways" }, nowSec)).runs.map((r) => r.id);
        assert.deepStrictEqual(
            same,
            all.runs.map((r) => r.id)
        );
        const junk = await listRuns(
            "alice",
            { serverId: "x", repo: 5, result: {}, sort: [], dir: null, page: "2" },
            nowSec
        );
        assert.strictEqual(junk.total, 4);
        for (const options of [null, undefined, "text", 7, { page: 0 }, { page: -3 }, { page: NaN }]) {
            assert.strictEqual((await listRuns("alice", options, nowSec)).runs.length, 4);
        }
    });

    test("the job filter returns only that job, and a job with a missing field is ignored", async () => {
        await addRun({ startedAt: 1000, seconds: 10 });
        await addRun({ startedAt: 2000, seconds: 10, jobName: "deploy" });
        await addRun({ startedAt: 3000, seconds: 10, repo: "digibranders/web" });
        const job = { repo: "digibranders/app", workflowName: "CI", jobName: "build" };
        const got = await listRuns("alice", { job }, nowSec);
        assert.strictEqual(got.total, 1);
        assert.strictEqual(got.runs[0].jobName, "build");
        assert.strictEqual(got.runs[0].repo, "digibranders/app");
        assert.strictEqual((await listRuns("alice", { job: { repo: "digibranders/app", jobName: "build" } }, nowSec)).total, 3);
        assert.strictEqual((await listRuns("alice", { job: { ...job, workflowName: 5 } }, nowSec)).total, 3);
        assert.strictEqual((await listRuns("alice", { job: "build" }, nowSec)).total, 3);
    });

    test("flag slow, heavy and waited each return only flagged runs with the right total", async () => {
        for (let i = 1; i <= 5; i++) {
            await addRun({ startedAt: 1000 + i * 100, seconds: 100 });
        }
        await addRun({ startedAt: 2000, seconds: 400, memPeak: 7e9, queuedAt: 2000 - 300 });
        await addRun({ startedAt: 2100, seconds: 100, memPeak: 1e9, queuedAt: 2100 - 120 });
        await addRun({ startedAt: 2200, seconds: 100, memPeak: 6.4e9 });
        await R.knex("ci_run").insert({ server_id: serverId, job_id: 9100, repo: "digibranders/app", workflow_name: "CI", job_name: "build", status: "queued", queued_at: 100 });

        const slow = await listRuns("alice", { flag: "slow" }, nowSec);
        assert.strictEqual(slow.total, 1);
        assert.ok(slow.runs.every((r) => r.slow));
        const heavy = await listRuns("alice", { flag: "heavy" }, nowSec);
        assert.strictEqual(heavy.total, 2);
        assert.ok(heavy.runs.every((r) => r.heavy));
        const waited = await listRuns("alice", { flag: "waited" }, nowSec);
        assert.strictEqual(waited.total, 1);
        assert.ok(waited.runs.every((r) => r.waited));
        assert.strictEqual((await listRuns("alice", { flag: "waited", result: "failure" }, nowSec)).total, 0);
        assert.strictEqual((await listRuns("alice", { flag: "nonsense" }, nowSec)).total, 9);
        assert.strictEqual((await listRuns("alice", { flag: 1 }, nowSec)).total, 9);
    });

    test("a flag pages after filtering", async () => {
        for (let i = 1; i <= 5; i++) {
            await addRun({ startedAt: 1000 + i * 100, seconds: 100 });
        }
        for (let i = 0; i < 55; i++) {
            await addRun({ startedAt: 5000 + i, seconds: 400, memPeak: 7e9, jobName: `heavy${i}` });
        }
        const first = await listRuns("alice", { flag: "heavy", page: 1 }, nowSec);
        assert.strictEqual(first.total, 55);
        assert.strictEqual(first.runs.length, 50);
        assert.strictEqual((await listRuns("alice", { flag: "heavy", page: 2 }, nowSec)).runs.length, 5);
    });

    test("the failure filter also matches timed out runs, like the failed count", async () => {
        await addRun({ startedAt: 1000, seconds: 10, conclusion: "failure" });
        await addRun({ startedAt: 2000, seconds: 10, conclusion: "timed_out" });
        await addRun({ startedAt: 3000, seconds: 10, conclusion: "success" });

        const failed = await listRuns("alice", { result: "failure" }, nowSec);
        assert.strictEqual(failed.total, 2);
        assert.deepStrictEqual(failed.runs.map((r) => r.conclusion).sort(), ["failure", "timed_out"]);
    });

    test("paging gives 50 then 10 of 60 runs", async () => {
        await R.knex("ci_run").insert(
            Array.from({ length: 60 }, (_, i) => ({
                server_id: serverId,
                job_id: 5000 + i,
                repo: "digibranders/app",
                job_name: "build",
                status: "completed",
                conclusion: "success",
                started_at: 1000 + i,
                completed_at: 1060 + i,
            }))
        );
        const one = await listRuns("alice", { page: 1 }, nowSec);
        const two = await listRuns("alice", { page: 2 }, nowSec);
        assert.strictEqual(one.runs.length, 50);
        assert.strictEqual(two.runs.length, 10);
        assert.strictEqual(one.total, 60);
        assert.strictEqual(two.total, 60);
        assert.strictEqual(one.runs[0].startedAt, 1059);
        assert.strictEqual(two.runs.at(-1).startedAt, 1000);
    });

    test("another user sees nothing and cannot open a run", async () => {
        const runId = await addRun({ startedAt: 1000, seconds: 60 });
        const bob = await listRuns("bob", {}, nowSec);
        assert.strictEqual(bob.total, 0);
        assert.deepStrictEqual(bob.repos, []);
        assert.strictEqual((await getSummary("bob", nowSec)).today.runs, 0);
        await assert.rejects(() => getRun("bob", runId, nowSec), { message: "Run not found" });
        await assert.rejects(() => getRun("alice", runId + 999, nowSec), { message: "Run not found" });
        assert.strictEqual((await getRun("alice", runId, nowSec)).run.id, runId);
    });

    test("a run with no resource data keeps null totals and false flags", async () => {
        await addRun({ startedAt: 1000, seconds: 60, metrics_final: true, cpu_seconds: null });
        const { runs } = await listRuns("alice", {}, nowSec);
        assert.strictEqual(runs[0].metricsFinal, true);
        assert.strictEqual(runs[0].cpuSeconds, null);
        assert.strictEqual(runs[0].memPeak, null);
        assert.strictEqual(runs[0].heavy, false);
        assert.strictEqual(runs[0].waited, false);
        assert.strictEqual(runs[0].waitSeconds, null);
    });

    test("getRun compares each step with its usual and returns the last 20 runs", async () => {
        await R.knex("server")
            .where({ id: serverId })
            .update({ facts: JSON.stringify({ cpu_count: 4 }) });
        const step = (startedAt, seconds) =>
            JSON.stringify([
                { name: "Test", number: 1, conclusion: "success", startedAt, completedAt: startedAt + seconds },
                { name: "Lint", number: 2, conclusion: "success", startedAt, completedAt: null },
            ]);
        for (let i = 1; i <= 5; i++) {
            const startedAt = 1000 * i;
            await addRun({ startedAt, seconds: 60, steps: step(startedAt, 40) });
        }
        const lastId = await addRun({
            startedAt: 6000,
            seconds: 400,
            steps: step(6000, 318),
            samples: JSON.stringify([[6000, 1200, 3e9]]),
            run_id: 77,
            run_attempt: 2,
        });
        const { run } = await getRun("alice", lastId, nowSec);
        assert.strictEqual(run.steps[0].name, "Test");
        assert.strictEqual(run.steps[0].seconds, 318);
        assert.strictEqual(run.steps[0].usualSeconds, 40);
        assert.strictEqual(run.steps[0].slow, true);
        assert.strictEqual(run.steps[1].seconds, null);
        assert.strictEqual(run.steps[1].slow, false);
        assert.deepStrictEqual(
            run.steps.map((x) => [x.startedAt, x.completedAt]),
            [[6000, 6318], [6000, null]]
        );
        assert.strictEqual(run.history.length, 6);
        assert.strictEqual(run.history[0].startedAt, 1000);
        assert.strictEqual(run.history.at(-1).id, lastId);
        assert.deepStrictEqual(run.samples, [[6000, 1200, 3e9]]);
        assert.strictEqual(run.cpuCount, 4);
        assert.strictEqual(run.runId, 77);
        assert.strictEqual(run.runAttempt, 2);
        assert.strictEqual(run.serverName, "laptop");
    });

    test("a step name repeated in a run is compared with the same occurrence of it", async () => {
        const steps = (first, second) =>
            JSON.stringify([
                { name: "Cache", startedAt: 0, completedAt: first },
                { name: "Cache", startedAt: 100, completedAt: 100 + second },
            ]);
        for (let i = 1; i <= 5; i++) {
            await addRun({ startedAt: 1000 * i, seconds: 60, steps: steps(2, 30) });
        }
        const id = await addRun({ startedAt: 6000, seconds: 60, steps: steps(2, 30) });
        const { run } = await getRun("alice", id, nowSec);
        assert.deepStrictEqual(
            run.steps.map((s) => [s.usualSeconds, s.slow]),
            [[2, false], [30, false]]
        );
    });

    test("unparseable or missing JSON columns read as empty lists", async () => {
        const broken = await addRun({ startedAt: 1000, seconds: 60, steps: "{nope", samples: "[[" });
        const missing = await addRun({ startedAt: 2000, seconds: 60 });
        for (const id of [broken, missing]) {
            const { run } = await getRun("alice", id, nowSec);
            assert.deepStrictEqual(run.steps, []);
            assert.deepStrictEqual(run.samples, []);
            assert.strictEqual(run.cpuCount, null);
        }
    });

    test("a run in progress for more than six hours is stale", async () => {
        const startedAt = nowSec - 30000;
        await R.knex("ci_run").insert({
            server_id: serverId,
            job_id: 7001,
            repo: "digibranders/app",
            job_name: "build",
            status: "in_progress",
            started_at: startedAt,
        });
        assert.strictEqual((await listRuns("alice", {}, startedAt + 21600)).runs[0].stale, false);
        assert.strictEqual((await listRuns("alice", {}, startedAt + 21601)).runs[0].stale, true);
        await addRun({ startedAt: 10, seconds: 5 });
        const completed = (await listRuns("alice", { result: "success" }, nowSec)).runs[0];
        assert.strictEqual(completed.stale, false);
    });

    test("a job still queued after six hours is stale too", async () => {
        const queuedAt = nowSec - 30000;
        await R.knex("ci_run").insert({
            server_id: serverId,
            job_id: 7002,
            repo: "digibranders/app",
            job_name: "build",
            status: "queued",
            queued_at: queuedAt,
        });
        assert.strictEqual((await listRuns("alice", {}, queuedAt + 21600)).runs[0].stale, false);
        assert.strictEqual((await listRuns("alice", {}, queuedAt + 21601)).runs[0].stale, true);
    });

    test("the summary counts running, queued and the last day", async () => {
        const live = (jobId, status, extra) =>
            R.knex("ci_run").insert({
                server_id: serverId,
                job_id: jobId,
                repo: "digibranders/app",
                job_name: "build",
                status,
                ...extra,
            });
        await live(8001, "in_progress", { started_at: nowSec - 600 });
        await live(8002, "in_progress", { started_at: nowSec - 90000 }); // stale, and older than a day
        await live(8003, "queued", { queued_at: nowSec - 60 });
        await live(8004, "queued", { queued_at: nowSec - 91000 }); // stale, and older than a day
        await addRun({ startedAt: nowSec - 7200, seconds: 100, conclusion: "failure" });
        await addRun({ startedAt: nowSec - 3600, seconds: 100 });
        await addRun({ startedAt: nowSec - 1800, seconds: 100, conclusion: "timed_out" });
        await addRun({ startedAt: nowSec - 2 * DAY, seconds: 100, conclusion: "failure" });

        const summary = await getSummary("alice", nowSec);
        assert.strictEqual(summary.running, 1);
        assert.strictEqual(summary.queued, 1);
        assert.deepStrictEqual(summary.today, { runs: 5, failed: 2 });
        assert.strictEqual(summary.recent.length, 5);
        assert.strictEqual(summary.recent[0].status, "queued");
        assert.strictEqual(summary.recent[0].queuedAt, nowSec - 60);
    });

    test("old runs are cleared and a period below one day keeps everything", async () => {
        const now = Math.floor(Date.now() / 1000);
        await addRun({ startedAt: now - 400 * DAY, seconds: 60 });
        await addRun({ startedAt: now - 10 * DAY, seconds: 60 });
        await clearOldCiRuns(0);
        assert.strictEqual((await listRuns("alice", {}, now)).total, 2);
        await clearOldCiRuns(365);
        const left = await listRuns("alice", {}, now);
        assert.strictEqual(left.total, 1);
        assert.strictEqual(left.runs[0].startedAt, now - 10 * DAY);
    });
});
