import { buildDsn, highlights, isLibraryFrame, issueMarks, newestFirst, parseServerTime, shortRelease } from "./view";
import type { ErrorEvent, ExceptionValue, Frame } from "./types";

const frame = (overrides: Partial<Frame> = {}): Frame => ({
    filename: "app/cart/CartLine.tsx",
    abs_path: "",
    module: "",
    function: "CartLine",
    pre_context: [],
    post_context: [],
    ...overrides,
});

const exception = (type: string, frames: Frame[]): ExceptionValue => ({ type, value: `${type} happened`, module: "", handled: true, frames });

function event(overrides: Partial<ErrorEvent> = {}): ErrorEvent {
    return {
        eventId: "9f3b",
        level: "error",
        platform: "javascript",
        environment: "",
        release: "",
        serverName: "",
        transaction: "",
        logger: "",
        message: "",
        exceptions: [],
        breadcrumbs: [],
        request: null,
        user: null,
        tags: {},
        contexts: {},
        extra: {},
        sdk: "",
        receivedAt: "2026-12-10 08:02:11",
        ...overrides,
    };
}

describe("parseServerTime()", () => {
    it("reads the stored UTC time as milliseconds", () => {
        expect(parseServerTime("2026-12-10 08:02:11")).toBe(Date.UTC(2026, 11, 10, 8, 2, 11));
    });

    it("reads a time with milliseconds", () => {
        expect(parseServerTime("2026-12-10 08:02:11.250")).toBe(Date.UTC(2026, 11, 10, 8, 2, 11, 250));
    });

    it("gives NaN for text that is not a time", () => {
        expect(parseServerTime("")).toBeNaN();
        expect(parseServerTime("yesterday")).toBeNaN();
    });
});

describe("issueMarks()", () => {
    const now = Date.UTC(2026, 11, 10, 12, 0, 0);
    const base = { firstSeen: "2026-12-08 10:15:00", regressed: false, handled: true };

    it("marks an issue first seen under 7 days ago as new", () => {
        expect(issueMarks(base, now).isNew).toBe(true);
        expect(issueMarks({ ...base, firstSeen: "2026-12-03 12:00:01" }, now).isNew).toBe(true);
    });

    it("does not mark an issue first seen 7 days ago or more", () => {
        expect(issueMarks({ ...base, firstSeen: "2026-12-03 12:00:00" }, now).isNew).toBe(false);
        expect(issueMarks({ ...base, firstSeen: "2026-11-01 09:00:00" }, now).isNew).toBe(false);
    });

    it("does not mark an issue whose time cannot be read", () => {
        expect(issueMarks({ ...base, firstSeen: "" }, now).isNew).toBe(false);
    });

    it("passes on regressed and flags an unhandled error", () => {
        expect(issueMarks({ ...base, regressed: true, handled: false }, now)).toEqual({ isNew: true, regressed: true, unhandled: true });
        expect(issueMarks(base, now)).toEqual({ isNew: true, regressed: false, unhandled: false });
    });
});

describe("newestFirst()", () => {
    it("reverses the exceptions and the frames of each without changing the input", () => {
        const input = [
            exception("Error", [frame({ function: "main" }), frame({ function: "load" })]),
            exception("TypeError", [frame({ function: "a" }), frame({ function: "b" }), frame({ function: "c" })]),
        ];
        const copy = structuredClone(input);

        const result = newestFirst(input);

        expect(result.map((e) => e.type)).toEqual(["TypeError", "Error"]);
        expect(result[0]?.frames.map((f) => f.function)).toEqual(["c", "b", "a"]);
        expect(result[1]?.frames.map((f) => f.function)).toEqual(["load", "main"]);
        expect(input).toEqual(copy);
    });
});

describe("isLibraryFrame()", () => {
    it("is true only when the SDK said the frame is not part of the app", () => {
        expect(isLibraryFrame(frame({ in_app: false }))).toBe(true);
        expect(isLibraryFrame(frame({ in_app: true }))).toBe(false);
        expect(isLibraryFrame(frame())).toBe(false);
    });
});

describe("shortRelease()", () => {
    it("cuts a 40 character commit hash to 8 and leaves other releases alone", () => {
        expect(shortRelease("e5f6a7b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e")).toBe("e5f6a7b8");
        expect(shortRelease("storefront@2.14.0")).toBe("storefront@2.14.0");
    });
});

describe("highlights()", () => {
    it("lists what the event knows and leaves out the empty ones", () => {
        const result = highlights(
            event({
                environment: "production",
                release: "e5f6a7b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e",
                request: { url: "https://shop.kestrel.example/cart" },
                transaction: "/cart",
                user: { email: "meera@kestrel.example", id: "u_88" },
                contexts: {
                    browser: { name: "Chrome", version: "131.0" },
                    client_os: { name: "Android", version: "15" },
                    os: { name: "Linux" },
                    device: { type: "mobile" },
                },
                serverName: "web-2",
                sdk: "sentry.javascript.nextjs 9.1.0",
            })
        );

        expect(result).toEqual([
            { label: "Environment", value: "production" },
            { label: "Release", value: "e5f6a7b8" },
            { label: "URL", value: "https://shop.kestrel.example/cart" },
            { label: "Transaction", value: "/cart" },
            { label: "User", value: "meera@kestrel.example" },
            { label: "Browser", value: "Chrome 131.0" },
            { label: "System", value: "Android 15" },
            { label: "Device", value: "mobile" },
            { label: "Server", value: "web-2" },
            { label: "SDK", value: "sentry.javascript.nextjs 9.1.0" },
        ]);
    });

    it("returns nothing for an event with no details", () => {
        expect(highlights(event())).toEqual([]);
    });

    it("falls back from the user's email to id to username, and from client_os to os to runtime", () => {
        expect(highlights(event({ user: { id: "u_88", username: "meera" } }))).toEqual([{ label: "User", value: "u_88" }]);
        expect(highlights(event({ user: { username: "meera" } }))).toEqual([{ label: "User", value: "meera" }]);
        expect(highlights(event({ contexts: { runtime: { name: "node", version: "24.1" } } }))).toEqual([{ label: "System", value: "node 24.1" }]);
    });

    it("ignores values that are not text, because event data is untrusted", () => {
        const result = highlights(
            event({
                request: { url: { evil: true } },
                user: { email: ["a"], id: 4012 },
                contexts: { browser: "Chrome", device: { type: { x: 1 } } },
            })
        );

        expect(result).toEqual([{ label: "User", value: "4012" }]);
    });
});

describe("buildDsn()", () => {
    const project = { id: 7, publicKey: "3f9c2a7be1d84c0f9a6b5d2e7c1a4f80" };

    it("puts the key before the host and the project id last", () => {
        expect(buildDsn("https://status.kestrel.example", project)).toBe("https://3f9c2a7be1d84c0f9a6b5d2e7c1a4f80@status.kestrel.example/7");
    });

    it("keeps a port and a path, and drops trailing slashes", () => {
        expect(buildDsn("http://192.168.1.20:3001/", project)).toBe("http://3f9c2a7be1d84c0f9a6b5d2e7c1a4f80@192.168.1.20:3001/7");
        expect(buildDsn("https://tools.kestrel.example/status/", project)).toBe("https://3f9c2a7be1d84c0f9a6b5d2e7c1a4f80@tools.kestrel.example/status/7");
    });

    it("throws for an address that is not http or https", () => {
        expect(() => buildDsn("ftp://status.kestrel.example", project)).toThrow("The server address is not valid");
        expect(() => buildDsn("", project)).toThrow("The server address is not valid");
    });
});
