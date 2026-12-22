import { getVitals, vitalText } from "./vitals";

it("writes each number in its own unit", () => {
    expect(vitalText("lcp", { samples: 4, p75: 2481.4, rating: "good" })).toBe("2.5 s");
    expect(vitalText("inp", { samples: 4, p75: 187.6, rating: "good" })).toBe("188 ms");
    expect(vitalText("cls", { samples: 4, p75: 0.104, rating: "fair" })).toBe("0.10");
    expect(vitalText("cls", undefined)).toBe("No data");
});

it("loads the numbers of a project", async () => {
    const request = jest.fn().mockResolvedValue({ ok: true, total: {}, daily: [], pages: [] });
    await expect(getVitals(request, 7, 30)).resolves.toEqual({ total: {}, daily: [], pages: [] });
    expect(request).toHaveBeenCalledWith("getWebVitals", 7, 30);
});
