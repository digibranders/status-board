const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const { applyWorkflowRun } = require("../../server/ci/runs");
const { clearOldCiRuns } = require("../../server/ci/queries");
const { getRunPage, listWorkflowRuns } = require("../../server/ci/workflow-runs");
const { runEvent } = require("../ci-events");

const testDb = new TestDB("./data/test-ci-workflow-runs");
const NOW = 1_800_000_000;

describe("workflow runs", () => {
    let server;
    let jobSeq;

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
        const { id } = (await servers.createServer("alice", { name: "laptop", runner: true })).server;
        server = await R.knex("server").where({ id }).first();
    });

    beforeEach(async () => {
        jobSeq = 0;
        await R.knex("ci_run").del();
        await R.knex("ci_workflow_run").del();
    });

    after(async () => {
        await testDb.destroy();
    });

    /**
     * @param {object} options ci_run columns, plus start in seconds before NOW and the length in seconds
     * @returns {Promise<number>} Row id
     */
    async function addJob(options) {
        const { start = 600, seconds = 60, ...job } = options;
        const startedAt = NOW - start;
        const [id] = await R.knex("ci_run").insert({
            server_id: server.id,
            job_id: ++jobSeq,
            repo: "digibranders/app",
            workflow_name: "CI",
            job_name: "build",
            run_id: 77,
            run_attempt: 1,
            status: "completed",
            conclusion: "success",
            queued_at: startedAt - 5,
            started_at: startedAt,
            completed_at: startedAt + seconds,
            ...job,
        });
        return Number(id);
    }

    test("jobs of one run are one line with the title, number and author from GitHub", async () => {
        await applyWorkflowRun(server, runEvent("requested"));
        await applyWorkflowRun(server, runEvent("completed", { conclusion: "success" }));
        const first = await addJob({ start: 600, mem_peak: 10, mem_total: 100 });
        await addJob({ job_name: "test", start: 500, seconds: 100, mem_peak: 90, mem_total: 100 });
        await addJob({ run_id: 78, start: 100 });
        const { runs, total, repos } = await listWorkflowRuns("alice", {}, NOW);
        assert.strictEqual(total, 2);
        assert.deepStrictEqual(repos, ["digibranders/app"]);
        assert.deepStrictEqual(runs.map((run) => run.runId), [78, 77]);
        const run = runs[1];
        assert.deepStrictEqual(
            [run.title, run.number, run.event, run.actor, run.prNumber, run.jobCount, run.durationSeconds, run.memPeak, run.heavy, run.id],
            ["Fix cart totals", 412, "pull_request", "octocat", 118, 2, 200, 90, true, first]
        );
        assert.deepStrictEqual([runs[0].title, runs[0].workflowName], [null, "CI"]);
        assert.strictEqual((await listWorkflowRuns("bob", {}, NOW)).total, 0);
    });

    test("late and older events never replace newer ones, and a re-run opens the run again", async () => {
        await applyWorkflowRun(server, runEvent("completed", { conclusion: "failure" }));
        assert.strictEqual(await applyWorkflowRun(server, runEvent("in_progress")), "ignored");
        await applyWorkflowRun(server, runEvent("in_progress", { run_attempt: 2 }));
        assert.strictEqual(await applyWorkflowRun(server, runEvent("completed", { conclusion: "failure" })), "ignored");
        const row = await R.knex("ci_workflow_run").first();
        assert.deepStrictEqual([row.run_attempt, row.status, row.conclusion], [2, "in_progress", null]);
    });

    test("untrusted payloads are ignored or cleaned", async () => {
        for (const bad of [null, {}, runEvent("deleted"), runEvent("requested", { id: "77" }), { ...runEvent("requested"), repository: null }]) {
            assert.strictEqual(await applyWorkflowRun(server, bad), "ignored");
        }
        await applyWorkflowRun(server, runEvent("requested", { display_title: 5, run_number: "x", actor: null, triggering_actor: null, pull_requests: null }));
        const row = await R.knex("ci_workflow_run").first();
        assert.deepStrictEqual([row.title, row.run_number, row.actor, row.pr_number], [null, null, null, null]);
    });

    test("the state comes from the jobs when GitHub sent nothing about the run", async () => {
        const failed = await addJob({ job_name: "test", start: 500, conclusion: "timed_out" });
        await addJob({ start: 600 });
        assert.deepStrictEqual(
            (({ status, conclusion, id }) => [status, conclusion, id])((await listWorkflowRuns("alice", {}, NOW)).runs[0]),
            ["completed", "timed_out", failed]
        );
        await addJob({ job_name: "deploy", start: 10, status: "in_progress", conclusion: null, completed_at: null });
        const [run] = (await listWorkflowRuns("alice", {}, NOW)).runs;
        assert.deepStrictEqual([run.status, run.stale, run.durationSeconds], ["in_progress", false, null]);
        assert.strictEqual((await listWorkflowRuns("alice", {}, NOW + 86400)).runs[0].stale, true);
    });

    test("after a re-run only the newest try of a job counts", async () => {
        const old = await addJob({ start: 600, conclusion: "failure" });
        const retry = await addJob({ start: 300, run_attempt: 2 });
        const [run] = (await listWorkflowRuns("alice", {}, NOW)).runs;
        assert.deepStrictEqual([run.jobCount, run.conclusion, run.id], [1, "success", retry]);
        // The page of the old try still shows that try
        assert.deepStrictEqual((await getRunPage("alice", old, NOW)).jobs.map((job) => job.id), [old]);
    });

    test("the times of a re-run do not reach back to the first try", async () => {
        await addJob({ start: 90000 });
        await addJob({ job_name: "test", start: 89000, conclusion: "failure" });
        await addJob({ job_name: "test", start: 40, seconds: 30, run_attempt: 2 });
        const [run] = (await listWorkflowRuns("alice", {}, NOW)).runs;
        assert.deepStrictEqual([run.jobCount, run.startedAt, run.durationSeconds], [2, NOW - 40, 30]);
    });

    test("jobs that share a name all count", async () => {
        const failed = await addJob({ job_name: "test", conclusion: "failure" });
        const passed = await addJob({ job_name: "test" });
        const [run] = (await listWorkflowRuns("alice", { result: "failure" }, NOW)).runs;
        assert.deepStrictEqual([run.jobCount, run.conclusion, run.id], [2, "failure", failed]);
        assert.deepStrictEqual((await getRunPage("alice", passed, NOW)).jobs.map((job) => job.id), [failed, passed]);
    });

    test("filters by result, repository and page", async () => {
        for (let i = 0; i < 53; i++) {
            await addJob({ run_id: 100 + i, start: 1000 - i, conclusion: i % 2 ? "failure" : "success" });
        }
        await addJob({ run_id: 999, repo: "digibranders/web", start: 5 });
        await addJob({ run_id: null, start: 2 });
        const all = await listWorkflowRuns("alice", {}, NOW);
        assert.deepStrictEqual([all.total, all.runs.length, all.runs[0].runId, all.runs[1].runId], [55, 50, null, 999]);
        assert.strictEqual((await listWorkflowRuns("alice", { page: 2 }, NOW)).runs.length, 5);
        const failed = await listWorkflowRuns("alice", { result: "failure" }, NOW);
        assert.deepStrictEqual([failed.total, failed.runs.every((run) => run.conclusion === "failure")], [26, true]);
        assert.strictEqual((await listWorkflowRuns("alice", { repo: "digibranders/web" }, NOW)).total, 1);
        assert.strictEqual((await listWorkflowRuns("alice", { serverId: 9999 }, NOW)).total, 0);
        assert.strictEqual((await listWorkflowRuns("alice", { result: "running" }, NOW)).total, 0);
    });

    test("the run page has the job, its run and the other jobs", async () => {
        await applyWorkflowRun(server, runEvent("requested"));
        const build = await addJob({ start: 600 });
        const second = await addJob({ job_name: "test", start: 500 });
        const page = await getRunPage("alice", second, NOW);
        assert.deepStrictEqual([page.run.id, page.workflow.title], [second, "Fix cart totals"]);
        assert.deepStrictEqual(page.jobs.map((job) => [job.id, job.jobName, job.serverName]), [[build, "build", "laptop"], [second, "test", "laptop"]]);
        await assert.rejects(() => getRunPage("bob", second, NOW), /Run not found/);
    });

    test("old runs are cleared", async () => {
        await applyWorkflowRun(server, runEvent("requested", { created_at: "2020-01-01T00:00:00Z" }));
        await clearOldCiRuns(0);
        assert.strictEqual((await R.knex("ci_workflow_run")).length, 1);
        await clearOldCiRuns(365);
        assert.strictEqual((await R.knex("ci_workflow_run")).length, 0);
    });
});
