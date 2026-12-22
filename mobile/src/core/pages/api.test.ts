import { ApiError, type Requester } from "../api/socketClient";
import {
    createStatusPage,
    deleteStatusPage,
    editPageUpdate,
    loadPageConfig,
    listUpdates,
    postFollowUp,
    postPageUpdate,
    resolvePageUpdate,
    saveStatusPageEdits,
    unpinPageUpdates,
} from "./api";
import type { PublicGroup } from "./types";

const config = { id: 12, slug: "storefront-status", title: "storefront-status", theme: "auto", icon: "/icon.svg", footerText: "Run by Kestrel", analyticsType: null, domainNameList: [] };

/** A fake requester that answers by event name and records every call */
function fakeRequest(replies: Record<string, unknown>): jest.Mock & Requester {
    return jest.fn(async (event: string) => {
        const reply = replies[event];
        if (reply instanceof Error) {
            throw reply;
        }
        return reply ?? { ok: true };
    }) as unknown as jest.Mock & Requester;
}
const events = (request: jest.Mock) => request.mock.calls.map((c) => c[0]);
const callOf = (request: jest.Mock, event: string) => request.mock.calls.find((c) => c[0] === event) as unknown[];

describe("createStatusPage()", () => {
    it("adds, reads and saves the page with the chosen monitors and theme", async () => {
        const request = fakeRequest({ addStatusPage: { ok: true, slug: "storefront-status" }, getStatusPage: { ok: true, config } });

        const result = await createStatusPage(request, { title: " Storefront ", slug: "storefront-status", theme: "dark", monitorIds: [3, 5] });

        expect(events(request)).toEqual(["addStatusPage", "getStatusPage", "saveStatusPage"]);
        expect(callOf(request, "addStatusPage")).toEqual(["addStatusPage", "Storefront", "storefront-status"]);
        const save = callOf(request, "saveStatusPage");
        expect(save[1]).toBe("storefront-status");
        expect(save[2]).toMatchObject({ title: "Storefront", theme: "dark", footerText: "Run by Kestrel" });
        expect(save[3]).toBe("/icon.svg");
        expect(save[4]).toEqual([{ name: "Services", monitorList: [{ id: 3 }, { id: 5 }] }]);
        expect(result).toEqual({ page: { id: 12, slug: "storefront-status", title: "Storefront", description: undefined, icon: "/icon.svg", published: undefined }, warning: null });
    });

    it("does not save when no monitors are chosen and the theme is the default", async () => {
        const request = fakeRequest({ addStatusPage: { ok: true, slug: "storefront-status" }, getStatusPage: { ok: true, config } });

        const result = await createStatusPage(request, { title: "Storefront", slug: "storefront-status", theme: "auto", monitorIds: [] });

        expect(events(request)).toEqual(["addStatusPage", "getStatusPage"]);
        expect(result.warning).toBeNull();
    });

    it("saves when only the theme changed", async () => {
        const request = fakeRequest({ addStatusPage: { ok: true }, getStatusPage: { ok: true, config } });

        await createStatusPage(request, { title: "Storefront", slug: "storefront-status", theme: "light", monitorIds: [] });

        expect(events(request)).toEqual(["addStatusPage", "getStatusPage", "saveStatusPage"]);
        expect(callOf(request, "saveStatusPage")[4]).toEqual([]);
    });

    it("throws when the page cannot be added and calls nothing else", async () => {
        const request = fakeRequest({ addStatusPage: new ApiError("Slug is already taken", "server") });

        await expect(createStatusPage(request, { title: "Storefront", slug: "taken", theme: "auto", monitorIds: [1] })).rejects.toThrow("Slug is already taken");
        expect(events(request)).toEqual(["addStatusPage"]);
    });

    it("returns the page with a warning when the save fails", async () => {
        const request = fakeRequest({ addStatusPage: { ok: true }, getStatusPage: { ok: true, config }, saveStatusPage: new ApiError("Invalid analytics type", "server") });

        const result = await createStatusPage(request, { title: "Storefront", slug: "storefront-status", theme: "auto", monitorIds: [3] });

        expect(result.page.slug).toBe("storefront-status");
        expect(result.warning).toBe("Invalid analytics type");
    });
});

describe("loadPageConfig()", () => {
    it("returns the config", async () => {
        const request = fakeRequest({ getStatusPage: { ok: true, config } });
        await expect(loadPageConfig(request, "storefront-status")).resolves.toEqual(config);
        expect(request).toHaveBeenCalledWith("getStatusPage", "storefront-status");
    });

    it("throws when the server sends no config", async () => {
        await expect(loadPageConfig(fakeRequest({ getStatusPage: { ok: true } }), "x")).rejects.toThrow("The server did not return the page");
    });
});

