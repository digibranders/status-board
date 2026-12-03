import { normalizeServerUrl } from "./serverUrl";

describe("normalizeServerUrl()", () => {
    it("adds https and removes a trailing slash, query and fragment", () => {
        expect(normalizeServerUrl("status.example.com")).toBe("https://status.example.com");
        expect(normalizeServerUrl("https://status.example.com/")).toBe("https://status.example.com");
        expect(normalizeServerUrl("https://status.example.com/?a=1#b")).toBe("https://status.example.com");
    });

    it("keeps a path prefix and a port", () => {
        expect(normalizeServerUrl("https://example.com:8443/status-board/")).toBe("https://example.com:8443/status-board");
    });

    it("allows plain http only for local and private network servers", () => {
        expect(normalizeServerUrl("http://192.168.1.20:3001")).toBe("http://192.168.1.20:3001");
        expect(normalizeServerUrl("localhost:3001")).toBe("http://localhost:3001");
        expect(normalizeServerUrl("http://10.0.0.5")).toBe("http://10.0.0.5");
        expect(normalizeServerUrl("http://nas.local:3001")).toBe("http://nas.local:3001");
        expect(() => normalizeServerUrl("http://status.example.com")).toThrow("Use https:// for a server on the internet");
    });

    it("rejects empty input and other schemes", () => {
        expect(() => normalizeServerUrl("  ")).toThrow("Enter your server address");
        expect(() => normalizeServerUrl("ftp://example.com")).toThrow("Enter an address that starts with https://");
    });
});
