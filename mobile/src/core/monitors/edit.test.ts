import type { NewMonitorInput } from "./factory";
import { applyEdit, isEditableType, loadMonitor, monitorToInput, saveMonitor, setMonitorChannel, type ServerMonitor } from "./edit";

function serverMonitor(overrides: Record<string, unknown> = {}): ServerMonitor {
    return {
        id: 7,
        type: "http",
        name: "Payments API",
        url: "https://payments.example.com/health",
        hostname: null,
        port: null,
        keyword: null,
        invertKeyword: false,
        method: "GET",
        interval: 300,
        retryInterval: 60,
        resendInterval: 0,
        maxretries: 1,
        severity: "normal",
        parent: null,
        description: "Owned by the platform team",
        headers: '{"X-Env":"prod"}',
        accepted_statuscodes: ["200-299"],
        conditions: [],
        kafkaProducerBrokers: [],
        notificationIDList: { "3": true, "5": false },
        maxredirects: 10,
        ignoreTls: false,
        upsideDown: false,
        tags: [{ id: 2, name: "prod" }],
        ...overrides,
    };
}

function inputOf(monitor: ServerMonitor, changes: Partial<NewMonitorInput> = {}): NewMonitorInput {
    return { ...monitorToInput(monitor), ...changes };
}

describe("isEditableType", () => {
    it("accepts the five types the app creates", () => {
        for (const type of ["http", "keyword", "ping", "port", "push"]) {
            expect(isEditableType(type)).toBe(true);
        }
    });

    it("rejects other types", () => {
        for (const type of ["dns", "group", "docker"]) {
            expect(isEditableType(type)).toBe(false);
        }
    });
});

describe("monitorToInput", () => {
    it("reads a website monitor", () => {
        expect(monitorToInput(serverMonitor())).toEqual({
            type: "http",
            name: "Payments API",
            address: "https://payments.example.com/health",
            port: undefined,
            keyword: "",
            invertKeyword: false,
            intervalSeconds: 300,
            confirmChecks: 2,
            severity: "normal",
            notificationIds: [3],
        });
    });

    it("reads a keyword monitor with invert", () => {
        const input = monitorToInput(serverMonitor({ type: "keyword", keyword: "Maintenance", invertKeyword: true }));
        expect(input.keyword).toBe("Maintenance");
        expect(input.invertKeyword).toBe(true);
        expect(input.address).toBe("https://payments.example.com/health");
    });

    it("reads a ping monitor from the host name", () => {
        const input = monitorToInput(serverMonitor({ type: "ping", hostname: "db.internal", url: "https://" }));
        expect(input.address).toBe("db.internal");
    });

    it("reads a port monitor", () => {
        const input = monitorToInput(serverMonitor({ type: "port", hostname: "db.internal", port: 5432 }));
        expect(input.address).toBe("db.internal");
        expect(input.port).toBe(5432);
    });

    it("reads a heartbeat monitor with an empty address", () => {
        expect(monitorToInput(serverMonitor({ type: "push", pushToken: "abc" })).address).toBe("");
    });

    it("gives an empty address for a missing value", () => {
        expect(monitorToInput(serverMonitor({ url: undefined })).address).toBe("");
        expect(monitorToInput(serverMonitor({ type: "ping", hostname: null })).address).toBe("");
    });

    it("sorts the channel ids that are on", () => {
        const input = monitorToInput(serverMonitor({ notificationIDList: { "9": true, "3": true, "5": false } }));
        expect(input.notificationIds).toEqual([3, 9]);
    });

    it("defaults severity to normal", () => {
        expect(monitorToInput(serverMonitor({ severity: null })).severity).toBe("normal");
    });

    it("clamps the confirm checks into 1 to 3", () => {
        const checks = [0, 1, 2, 5].map((maxretries) => monitorToInput(serverMonitor({ maxretries })).confirmChecks);
        expect(checks).toEqual([1, 2, 3, 3]);
    });

    it("throws for a type the app cannot edit", () => {
        expect(() => monitorToInput(serverMonitor({ type: "dns" }))).toThrow("This monitor type cannot be edited in the app");
    });
});