describe("saveStatusPageEdits()", () => {
    it("saves the fresh config with the edits and the merged groups", async () => {
        const request = fakeRequest({ getStatusPage: { ok: true, config }, saveStatusPage: { ok: true } });
        const groups: PublicGroup[] = [{ id: 4, name: "Core", monitorList: [{ id: 1, name: "Payments API" }, { id: 2, name: "Orders API" }] }];

        const summary = await saveStatusPageEdits(request, "storefront-status", groups, { title: " Storefront uptime ", theme: "dark", selected: [1, 7] });

        expect(events(request)).toEqual(["getStatusPage", "saveStatusPage"]);
        const save = callOf(request, "saveStatusPage");
        expect(save[1]).toBe("storefront-status");
        expect(save[2]).toMatchObject({ title: "Storefront uptime", theme: "dark", footerText: "Run by Kestrel" });
        expect(save[3]).toBe("/icon.svg");
        expect(save[4]).toEqual([
            { id: 4, name: "Core", monitorList: [{ id: 1 }] },
            { name: "Services", monitorList: [{ id: 7 }] },
        ]);
        expect(summary).toMatchObject({ id: 12, slug: "storefront-status", title: "Storefront uptime", icon: "/icon.svg" });
    });
});

describe("deleteStatusPage()", () => {
    it("emits deleteStatusPage with the slug", async () => {
        const request = fakeRequest({});
        await deleteStatusPage(request, "storefront-status");
        expect(request).toHaveBeenCalledWith("deleteStatusPage", "storefront-status");
    });
});

describe("page updates", () => {
    const incident = { id: 8, style: "danger", title: "Card payments are slow", content: "We are looking into it", pin: true, active: true, createdDate: "2026-12-03 08:00:00", lastUpdatedDate: null };

    it("posts a trimmed update and returns it", async () => {
        const request = fakeRequest({ postIncident: { ok: true, incident } });

        await expect(postPageUpdate(request, "storefront-status", { title: " Card payments are slow ", content: " We are looking into it ", style: "danger" })).resolves.toEqual(incident);
        expect(request).toHaveBeenCalledWith("postIncident", "storefront-status", { title: "Card payments are slow", content: "We are looking into it", style: "danger" });
    });

    it("does not call the server for an invalid update", async () => {
        const request = fakeRequest({});

        await expect(postPageUpdate(request, "s", { title: " ", content: "x", style: "info" })).rejects.toThrow("Enter a title");
        await expect(editPageUpdate(request, "s", 8, { title: "x", content: "", style: "info" })).rejects.toThrow("Enter a message");
        expect(request).not.toHaveBeenCalled();
    });

    it("throws when the server returns no update", async () => {
        const request = fakeRequest({ postIncident: { ok: true }, editIncident: { ok: true } });

        await expect(postPageUpdate(request, "s", { title: "a", content: "b", style: "info" })).rejects.toThrow("The server did not return the update");
        await expect(editPageUpdate(request, "s", 8, { title: "a", content: "b", style: "info" })).rejects.toThrow("The server did not return the update");
    });

    it("edits an update and keeps it pinned", async () => {
        const request = fakeRequest({ editIncident: { ok: true, incident } });

        await expect(editPageUpdate(request, "storefront-status", 8, { title: "Card payments are slow", content: "Fix is rolling out", style: "warning" })).resolves.toEqual(incident);
        expect(request).toHaveBeenCalledWith("editIncident", "storefront-status", 8, { title: "Card payments are slow", content: "Fix is rolling out", style: "warning", pin: true });
    });

    it("posts a follow-up and refuses an empty one", async () => {
        const request = fakeRequest({ postIncidentUpdate: { ok: true, incident } });

        await expect(postFollowUp(request, "storefront-status", 8, { state: "monitoring", body: " A fix is in place. " })).resolves.toEqual(incident);
        expect(request).toHaveBeenCalledWith("postIncidentUpdate", "storefront-status", 8, { state: "monitoring", body: "A fix is in place." });
        await expect(postFollowUp(request, "s", 8, { state: "monitoring", body: " " })).rejects.toThrow("Enter a message");
    });

    it("lists past updates from a cursor", async () => {
        const request = fakeRequest({ getIncidentHistory: { ok: true, incidents: [incident], total: 1, nextCursor: null, hasMore: false } });

        await expect(listUpdates(request, "storefront-status", "2026-12-01 10:00:00")).resolves.toEqual({ incidents: [incident], nextCursor: null, hasMore: false });
        expect(request).toHaveBeenCalledWith("getIncidentHistory", "storefront-status", "2026-12-01 10:00:00");
    });

    it("resolves an update", async () => {
        const resolved = { ...incident, active: false, pin: false };
        const request = fakeRequest({ resolveIncident: { ok: true, incident: resolved } });

        await expect(resolvePageUpdate(request, "storefront-status", 8)).resolves.toEqual(resolved);
        expect(request).toHaveBeenCalledWith("resolveIncident", "storefront-status", 8);
    });

    it("throws when resolve returns no update", async () => {
        await expect(resolvePageUpdate(fakeRequest({ resolveIncident: { ok: true } }), "s", 8)).rejects.toThrow("The server did not return the update");
    });

    it("unpins the updates of a page", async () => {
        const request = fakeRequest({});
        await unpinPageUpdates(request, "storefront-status");
        expect(request).toHaveBeenCalledWith("unpinIncident", "storefront-status");
    });
});
