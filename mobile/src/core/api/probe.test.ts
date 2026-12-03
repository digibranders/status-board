import { probeServer } from "./probe";

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

describe("probeServer()", () => {
    it("accepts a server that answers the public entry page", async () => {
        const calls: string[] = [];
        const fetchImpl = async (url: string) => {
            calls.push(url);
            return ok({ type: "entryPage", entryPage: "dashboard" });
        };

        await expect(probeServer("https://status.example.com", fetchImpl as never)).resolves.toBeUndefined();
        expect(calls).toEqual(["https://status.example.com/api/entry-page"]);
    });

    it("rejects an address that answers with an error status", async () => {
        const fetchImpl = async () => ({ ok: false, status: 404, json: async () => ({}) });

        await expect(probeServer("https://example.com", fetchImpl as never)).rejects.toThrow(
            "That address did not answer like a Status Board server."
        );
    });

    it("rejects an address that answers with something other than the entry page", async () => {
        const fetchImpl = async () => ok({ hello: "world" });

        await expect(probeServer("https://example.com", fetchImpl as never)).rejects.toThrow(
            "That address did not answer like a Status Board server."
        );
    });

    it("explains a network failure", async () => {
        const fetchImpl = async () => {
            throw new TypeError("Network request failed");
        };

        await expect(probeServer("https://example.com", fetchImpl as never)).rejects.toThrow(
            "Can't reach that address. Check it and your connection."
        );
    });

    it("gives up after the timeout", async () => {
        const fetchImpl = (_url: string, init: RequestInit) =>
            new Promise((_resolve, reject) => {
                init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
            });

        await expect(probeServer("https://example.com", fetchImpl as never, 20)).rejects.toThrow(
            "Can't reach that address. Check it and your connection."
        );
    });
});