describe("applyEdit", () => {
    it("returns a copy equal to the original when nothing changed", () => {
        const original = serverMonitor();
        const snapshot = structuredClone(original);
        const result = applyEdit(original, monitorToInput(original));
        expect(result).toEqual(snapshot);
        expect(result).not.toBe(original);
        expect(original).toEqual(snapshot);
    });

    it("writes only the name for a name change", () => {
        const original = serverMonitor();
        const result = applyEdit(original, inputOf(original, { name: "Payments API v2" }));
        expect(result).toEqual({ ...original, name: "Payments API v2" });
    });

    it("keeps values the form cannot represent", () => {
        const original = serverMonitor({ interval: 120, maxretries: 5 });
        const renamed = applyEdit(original, inputOf(original, { name: "Payments API v2" }));
        expect(renamed.interval).toBe(120);
        expect(renamed.maxretries).toBe(5);

        const fewer = applyEdit(original, inputOf(original, { confirmChecks: 2 }));
        expect(fewer.maxretries).toBe(1);
        expect(fewer.interval).toBe(120);
    });

    it("keeps the retry interval when it is already short enough", () => {
        const original = serverMonitor();
        expect(applyEdit(original, inputOf(original, { intervalSeconds: 60 })).retryInterval).toBe(60);
        expect(applyEdit(original, inputOf(original, { intervalSeconds: 30 })).retryInterval).toBe(30);
        const short = serverMonitor({ retryInterval: 20 });
        const result = applyEdit(short, inputOf(short, { intervalSeconds: 900 }));
        expect(result.interval).toBe(900);
        expect(result.retryInterval).toBe(20);
    });

    it("falls back to 60 when the retry interval is not a number", () => {
        const original = serverMonitor({ retryInterval: null });
        expect(applyEdit(original, inputOf(original, { intervalSeconds: 900 })).retryInterval).toBe(60);
        expect(applyEdit(original, inputOf(original, { intervalSeconds: 30 })).retryInterval).toBe(30);
    });

    it("writes the url for a website and leaves the host alone", () => {
        const original = serverMonitor();
        const result = applyEdit(original, inputOf(original, { address: " https://payments.example.com/ready " }));
        expect(result.url).toBe("https://payments.example.com/ready");
        expect(result.hostname).toBeNull();
    });

    it("writes the host for a ping monitor and leaves the url alone", () => {
        const original = serverMonitor({ type: "ping", hostname: "db.internal", url: "https://" });
        const result = applyEdit(original, inputOf(original, { address: "db2.internal" }));
        expect(result.hostname).toBe("db2.internal");
        expect(result.url).toBe("https://");
    });

    it("writes the port of a port monitor", () => {
        const original = serverMonitor({ type: "port", hostname: "db.internal", port: 5432 });
        expect(applyEdit(original, inputOf(original, { port: 6432 })).port).toBe(6432);
    });

    it("writes the keyword and the invert flag of a keyword monitor", () => {
        const original = serverMonitor({ type: "keyword", keyword: "Maintenance", invertKeyword: false });
        const result = applyEdit(original, inputOf(original, { keyword: "Degraded", invertKeyword: true }));
        expect(result.keyword).toBe("Degraded");
        expect(result.invertKeyword).toBe(true);
    });

    it("keeps the push token of a heartbeat monitor", () => {
        const original = serverMonitor({ type: "push", pushToken: "f".repeat(32), url: "https://" });
        const result = applyEdit(original, inputOf(original, { name: "Nightly backup" }));
        expect(result.pushToken).toBe("f".repeat(32));
        expect(result.name).toBe("Nightly backup");
    });

    it("writes a severity change", () => {
        const original = serverMonitor();
        expect(applyEdit(original, inputOf(original, { severity: "critical" })).severity).toBe("critical");
    });

    it("writes channels only when the set changed", () => {
        const original = serverMonitor();
        expect(applyEdit(original, inputOf(original, { notificationIds: [3, 8] })).notificationIDList).toEqual({ "3": true, "8": true });
        expect(applyEdit(original, inputOf(original, { notificationIds: [] })).notificationIDList).toEqual({});

        const two = serverMonitor({ notificationIDList: { "3": true, "8": true, "5": false } });
        expect(applyEdit(two, inputOf(two, { notificationIds: [8, 3] })).notificationIDList).toEqual({ "3": true, "8": true, "5": false });
    });

    it("applies only what the user changed on top of a fresher copy", () => {
        const seen = serverMonitor();
        const target = serverMonitor({ name: "Payments API (renamed on web)", description: "Changed on the web app" });
        const result = applyEdit(target, inputOf(seen, { severity: "critical" }), seen);
        expect(result.name).toBe("Payments API (renamed on web)");
        expect(result.description).toBe("Changed on the web app");
        expect(result.severity).toBe("critical");
    });

    it("throws the validation message for invalid input", () => {
        const original = serverMonitor();
        expect(() => applyEdit(original, inputOf(original, { name: "  " }))).toThrow("Enter a name");
    });

    it("throws for a type the app cannot edit", () => {
        const original = serverMonitor({ type: "dns" });
        expect(() => applyEdit(original, { ...monitorToInput(serverMonitor()) })).toThrow("This monitor type cannot be edited in the app");
    });
});

