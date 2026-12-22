import { ApiError } from "../api/socketClient";
import { createPublicPageClient } from "./publicClient";

function reply(status: number, body: unknown, json = true): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: json ? async () => body : async () => Promise.reject(new SyntaxError("Unexpected token")),
    } as unknown as Response;
}

const SERVER = "https://status.example.com";

describe("createPublicPageClient()", () => {
    it("gets the page with the cache bypass header", async () => {
        const page = { config: { slug: "storefront-status", title: "Storefront", theme: "auto" }, incidents: [], publicGroupList: [] };
        const fetchImpl = jest.fn().mockResolvedValue(reply(200, page));

        await expect(createPublicPageClient(SERVER, fetchImpl).getPage("storefront-status")).resolves.toEqual(page);
        expect(fetchImpl).toHaveBeenCalledWith(`${SERVER}/api/status-page/storefront-status`, { headers: { "x-apicache-bypass": "1" } });
    });

    it("gets the heartbeats with the cache bypass header", async () => {
        const beats = { heartbeatList: { "7": [{ status: 1, time: "2026-12-03 09:00:00" }] }, uptimeList: { "7_24": 0.9983 } };
        const fetchImpl = jest.fn().mockResolvedValue(reply(200, beats));

        await expect(createPublicPageClient(SERVER, fetchImpl).getHeartbeats("storefront-status")).resolves.toEqual(beats);
        expect(fetchImpl).toHaveBeenCalledWith(`${SERVER}/api/status-page/heartbeat/storefront-status`, { headers: { "x-apicache-bypass": "1" } });
    });

    it("sends the session token, which opens a page behind a password", async () => {
        const fetchImpl = jest.fn().mockResolvedValue(reply(200, {}));
        await createPublicPageClient(SERVER, fetchImpl, "tok").getPage("kestrel");
        expect(fetchImpl.mock.calls[0]?.[1]).toEqual({ headers: { "x-apicache-bypass": "1", Authorization: "Bearer tok" } });
    });

    it("encodes the slug", async () => {
        const fetchImpl = jest.fn().mockResolvedValue(reply(200, {}));
        await createPublicPageClient(SERVER, fetchImpl).getPage("a b");
        expect(fetchImpl.mock.calls[0]?.[0]).toBe(`${SERVER}/api/status-page/a%20b`);
    });

    it("reports an unreachable server as a network error", async () => {
        const fetchImpl = jest.fn().mockRejectedValue(new TypeError("Network request failed"));
        const error = await createPublicPageClient(SERVER, fetchImpl).getPage("x").catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiError);
        expect(error).toMatchObject({ code: "network", message: "Can't reach the server. Check the address and your connection." });
    });

    it("words a 404 as a missing page", async () => {
        const fetchImpl = jest.fn().mockResolvedValue(reply(404, { status: "fail", msg: "Status Page Not Found" }));
        const error = await createPublicPageClient(SERVER, fetchImpl).getHeartbeats("gone").catch((e: unknown) => e);

        expect(error).toMatchObject({ code: "server", message: "This status page was not found" });
    });

    it("uses the server message for other failures", async () => {
        const fetchImpl = jest.fn().mockResolvedValue(reply(403, { status: "fail", msg: "Domain not allowed" }));
        const error = await createPublicPageClient(SERVER, fetchImpl).getPage("x").catch((e: unknown) => e);

        expect(error).toMatchObject({ code: "server", message: "Domain not allowed" });
    });

    it("falls back to the status code when the body is not JSON", async () => {
        const fetchImpl = jest.fn().mockResolvedValue(reply(500, null, false));
        const error = await createPublicPageClient(SERVER, fetchImpl).getPage("x").catch((e: unknown) => e);

        expect(error).toMatchObject({ code: "server", message: "The request failed (500)" });
    });
});
