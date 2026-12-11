import { createMobileRest } from "./mobileRest";

const server = "https://status.example.com";

function client(status: number, body: unknown) {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return { ok: status >= 200 && status < 300, status, json: async () => body };
    };
    return { rest: createMobileRest({ serverUrl: server, token: "tok" }, fetchImpl as never), calls };
}

describe("createMobileRest()", () => {
    it("sends the bearer token on every request", async () => {
        const { rest, calls } = client(200, { ok: true, devices: [] });

        await rest.listDevices();

        expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
        expect(calls[0]?.url).toBe(`${server}/api/mobile/devices`);
    });

    it("registers a device with a JSON body", async () => {
        const { rest, calls } = client(200, { ok: true, device: { id: 4 } });

        const device = await rest.registerDevice({ platform: "android", pushToken: "t", deviceName: "Pixel 9", capabilities: {} });

        expect(device).toEqual({ id: 4 });
        expect(calls[0]?.init.method).toBe("POST");
        expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({ platform: "android", pushToken: "t" });
    });

    it("builds the incident query from the options", async () => {
        const { rest, calls } = client(200, { ok: true, incidents: [], nextBefore: null });

        await rest.listIncidents({ state: "open", before: "2026-12-03 09:00:00.000", limit: 20 });

        expect(calls[0]?.url).toBe(
            `${server}/api/mobile/incidents?state=open&before=2026-12-03%2009%3A00%3A00.000&limit=20`
        );
    });

    it("acknowledges and snoozes with the incident key in the body", async () => {
        const { rest, calls } = client(200, { ok: true, state: { incidentKey: "1@x" } });

        await rest.acknowledge("1@2026-12-03 09:14:02.000");
        await rest.snooze("1@2026-12-03 09:14:02.000", 60);

        expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ incidentKey: "1@2026-12-03 09:14:02.000" });
        expect(JSON.parse(String(calls[1]?.init.body))).toEqual({ incidentKey: "1@2026-12-03 09:14:02.000", minutes: 60 });
    });

    it("reads the alarm", async () => {
        const alarm = { session: { id: 7, stage: 1, startedAt: "2026-12-03 09:14:02", nextRingAt: null }, incidents: [] };
        const { rest, calls } = client(200, { ok: true, ...alarm });

        expect(await rest.getAlarm()).toEqual(alarm);
        expect(calls[0]?.init.method).toBe("GET");
        expect(calls[0]?.url).toBe(`${server}/api/mobile/alarm`);
    });

    it("acknowledges a session and returns how many incidents it covered", async () => {
        const { rest, calls } = client(200, { ok: true, acknowledged: 2 });

        expect(await rest.acknowledgeSession(7)).toBe(2);
        expect(calls[0]?.init.method).toBe("POST");
        expect(calls[0]?.url).toBe(`${server}/api/mobile/ack`);
        expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ sessionId: 7 });
    });

    it("snoozes a session and returns how many incidents it covered", async () => {
        const { rest, calls } = client(200, { ok: true, snoozed: 3 });

        expect(await rest.snoozeSession(7, 60)).toBe(3);
        expect(calls[0]?.url).toBe(`${server}/api/mobile/snooze`);
        expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ sessionId: 7, minutes: 60 });
    });

    it("sends a delivery receipt and returns whether it was recorded", async () => {
        const { rest, calls } = client(200, { ok: true, recorded: true });

        expect(await rest.sendReceipt({ deviceId: 4, sessionId: 7, stage: 2 })).toBe(true);
        expect(calls[0]?.url).toBe(`${server}/api/mobile/receipt`);
        expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ deviceId: 4, sessionId: 7, stage: 2 });
    });

    it("deletes a device by id", async () => {
        const { rest, calls } = client(200, { ok: true });

        await rest.removeDevice(9);

        expect(calls[0]?.init.method).toBe("DELETE");
        expect(calls[0]?.url).toBe(`${server}/api/mobile/devices/9`);
    });

    it("maps 401 to an unauthorized error so the app can sign in again", async () => {
        const { rest } = client(401, { ok: false, msg: "You are not logged in." });

        await expect(rest.listDevices()).rejects.toMatchObject({ code: "unauthorized" });
    });

    it("uses the server message for other failures", async () => {
        const { rest } = client(400, { ok: false, msg: "Monitor not found" });

        await expect(rest.acknowledge("9@2026-12-03 09:14:02.000")).rejects.toMatchObject({
            message: "Monitor not found",
            code: "server",
        });
    });
});

describe("getAppUpdate()", () => {
    it("reads the latest release the server offers", async () => {
        const { rest, calls } = client(200, {
            ok: true,
            version: "1.4.0",
            apkUrl: "https://example.test/status-board-1.4.0.apk",
            sha256Url: "https://example.test/status-board-1.4.0.apk.sha256",
            releaseUrl: "https://example.test/releases/app-v1.4.0",
            notes: "Faster alerts",
        });

        const info = await rest.getAppUpdate();

        expect(calls[0]?.url).toBe(`${server}/api/mobile/app-update`);
        expect(info?.version).toBe("1.4.0");
        expect(info?.apkUrl).toBe("https://example.test/status-board-1.4.0.apk");
    });

    it("returns null when the server has no release", async () => {
        const { rest } = client(200, { ok: true, version: null });

        expect(await rest.getAppUpdate()).toBeNull();
    });

    it("treats a server without the update route as having no release", async () => {
        const { rest } = client(404, { ok: false });

        expect(await rest.getAppUpdate()).toBeNull();
    });

    it("still reports other failures", async () => {
        const { rest } = client(500, { ok: false, msg: "GitHub is unreachable" });

        await expect(rest.getAppUpdate()).rejects.toThrow("GitHub is unreachable");
    });
});
