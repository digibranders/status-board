import type { Requester } from "../api/socketClient";
import {
    addServer,
    deleteServer,
    deleteServerApp,
    deleteServerProject,
    getFleet,
    getServer,
    getServerProjectEvents,
    getServerProjects,
    getServerSeries,
    getServerStacked,
    previewServerRules,
    renameServer,
    reorderServerApps,
    reorderServerProjects,
    retireServerWorkload,
    rotateServerToken,
    saveServerApp,
    saveServerProject,
    suggestServerProjects,
} from "./api";

function mockRequest(reply: Record<string, unknown> = {}): { calls: unknown[][]; request: Requester } {
    const calls: unknown[][] = [];
    const request = (async (...args: unknown[]) => {
        calls.push(args);
        return { ok: true, ...reply };
    }) as Requester;
    return { calls, request };
}

describe("servers socket API", () => {
    it("reads fleet, server detail, series, stacked, projects, events, suggestions and rule previews", async () => {
        const fleet = mockRequest({ servers: [{ id: 1, name: "prod-1" }], totals: { online: 1, total: 1, projectsDown: 0, hottest: null } });
        expect((await getFleet(fleet.request)).servers).toHaveLength(1);
        expect(fleet.calls[0]).toEqual(["getFleet"]);

        const srv = mockRequest({ server: { id: 1, name: "prod-1" } });
        expect((await getServer(srv.request, 1)).name).toBe("prod-1");
        expect(srv.calls[0]).toEqual(["getServer", 1]);

        const ser = mockRequest({ resolution: 1, points: [] });
        await getServerSeries(ser.request, 1, { scope: 0, range: "24h" });
        expect(ser.calls[0]).toEqual(["getServerSeries", 1, { scope: 0, range: "24h" }]);

        const stk = mockRequest({ resolution: 1, series: [], host: [], capacity: null });
        await getServerStacked(stk.request, 1, { range: "6h", metric: "cpu", by: "app", projectId: 3 });
        expect(stk.calls[0]).toEqual(["getServerStacked", 1, { range: "6h", metric: "cpu", by: "app", projectId: 3 }]);

        const proj = mockRequest({ projects: [], unassigned: {}, hostCpu: 0, hostMem: 0 });
        await getServerProjects(proj.request, 1);
        expect(proj.calls[0]).toEqual(["getServerProjects", 1]);

        const ev = mockRequest({ project: { id: 2 }, apps: [], other: null, events: [], workloads: [] });
        await getServerProjectEvents(ev.request, 1, 2);
        expect(ev.calls[0]).toEqual(["getServerProjectEvents", 1, 2]);

        const sug = mockRequest({ suggestions: [{ name: "web", rules: [], workloadKeys: [] }] });
        expect(await suggestServerProjects(sug.request, 1)).toHaveLength(1);

        const prev = mockRequest({ count: 2, names: ["a", "b"] });
        expect(await previewServerRules(prev.request, 1, [{ type: "unit", pattern: "web*" }])).toEqual({ count: 2, names: ["a", "b"] });
    });

    it("writes server, project, workload and app mutations", async () => {
        const added = mockRequest({ server: { id: 5, name: "web-1" }, token: "tok_123" });
        expect(await addServer(added.request, "web-1")).toEqual({ server: { id: 5, name: "web-1" }, token: "tok_123" });

        const ren = mockRequest();
        await renameServer(ren.request, 5, "web-2");
        expect(ren.calls[0]).toEqual(["renameServer", 5, "web-2"]);

        const rot = mockRequest({ token: "tok_new" });
        expect(await rotateServerToken(rot.request, 5)).toBe("tok_new");

        const badRot = mockRequest({ token: "" });
        await expect(rotateServerToken(badRot.request, 5)).rejects.toThrow("The server did not return a token");

        const del = mockRequest();
        await deleteServer(del.request, 5);
        expect(del.calls[0]).toEqual(["deleteServer", 5]);

        const sp = mockRequest({ project: { id: 9 } });
        expect(await saveServerProject(sp.request, 5, { name: "api", rules: [{ type: "unit", pattern: "api*" }] })).toBe(9);

        const dp = mockRequest();
        await deleteServerProject(dp.request, 5, 9);
        expect(dp.calls[0]).toEqual(["deleteServerProject", 5, 9]);

        const rp = mockRequest();
        await reorderServerProjects(rp.request, 5, [9, 8]);
        expect(rp.calls[0]).toEqual(["reorderServerProjects", 5, [9, 8]]);

        const ret = mockRequest();
        await retireServerWorkload(ret.request, 5, "systemd:api.service");
        expect(ret.calls[0]).toEqual(["retireServerWorkload", 5, "systemd:api.service"]);

        const sa = mockRequest({ app: { id: 12 } });
        expect(await saveServerApp(sa.request, 5, 9, { name: "worker", rules: [{ type: "unit", pattern: "worker*" }] })).toBe(12);

        const da = mockRequest();
        await deleteServerApp(da.request, 5, 9, 12);
        expect(da.calls[0]).toEqual(["deleteServerApp", 5, 9, 12]);

        const ra = mockRequest();
        await reorderServerApps(ra.request, 5, 9, [12, 13]);
        expect(ra.calls[0]).toEqual(["reorderServerApps", 5, 9, [12, 13]]);
    });
});