describe("loadMonitor", () => {
    it("returns the monitor of the reply", async () => {
        const monitor = serverMonitor();
        const request = jest.fn().mockResolvedValue({ ok: true, monitor });
        await expect(loadMonitor(request, 7)).resolves.toBe(monitor);
        expect(request).toHaveBeenCalledWith("getMonitor", 7);
    });

    it("throws when the monitor is missing or not an object", async () => {
        await expect(loadMonitor(jest.fn().mockResolvedValue({ ok: true }), 7)).rejects.toThrow("The server did not return the monitor");
        await expect(loadMonitor(jest.fn().mockResolvedValue({ ok: true, monitor: "x" }), 7)).rejects.toThrow("The server did not return the monitor");
    });
});

describe("saveMonitor", () => {
    it("sends the exact object", async () => {
        const request = jest.fn().mockResolvedValue({ ok: true });
        const monitor = serverMonitor();
        await saveMonitor(request, monitor);
        expect(request).toHaveBeenCalledWith("editMonitor", monitor);
    });
});

describe("setMonitorChannel", () => {
    it("attaches a channel and keeps every other key", async () => {
        const original = serverMonitor({ type: "dns" });
        const request = jest.fn().mockResolvedValueOnce({ ok: true, monitor: original }).mockResolvedValueOnce({ ok: true });
        await setMonitorChannel(request, 7, 8, true);
        expect(request.mock.calls[0]).toEqual(["getMonitor", 7]);
        const [event, sent] = request.mock.calls[1] as [string, ServerMonitor];
        expect(event).toBe("editMonitor");
        expect(sent).toEqual({ ...original, notificationIDList: { "3": true, "5": false, "8": true } });
        expect(sent.notificationIDList).toMatchObject({ "8": true, "3": true });
    });

    it("detaches a channel by removing its key", async () => {
        const request = jest.fn().mockResolvedValueOnce({ ok: true, monitor: serverMonitor() }).mockResolvedValueOnce({ ok: true });
        await setMonitorChannel(request, 7, 3, false);
        const sent = request.mock.calls[1]?.[1] as ServerMonitor;
        expect(sent.notificationIDList).not.toHaveProperty("3");
    });

    it("does not save when the state already matches", async () => {
        const request = jest.fn().mockResolvedValue({ ok: true, monitor: serverMonitor() });
        await setMonitorChannel(request, 7, 3, true);
        await setMonitorChannel(request, 7, 5, false);
        await setMonitorChannel(request, 7, 99, false);
        expect(request.mock.calls.every(([event]) => event === "getMonitor")).toBe(true);
    });
});
