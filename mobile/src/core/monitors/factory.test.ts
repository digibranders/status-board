import { newMonitor, retriesFromChecks, suggestName, validateNewMonitor, type NewMonitorInput } from "./factory";

const base: NewMonitorInput = {
    type: "http",
    name: "Storefront",
    address: "https://shop.kestrel.dev",
    intervalSeconds: 300,
    confirmChecks: 2,
    severity: "critical",
    notificationIds: [1, 3],
};

const token = () => "t".repeat(32);

describe("retriesFromChecks()", () => {
    it("treats the number of checks as retries plus the first failed check", () => {
        expect(retriesFromChecks(1)).toBe(0);
        expect(retriesFromChecks(2)).toBe(1);
        expect(retriesFromChecks(3)).toBe(2);
    });
});

describe("suggestName()", () => {
    it("uses the host of an address", () => {
        expect(suggestName("https://shop.kestrel.dev/path?x=1")).toBe("shop.kestrel.dev");
        expect(suggestName("db.internal")).toBe("db.internal");
        expect(suggestName("")).toBe("");
    });
});

describe("newMonitor()", () => {
    it("builds a website monitor with the full object the server's add event expects", () => {
        const monitor = newMonitor(base, token);

        expect(monitor).toMatchObject({
            type: "http",
            name: "Storefront",
            url: "https://shop.kestrel.dev",
            method: "GET",
            interval: 300,
            maxretries: 1,
            retryInterval: 60,
            resendInterval: 0,
            severity: "critical",
            accepted_statuscodes: ["200-299"],
            maxredirects: 10,
            ignoreTls: false,
            upsideDown: false,
            conditions: [],
            kafkaProducerBrokers: [],
            kafkaProducerSaslOptions: { mechanism: "None" },
            rabbitmqNodes: [],
            notificationIDList: { 1: true, 3: true },
        });
    });

    it.each([
        ["http", 60, 48],
        ["keyword", 20, 16],
        ["ping", 300, 240],
        ["port", 45, 36],
        ["http", 25, 20],
        ["ping", 33, 26],
    ] as const)("sets the %s timeout at an interval of %i seconds to %i seconds", (type, intervalSeconds, expected) => {
        const input: NewMonitorInput = {
            ...base,
            type,
            intervalSeconds,
            address: type === "http" || type === "keyword" ? "https://shop.kestrel.dev" : "db.internal",
            keyword: type === "keyword" ? "ok" : undefined,
            port: type === "port" ? 5432 : undefined,
        };
        expect(newMonitor(input, token).timeout).toBe(expected);
    });

    it("keeps the retry interval no longer than the check interval", () => {
        expect(newMonitor({ ...base, intervalSeconds: 30 }, token).retryInterval).toBe(30);
    });

    it("builds a keyword monitor that alerts when the text is missing or, inverted, when it is present", () => {
        const missing = newMonitor({ ...base, type: "keyword", keyword: "In stock" }, token);
        const present = newMonitor({ ...base, type: "keyword", keyword: "Error", invertKeyword: true }, token);

        expect(missing).toMatchObject({ type: "keyword", keyword: "In stock", invertKeyword: false });
        expect(present.invertKeyword).toBe(true);
    });

    it("builds ping and port monitors from a host", () => {
        const ping = newMonitor({ ...base, type: "ping", address: "db.internal" }, token);
        const port = newMonitor({ ...base, type: "port", address: "db.internal", port: 5432 }, token);

        expect(ping).toMatchObject({ type: "ping", hostname: "db.internal" });
        expect(port).toMatchObject({ type: "port", hostname: "db.internal", port: 5432 });
    });

    it("builds a heartbeat monitor with a generated push token", () => {
        const monitor = newMonitor({ ...base, type: "push", address: "" }, token);

        expect(monitor).toMatchObject({ type: "push", pushToken: "t".repeat(32) });
    });

    it("rejects invalid input instead of sending it to the server", () => {
        expect(() => newMonitor({ ...base, name: " " }, token)).toThrow("Enter a name");
    });
});

describe("validateNewMonitor()", () => {
    it("accepts a valid website monitor", () => {
        expect(validateNewMonitor(base)).toBeNull();
    });

    it.each([
        [{ name: "" }, "Enter a name"],
        [{ address: "shop.kestrel.dev" }, "Enter a web address that starts with http:// or https://"],
        [{ address: "ftp://shop.kestrel.dev" }, "Enter a web address that starts with http:// or https://"],
        [{ intervalSeconds: 10 }, "Check at least every 20 seconds or less often"],
        [{ confirmChecks: 4 as 1 }, "Confirm failures with 1, 2 or 3 checks"],
        [{ type: "keyword" as const }, "Enter the text to look for"],
        [{ type: "ping" as const, address: "" }, "Enter a host name or IP address"],
        [{ type: "port" as const, address: "db.internal" }, "Enter a port from 1 to 65535"],
        [{ type: "port" as const, address: "db.internal", port: 70000 }, "Enter a port from 1 to 65535"],
    ])("rejects %j", (change, message) => {
        expect(validateNewMonitor({ ...base, ...change })).toBe(message);
    });

    it("does not need an address for a heartbeat monitor", () => {
        expect(validateNewMonitor({ ...base, type: "push", address: "" })).toBeNull();
    });
});
