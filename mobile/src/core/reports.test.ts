import { addMonths, getClientReport, listClientReports, summarizeOutages, uptimeText, verdictOf, type ReportOutage } from "./reports";

const at = (time: string) => Date.parse(`2026-12-10T${time}Z`);
const outage = (over: Partial<ReportOutage>): ReportOutage => ({
    monitorId: 1,
    monitorName: "Shop",
    startedAt: "2026-12-10 10:00:00",
    resolvedAt: "2026-12-10 10:10:00",
    ackedAt: null,
    ...over,
});
const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body }) as Response;

describe("summarizeOutages()", () => {
    it("averages the times and counts outages at the same time once for the time between them", () => {
        const summary = summarizeOutages(
            [
                outage({ ackedAt: "2026-12-10 10:02:00" }),
                outage({ monitorId: 2, monitorName: "Blog", startedAt: "2026-12-10 10:05:00", resolvedAt: "2026-12-10 10:25:00" }),
                outage({ startedAt: "2026-12-10 11:30:00", resolvedAt: null }),
            ],
            at("10:00:00"),
            at("12:00:00")
        );

        expect(summary.count).toBe(3);
        expect(summary.toAcknowledge).toBe(2 * 60_000);
        expect(summary.toRecover).toBe(15 * 60_000);
        // 120 minutes, less 25 and 30 minutes down, over two stretches
        expect(summary.between).toBe(32.5 * 60_000);
        expect(summary.monitors).toEqual([
            { id: 1, name: "Shop", count: 2, downMs: 40 * 60_000 },
            { id: 2, name: "Blog", count: 1, downMs: 20 * 60_000 },
        ]);
    });

    it("knows nothing without outages", () => {
        expect(summarizeOutages([], 0, 1000)).toEqual({ count: 0, toAcknowledge: null, toRecover: null, between: null, monitors: [] });
    });
});

it("cuts uptime to three decimals, so a month with an outage never reads 100%", () => {
    expect(uptimeText(99.99996)).toBe("99.999%");
    expect(uptimeText(100)).toBe("100%");
    expect(uptimeText(null)).toBe("-");
});

it("steps over the end of a year", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
});

it("says whether the target holds, for a finished month and one that is running", () => {
    const promise = { uptime: 99.95, downMs: 0, budgetMs: 1, leftMs: 1, met: true };
    expect(verdictOf({ promise, target: 99.9, finished: true })).toBe("The uptime target of 99.9% was met.");
    expect(verdictOf({ promise: { ...promise, met: false }, target: 99.9, finished: true })).toBe("The uptime target of 99.9% was missed.");
    expect(verdictOf({ promise, target: 99.9, finished: false })).toBe("Downtime so far is within what the 99.9% target allows for the whole month.");
    expect(verdictOf({ promise: null, target: 99.9, finished: false })).toBe("Nothing was checked in this month.");
});

describe("getClientReport()", () => {
    it("asks for the month and returns the report", async () => {
        const fetchImpl = jest.fn().mockResolvedValue(reply(200, { ok: true, report: { brand: "Kestrel" } }));

        await expect(getClientReport("https://s.example.com", "abc", "2026-11", fetchImpl)).resolves.toEqual({ brand: "Kestrel" });
        expect(fetchImpl).toHaveBeenCalledWith("https://s.example.com/api/brand-report/abc?month=2026-11");
        await getClientReport("https://s.example.com", "abc", null, fetchImpl);
        expect(fetchImpl).toHaveBeenLastCalledWith("https://s.example.com/api/brand-report/abc");
    });

    it("passes on what the server says, and copes with a reply that is not a report", async () => {
        const refused = jest.fn().mockResolvedValue(reply(404, { ok: false, msg: "This report link no longer works" }));
        await expect(getClientReport("https://s.example.com", "abc", null, refused)).rejects.toThrow("This report link no longer works");

        const page = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => Promise.reject(new SyntaxError("<")) });
        await expect(getClientReport("https://s.example.com", "abc", null, page)).rejects.toThrow("The report could not be loaded");
    });
});

it("lists the client reports", async () => {
    const request = jest.fn().mockResolvedValue({ ok: true, reports: [{ id: 1, brand: "Kestrel" }] });
    await expect(listClientReports(request)).resolves.toEqual([{ id: 1, brand: "Kestrel" }]);
    expect(request).toHaveBeenCalledWith("getBrandReports");
});
