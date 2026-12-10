import type { Requester } from "../api/socketClient";
import {
    addNote,
    addProject,
    createUploadToken,
    deleteProject,
    getIssue,
    getProject,
    listIssues,
    listProjects,
    resetProjectKey,
    saveProject,
    updateIssues,
} from "./api";
import type { ErrorProjectInput, IssueFilter } from "./types";

/** A fake requester that answers every event with `reply` and records the calls */
function fakeRequest(reply: Record<string, unknown> = {}): jest.Mock & Requester {
    return jest.fn(async () => ({ ok: true, ...reply })) as unknown as jest.Mock & Requester;
}

const filter: IssueFilter = { status: "unresolved", projectId: 7, search: "sku", sort: "lastSeen", trend: "24h" };
const input: ErrorProjectInput = { name: "Storefront web", platform: "nextjs", monitorId: 12, alertMode: "new", notificationIds: [3, 5] };

describe("issues", () => {
    it("listIssues sends getErrorIssues with the filter and returns issues and environments", async () => {
        const request = fakeRequest({ issues: [{ id: 41 }], environments: ["production", "staging"] });

        const result = await listIssues(request, filter);

        expect(request).toHaveBeenCalledWith("getErrorIssues", filter);
        expect(result).toEqual({ issues: [{ id: 41 }], environments: ["production", "staging"] });
    });

    it("getIssue sends the id and the stored event row, or null for the newest", async () => {
        const detail = { issue: { id: 41 }, event: null, firstId: null, olderId: null, newerId: null, latestId: null, daily: [], tags: [], activity: [] };
        const request = fakeRequest(detail);

        const result = await getIssue(request, 41);
        await getIssue(request, 41, 903);

        expect(request).toHaveBeenNthCalledWith(1, "getErrorIssue", 41, null);
        expect(request).toHaveBeenNthCalledWith(2, "getErrorIssue", 41, 903);
        expect(result).toEqual(detail);
    });

    it("updateIssues sends the ids and the action", async () => {
        const request = fakeRequest();

        await updateIssues(request, [41, 42], "resolved");
        await updateIssues(request, [41], "delete");

        expect(request).toHaveBeenNthCalledWith(1, "updateErrorIssues", [41, 42], "resolved");
        expect(request).toHaveBeenNthCalledWith(2, "updateErrorIssues", [41], "delete");
    });

    it("addNote sends the issue id and the text", async () => {
        const request = fakeRequest();

        await addNote(request, 41, "Caused by the cart migration");

        expect(request).toHaveBeenCalledWith("addErrorNote", 41, "Caused by the cart migration");
    });
});

describe("projects", () => {
    it("listProjects returns the projects", async () => {
        const request = fakeRequest({ projects: [{ id: 7 }] });

        expect(await listProjects(request)).toEqual([{ id: 7 }]);
        expect(request).toHaveBeenCalledWith("getErrorProjects");
    });

    it("getProject, addProject and saveProject return the project", async () => {
        const request = fakeRequest({ project: { id: 7, name: "Storefront web" } });

        expect(await getProject(request, 7)).toEqual({ id: 7, name: "Storefront web" });
        expect(await addProject(request, input)).toEqual({ id: 7, name: "Storefront web" });
        expect(await saveProject(request, 7, input)).toEqual({ id: 7, name: "Storefront web" });

        expect(request).toHaveBeenNthCalledWith(1, "getErrorProject", 7);
        expect(request).toHaveBeenNthCalledWith(2, "addErrorProject", input);
        expect(request).toHaveBeenNthCalledWith(3, "saveErrorProject", 7, input);
    });

    it("resetProjectKey and deleteProject send the project id", async () => {
        const request = fakeRequest();

        await resetProjectKey(request, 7);
        await deleteProject(request, 7);

        expect(request).toHaveBeenNthCalledWith(1, "resetErrorProjectKey", 7);
        expect(request).toHaveBeenNthCalledWith(2, "deleteErrorProject", 7);
    });

    it("createUploadToken returns the token string", async () => {
        const request = fakeRequest({ token: "sbt_9f2c" });

        expect(await createUploadToken(request, 7)).toBe("sbt_9f2c");
        expect(request).toHaveBeenCalledWith("createErrorUploadToken", 7);
    });

    it("createUploadToken rejects a reply without a token", async () => {
        await expect(createUploadToken(fakeRequest({}), 7)).rejects.toThrow("The server did not return a token");
    });
});
