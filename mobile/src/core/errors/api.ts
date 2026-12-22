import type { Requester, ServerReply } from "../api/socketClient";
import type { ErrorProject, ErrorProjectInput, IgnoreUntil, Issue, IssueAction, IssueDetail, IssueFilter, Person, Priority, SavedView } from "./types";

/** What `createProject` and `updateProject` return: the stored project, without the counts and chart the list adds. */
export type SavedProject = Omit<ErrorProject, "trend">;

/** The issues that match the filter (at most 200) and every environment name the user's issues have. */
export async function listIssues(request: Requester, filter: IssueFilter): Promise<{ issues: Issue[]; environments: string[] }> {
    const { issues, environments } = await request<ServerReply & { issues: Issue[]; environments: string[] }>("getErrorIssues", filter);
    return { issues, environments };
}

/** One issue with one of its events. Without `eventRowId` the newest event is shown. */
export async function getIssue(request: Requester, id: number, eventRowId: number | null = null): Promise<IssueDetail> {
    const { ok: _ok, msg: _msg, ...detail } = await request<ServerReply & IssueDetail>("getErrorIssue", id, eventRowId);
    return detail;
}

/** Change the status of several issues, or delete them. `until` brings an ignored issue back by itself. */
export async function updateIssues(request: Requester, ids: number[], action: IssueAction, until?: IgnoreUntil): Promise<void> {
    await (until ? request("updateErrorIssues", ids, action, { until }) : request("updateErrorIssues", ids, action));
}

/** Set who works on the issues or how urgent they are. An empty `assigneeId` takes the person off. */
export async function setIssueFields(request: Requester, ids: number[], fields: { priority?: Priority; assigneeId?: string }): Promise<void> {
    await request("setErrorIssueFields", ids, fields);
}

/** Everyone an issue can be assigned to. A server without triage never answers this. */
export async function listPeople(request: Requester): Promise<Person[]> {
    return (await request<ServerReply & { people: Person[] }>("getErrorPeople")).people;
}

export async function listViews(request: Requester): Promise<SavedView[]> {
    return (await request<ServerReply & { views: SavedView[] }>("getErrorViews")).views;
}

/** Save the filters under a name. A name that exists is replaced. */
export async function saveView(request: Requester, name: string, query: SavedView["query"]): Promise<void> {
    await request("saveErrorView", { name, query });
}

export async function deleteView(request: Requester, id: number): Promise<void> {
    await request("deleteErrorView", id);
}

export async function addNote(request: Requester, id: number, text: string): Promise<void> {
    await request("addErrorNote", id, text);
}

export async function listProjects(request: Requester): Promise<ErrorProject[]> {
    const { projects } = await request<ServerReply & { projects: ErrorProject[] }>("getErrorProjects");
    return projects;
}

export async function getProject(request: Requester, id: number): Promise<ErrorProject> {
    const { project } = await request<ServerReply & { project: ErrorProject }>("getErrorProject", id);
    return project;
}

export async function addProject(request: Requester, input: ErrorProjectInput): Promise<SavedProject> {
    const { project } = await request<ServerReply & { project: SavedProject }>("addErrorProject", input);
    return project;
}

export async function saveProject(request: Requester, id: number, input: ErrorProjectInput): Promise<SavedProject> {
    const { project } = await request<ServerReply & { project: SavedProject }>("saveErrorProject", id, input);
    return project;
}

/** Give the project a new DSN key. The old DSN stops working at once. */
export async function resetProjectKey(request: Requester, id: number): Promise<void> {
    await request("resetErrorProjectKey", id);
}

/**
 * Make a source map upload token. The server keeps only its hash, so this is the one time it can be shown.
 * @throws Error when the server does not return a token
 */
export async function createUploadToken(request: Requester, id: number): Promise<string> {
    const { token } = await request<ServerReply & { token?: unknown }>("createErrorUploadToken", id);
    if (typeof token !== "string" || token === "") {
        throw new Error("The server did not return a token");
    }
    return token;
}

export async function deleteProject(request: Requester, id: number): Promise<void> {
    await request("deleteErrorProject", id);
}
