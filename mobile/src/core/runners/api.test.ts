import type { Requester } from "../api/socketClient";
import { getAttention, getCapacity, getJobLog, getJobs, getRepo, getRunPage, getWorkflow, saveRunnerToken } from "./api";
import type { RunFilters } from "./types";

function mockRequest(reply: Record<string, unknown> = {}): { calls: unknown[][]; request: Requester } {
    const calls: unknown[][] = [];
    const request = (async (...args: unknown[]) => {
        calls.push(args);
        return { ok: true, ...reply };
    }) as Requester;
    return { calls, request };
}

const clock = { timeZone: expect.any(String), offsetMinutes: expect.any(Number) };
const filters: RunFilters = { view: "runs", repo: "a/b", result: "failure", flag: "slow" };

describe("runners socket API", () => {
    it("lists workflow runs without the flag, which is about single jobs", async () => {
        const { calls, request } = mockRequest({ runs: [], total: 0, repos: [] });
        expect((await getRunPage(request, filters, 2)).view).toBe("runs");
        expect(calls).toEqual([["getCiWorkflowRuns", { repo: "a/b", result: "failure", page: 2 }]]);
    });

    it("lists single jobs with the flag", async () => {
        const { calls, request } = mockRequest({ runs: [], total: 0, repos: [] });
        expect((await getRunPage(request, { ...filters, view: "jobs" }, 1)).view).toBe("jobs");
        expect(calls).toEqual([["getCiRuns", { repo: "a/b", result: "failure", flag: "slow", page: 1 }]]);
    });

    it("sends this phone's clock where the server cuts days and hours", async () => {
        const { calls, request } = mockRequest({ items: [] });
        await getAttention(request);
        await getCapacity(request, 7);
        await getRepo(request, "a/b", 30);
        expect(calls).toEqual([
            ["getCiAttention", clock],
            ["getCiCapacity", { days: 7, ...clock }],
            ["getCiRepo", { repo: "a/b", days: 30, ...clock }],
        ]);
    });

    it("lists the longest jobs first and those without a duration last", async () => {
        const { request } = mockRequest({ jobs: [{ worstSeconds: 5 }, { worstSeconds: null }, { worstSeconds: 90 }] });
        expect((await getJobs(request, 7)).map((job) => job.worstSeconds)).toEqual([90, 5, null]);
    });

    it("sends only the three names of a job", async () => {
        const { calls, request } = mockRequest();
        const job = { repo: "a/b", workflowName: "", jobName: "build", runs: 4 };
        await getWorkflow(request, job, 90);
        expect(calls).toEqual([["getCiWorkflow", { repo: "a/b", workflowName: "", jobName: "build", days: 90 }]]);
    });

    it("unwraps logs and the repos a token cannot read", async () => {
        const step = { number: 1, total: 0, lines: [] };
        expect(await getJobLog(mockRequest({ steps: [step] }).request, 5)).toEqual([step]);
        expect(await saveRunnerToken(mockRequest({ unreadable: ["a/b"] }).request, 3, "made-up")).toEqual(["a/b"]);
        expect(await saveRunnerToken(mockRequest({ hasToken: false }).request, 3, "")).toEqual([]);
    });
});
