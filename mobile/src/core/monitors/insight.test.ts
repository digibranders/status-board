import { chartPoints, getResponseChart, parseCertificate } from "./insight";

describe("chartPoints()", () => {
    it("turns the order around and leaves a gap where nothing answered", () => {
        expect(
            chartPoints([
                { timestamp: 120, up: 0, avgPing: null },
                { timestamp: 60, up: 2, avgPing: 80 },
            ])
        ).toEqual([
            { ts: 60, value: 80 },
            { ts: 120, value: null },
        ]);
    });

    it("averages by the number of checks when there are too many points", () => {
        const buckets = Array.from({ length: 240 }, (_, i) => ({ timestamp: i * 60, up: i % 2 ? 3 : 1, avgPing: i % 2 ? 100 : 200 }));
        const points = chartPoints(buckets);
        expect(points).toHaveLength(120);
        expect(points[0]).toEqual({ ts: 0, value: 125 });
    });

    it("has no points without data", () => {
        expect(chartPoints([])).toEqual([]);
    });
});

it("asks for the chosen range in unix seconds", async () => {
    const request = jest.fn().mockResolvedValue({ ok: true, data: [] });
    await getResponseChart(request, 4, "7d", 1_000_000_000_000);
    expect(request).toHaveBeenCalledWith("getMonitorChartData", 4, 1_000_000_000 - 7 * 86400, 1_000_000_000);
});

it("reads a certificate and ignores text without one", () => {
    expect(parseCertificate(JSON.stringify({ valid: true, certInfo: { daysRemaining: 40, validTo: "2027-01-31T00:00:00.000Z" } }))).toEqual({
        valid: true,
        daysRemaining: 40,
        validTo: "2027-01-31T00:00:00.000Z",
    });
    expect(parseCertificate("null")).toBeNull();
    expect(parseCertificate("{}")).toBeNull();
});
