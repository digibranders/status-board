import { getTimeline, timelineRows } from "./incidents";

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

it("getTimeline() asks for the incident by its key", async () => {
    const request = jest.fn().mockResolvedValue({ ok: true, timeline: [{ id: 1, kind: "failed", body: "timeout", user: null, at }] });
    expect(await getTimeline(request, "7@2026-12-22 09:00:00")).toHaveLength(1);
    expect(request).toHaveBeenCalledWith("getOutage", "7@2026-12-22 09:00:00");
});
