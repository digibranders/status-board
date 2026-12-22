import { evidenceRows, getIncidentDetail, incidentHeadline, screenshotUrl, timelineRows } from "./incidents";

const at = "2026-12-22 09:00:00";

describe("timelineRows()", () => {
    it("names who acted and lists the places of a region check", () => {
        expect(
            timelineRows([
                { id: 1, kind: "confirmed", body: '[{"place":"Paris, FR","ok":true,"status":200},{"place":"Mumbai, IN","ok":false,"status":null}]', user: null, at },
                { id: 2, kind: "acknowledged", body: "", user: "meera", at },
                { id: 3, kind: "route", body: "Frankfurt\n1. 10.0.0.1", user: null, at },
            ])
        ).toEqual([
            { id: 1, label: "Also failing from other places", detail: "Paris, FR: 200. Mumbai, IN: no answer", mono: false, at },
            { id: 2, label: "Acknowledged, meera", detail: "", mono: false, at },
            { id: 3, label: "Route from a place that could not reach it", detail: "Frankfurt\n1. 10.0.0.1", mono: true, at },
        ]);
    });

    it("leaves out deliveries and kinds it does not know, and survives a body that is not JSON", () => {
        const rows = timelineRows([
            { id: 1, kind: "delivered", body: "", user: null, at },
            { id: 2, kind: "future", body: "", user: null, at },
            { id: 3, kind: "local", body: "Mumbai", user: null, at },
        ]);
        expect(rows.map(({ id, detail }) => [id, detail])).toEqual([[3, ""]]);
    });
});

it("getIncidentDetail() asks by key and fills in what an answer leaves out", async () => {
    const request = jest.fn().mockResolvedValue({ ok: true, incident: { id: 3 }, timeline: [{ id: 1, kind: "failed", body: "timeout", user: null, at }] });
    expect(await getIncidentDetail(request, "7@2026-12-22 09:00:00")).toMatchObject({ evidence: null, runbook: "", nearby: [], similar: 0, timeline: [{ label: "Check failed" }] });
    expect(request).toHaveBeenCalledWith("getOutage", "7@2026-12-22 09:00:00");
});

it("evidenceRows() keeps only what was recorded", () => {
    expect(evidenceRows(null)).toEqual([]);
    expect(evidenceRows({ httpStatus: 502, code: null, elapsedMs: 0, headers: { server: "nginx" } })).toEqual([
        { name: "HTTP status", value: "502" },
        { name: "Check took", value: "0 ms" },
        { name: "server", value: "nginx" },
    ]);
});

it("screenshotUrl() accepts only a plain file name", () => {
    const url = (screenshot: string | boolean) => screenshotUrl("https://status.example.com", { screenshot });
    expect(url("outage-4.png")).toBe("https://status.example.com/screenshots/outage-4.png");
    expect(url(true)).toBeNull();
    expect(url("../api/x.png")).toBeNull();
});

it("incidentHeadline() tells slow from down and open from over", () => {
    expect(incidentHeadline({ kind: "down", resolvedAt: null }, "4 min")).toBe("Down for 4 min");
    expect(incidentHeadline({ resolvedAt: at }, "4 min")).toBe("Was down for 4 min");
    expect(incidentHeadline({ kind: "slow", resolvedAt: null }, "4 min")).toBe("Slow for 4 min");
});
