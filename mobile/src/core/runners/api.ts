import type { Requester, ServerReply } from "../api/socketClient";
import type {
    AttentionItem,
    CapacityReport,
    CiOverview,
    CiRun,
    CiSummary,
    JobRef,
    JobRow,
    LiveRun,
    LogStep,
    OverviewRange,
    RepoReport,
    ReposReport,
    RunDetail,
    RunFilters,
    RunnerSetup,
    RunPage,
    WorkflowReport,
    WorkflowRun,
} from "./types";

/** This phone's clock, so the server cuts days and hours where the person does. */
function viewerClock(): { timeZone: string; offsetMinutes: number } {
    return { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, offsetMinutes: -new Date().getTimezoneOffset() };
}

export function getSummary(request: Requester): Promise<CiSummary> {
    return request<ServerReply & CiSummary>("getCiSummary");
}

export function getOverview(request: Requester, range: OverviewRange): Promise<CiOverview> {
    return request<ServerReply & CiOverview>("getCiOverview", { range });
}

export async function getAttention(request: Requester): Promise<AttentionItem[]> {
    return (await request<ServerReply & { items: AttentionItem[] }>("getCiAttention", viewerClock())).items;
}

/** One page of the Runs tab: workflow runs, or single jobs. */
export async function getRunPage(
    request: Requester,
    { view, repo, result, flag }: RunFilters,
    page: number
): Promise<{ view: "runs"; page: RunPage<WorkflowRun> } | { view: "jobs"; page: RunPage<CiRun> }> {
    return view === "jobs"
        ? { view, page: await request<ServerReply & RunPage<CiRun>>("getCiRuns", { repo, result, flag, page }) }
        : { view, page: await request<ServerReply & RunPage<WorkflowRun>>("getCiWorkflowRuns", { repo, result, page }) };
}

export function getRepos(request: Requester, days: number): Promise<ReposReport> {
    return request<ServerReply & ReposReport>("getCiRepos", { days });
}

/** Every job of the period, the longest worst duration first. */
export async function getJobs(request: Requester, days: number): Promise<JobRow[]> {
    const { jobs } = await request<ServerReply & { jobs: JobRow[] }>("getCiWorkflows", { days });
    return [...jobs].sort((a, b) => (b.worstSeconds ?? -1) - (a.worstSeconds ?? -1));
}

export function getCapacity(request: Requester, days: number): Promise<CapacityReport> {
    return request<ServerReply & CapacityReport>("getCiCapacity", { days, ...viewerClock() });
}

export function getRepo(request: Requester, repo: string, days: number): Promise<RepoReport> {
    return request<ServerReply & RepoReport>("getCiRepo", { repo, days, ...viewerClock() });
}

export function getWorkflow(request: Requester, { repo, workflowName, jobName }: JobRef, days: number): Promise<WorkflowReport> {
    return request<ServerReply & WorkflowReport>("getCiWorkflow", { repo, workflowName, jobName, days });
}

export function getRun(request: Requester, id: number): Promise<RunDetail> {
    return request<ServerReply & RunDetail>("getCiRun", id);
}

/** Ask GitHub, through the server, for the jobs and steps of a run as they are now. */
export function getRunLive(request: Requester, id: number): Promise<LiveRun> {
    return request<ServerReply & LiveRun>("getCiRunLive", id);
}

/** The log of a job that ended. Admins only. */
export async function getJobLog(request: Requester, id: number): Promise<LogStep[]> {
    return (await request<ServerReply & { steps: LogStep[] }>("getCiJobLog", id)).steps;
}

/** The GitHub connection of a machine, with the webhook secret. Admins only, like everything below. */
export function getRunnerSetup(request: Requester, serverId: number): Promise<RunnerSetup> {
    return request<ServerReply & RunnerSetup>("getRunnerSetup", serverId);
}

export async function saveRunner(request: Requester, serverId: number, input: { runnerName: string; labels: string }): Promise<void> {
    await request("saveRunner", serverId, input);
}

/** An empty token removes the saved one. @returns Repos the token cannot read */
export async function saveRunnerToken(request: Requester, serverId: number, token: string): Promise<string[]> {
    return (await request<ServerReply & { unreadable?: string[] }>("saveRunnerToken", serverId, token)).unreadable ?? [];
}

export async function rotateRunnerSecret(request: Requester, serverId: number): Promise<void> {
    await request("rotateRunnerSecret", serverId);
}
