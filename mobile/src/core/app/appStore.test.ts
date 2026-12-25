import { createAppStore, type AppDeps } from "./appStore";
import { createSessionStorage, type KeyValueStore } from "../auth/sessionStorage";
import type { SocketLike } from "../api/connection";

function memoryStore(): KeyValueStore {
    const data = new Map<string, string>();
    return {
        getItem: async (key) => data.get(key) ?? null,
        setItem: async (key, value) => {
            data.set(key, value);
        },
        deleteItem: async (key) => {
            data.delete(key);
        },
    };
}

function fakeSocket() {
    const handlers = new Map<string, ((...args: unknown[]) => void)[]>();
    const socket: SocketLike & { serverSends: (event: string, ...args: unknown[]) => void; connectCalls: number; disconnectCalls: number } = {
        connectCalls: 0,
        disconnectCalls: 0,
        on(event, handler) {
            handlers.set(event, [...(handlers.get(event) ?? []), handler]);
        },
        emit() {},
        connect() {
            this.connectCalls++;
        },
        disconnect() {
            this.disconnectCalls++;
        },
        serverSends(event, ...args) {
            for (const handler of handlers.get(event) ?? []) {
                handler(...args);
            }
        },
    };
    return socket;
}

const session = { serverUrl: "https://status.example.com", username: "meera", token: "tok" };

function setup(initial?: typeof session) {
    const storage = createSessionStorage(memoryStore());
    const sockets: ReturnType<typeof fakeSocket>[] = [];
    const signedOut: unknown[] = [];
    const deps: AppDeps = {
        storage,
        createSocket: () => {
            const socket = fakeSocket();
            sockets.push(socket);
            return socket;
        },
        onSignedOut: async (s) => {
            signedOut.push(s);
        },
    };
    const store = createAppStore(deps);
    return { store, storage, sockets, signedOut, ready: initial ? storage.save(initial) : Promise.resolve() };
}

describe("createAppStore()", () => {
    it("starts loading with no session", () => {
        const { store } = setup();

        expect(store.getState()).toMatchObject({ sessionLoaded: false, session: null, connectionState: "offline" });
    });

    it("finishes bootstrap signed out when nothing is stored", async () => {
        const { store, sockets } = setup();

        await store.getState().bootstrap();

        expect(store.getState()).toMatchObject({ sessionLoaded: true, session: null });
        expect(sockets).toHaveLength(0);
    });

    it("keeps who is signed in and forgets it at sign-out", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;
        await store.getState().bootstrap();
        expect(store.getState().access).toBeNull();

        sockets[0]?.serverSends("session", "meera", { role: "viewer", brands: null });
        expect(store.getState().access).toEqual({ role: "viewer", brands: null });

        await store.getState().signOut();
        expect(store.getState().access).toBeNull();
    });

    it("keeps what the server says about itself and forgets it at sign-out", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;
        await store.getState().bootstrap();

        sockets[0]?.serverSends("info", { version: "3.0.0", startedAt: 1_798_000_000 });
        expect(store.getState().serverInfo).toMatchObject({ version: "3.0.0", startedAt: 1_798_000_000 });

        // A reconnect starts with a message that hides the version. It must not blank the screen.
        sockets[0]?.serverSends("info", { serverTimezone: "Asia/Kolkata" });
        expect(store.getState().serverInfo?.version).toBe("3.0.0");

        await store.getState().signOut();
        expect(store.getState().serverInfo).toBeNull();
    });

    it("restores a stored session and connects", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;

        await store.getState().bootstrap();

        expect(store.getState().session).toEqual(session);
        expect(sockets).toHaveLength(1);
        expect(sockets[0]?.connectCalls).toBe(1);
        expect(store.getState().connectionState).toBe("connecting");
    });

    it("puts what the server streams into the state", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;
        await store.getState().bootstrap();
        const socket = sockets[0]!;

        socket.serverSends("session", "meera");
        socket.serverSends("monitorList", { "1": { id: 1, name: "Payments API", type: "http", active: true, severity: "critical", interval: 60 } });
        socket.serverSends("heartbeat", { monitorID: 1, status: 0, time: "2026-12-03 09:00:00.000", msg: "timeout", ping: null, important: true });
        socket.serverSends("notificationList", [{ id: 5, name: "Phone push", config: JSON.stringify({ type: "MobilePush" }), active: true, isDefault: true }]);
        socket.serverSends("statusPageList", { "1": { id: 1, slug: "kestrel", title: "Kestrel status" } });
        socket.serverSends("uptime", 1, 24, 0.9971);
        socket.serverSends("uptime", 1, 720, 0.9985);
        socket.serverSends("uptime", 1, "1y", 0.999);
        socket.serverSends("certInfo", 1, JSON.stringify({ valid: true, certInfo: { daysRemaining: 40, validTo: "2027-01-31" } }));
        socket.serverSends("domainInfo", 1, 200, "2027-07-10T00:00:00.000Z");
        const { outagesVersion } = store.getState();
        socket.serverSends("outagesChanged");

        const state = store.getState();
        expect(state.connectionState).toBe("live");
        expect(state.monitorState.monitors[1]?.name).toBe("Payments API");
        expect(state.monitorState.beats[1]).toHaveLength(1);
        expect(state.channels).toEqual([{ id: 5, name: "Phone push", type: "MobilePush", isDefault: true, config: { type: "MobilePush" } }]);
        expect(state.statusPages.map((p) => p.slug)).toEqual(["kestrel"]);
        expect(state.uptime24[1]).toBe(0.9971);
        expect(state.monitorInfo[1]).toEqual({
            uptime30d: 0.9985,
            uptime1y: 0.999,
            certificate: { valid: true, daysRemaining: 40, validTo: "2027-01-31" },
            domain: { daysRemaining: 200, expiresOn: "2027-07-10T00:00:00.000Z" },
        });
        expect(state.outagesVersion).toBe(outagesVersion + 1);
    });

    it("replaces a status page by slug, appends a new one and removes by slug", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;
        await store.getState().bootstrap();
        sockets[0]?.serverSends("statusPageList", { "1": { id: 1, slug: "kestrel", title: "Kestrel status" } });

        store.getState().upsertStatusPage({ id: 1, slug: "kestrel", title: "Kestrel uptime" });
        expect(store.getState().statusPages).toEqual([{ id: 1, slug: "kestrel", title: "Kestrel uptime" }]);

        store.getState().upsertStatusPage({ id: 2, slug: "storefront-status", title: "Storefront" });
        expect(store.getState().statusPages.map((p) => p.slug)).toEqual(["kestrel", "storefront-status"]);

        store.getState().removeStatusPage("kestrel");
        expect(store.getState().statusPages.map((p) => p.slug)).toEqual(["storefront-status"]);
    });

    it("drops a monitor the server says was deleted", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;
        await store.getState().bootstrap();
        const socket = sockets[0]!;
        socket.serverSends("monitorList", {
            "1": { id: 1, name: "A", type: "http", active: true, severity: "normal", interval: 60 },
            "2": { id: 2, name: "B", type: "http", active: true, severity: "normal", interval: 60 },
        });

        socket.serverSends("deleteMonitorFromList", 1);

        expect(Object.keys(store.getState().monitorState.monitors)).toEqual(["2"]);
    });

    it("signs in: stores the session and connects", async () => {
        const { store, storage, sockets } = setup();
        await store.getState().bootstrap();

        await store.getState().signIn(session);

        expect(store.getState().session).toEqual(session);
        expect(await storage.load()).toEqual(session);
        expect(sockets).toHaveLength(1);
    });

    it("starts with an empty alarm and takes the alarm state the server sends", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;
        expect(store.getState().alarm).toEqual({ session: null, incidents: [] });
        await store.getState().bootstrap();
        const alarm = { session: { id: 7, stage: 1, startedAt: "2026-12-03 09:14:02", nextRingAt: null }, incidents: [] };

        sockets[0]!.serverSends("alarmState", alarm);

        expect(store.getState().alarm).toEqual(alarm);
    });

    it("counts each errorsChanged event so screens can reload, and keeps counting after sign out", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;
        expect(store.getState().errorsVersion).toBe(0);
        await store.getState().bootstrap();

        sockets[0]!.serverSends("errorsChanged", 7);
        sockets[0]!.serverSends("errorsChanged", 9);
        expect(store.getState().errorsVersion).toBe(2);

        await store.getState().signOut();
        expect(store.getState().errorsVersion).toBe(2);
    });

    it("counts each serversChanged event and records the last changed server id", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;
        expect(store.getState().serversVersion).toBe(0);
        expect(store.getState().lastChangedServerId).toBeNull();
        await store.getState().bootstrap();

        sockets[0]!.serverSends("serversChanged", 4);
        sockets[0]!.serverSends("serversChanged", 9);
        expect(store.getState().serversVersion).toBe(2);
        expect(store.getState().lastChangedServerId).toBe(9);
    });

    it("counts each ciRunsChanged event", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;
        await store.getState().bootstrap();

        sockets[0]!.serverSends("ciRunsChanged", 3);
        sockets[0]!.serverSends("ciRunsChanged", 3);
        expect(store.getState().runsVersion).toBe(2);
    });

    it("replaces the alarm with setAlarm", () => {
        const { store } = setup();
        const alarm = { session: { id: 8, stage: 2, startedAt: "2026-12-03 09:14:02", nextRingAt: null }, incidents: [] };

        store.getState().setAlarm(alarm);

        expect(store.getState().alarm).toEqual(alarm);
    });

    it("resets the alarm at sign out", async () => {
        const { store, ready } = setup(session);
        await ready;
        await store.getState().bootstrap();
        store.getState().setAlarm({ session: { id: 8, stage: 2, startedAt: "2026-12-03 09:14:02", nextRingAt: null }, incidents: [] });

        await store.getState().signOut();

        expect(store.getState().alarm).toEqual({ session: null, incidents: [] });
    });

    it("signs out: disconnects, forgets the session, clears the data and tells the push layer", async () => {
        const { store, storage, sockets, signedOut, ready } = setup(session);
        await ready;
        await store.getState().bootstrap();
        sockets[0]!.serverSends("monitorList", { "1": { id: 1, name: "A", type: "http", active: true, severity: "normal", interval: 60 } });

        await store.getState().signOut();

        expect(sockets[0]?.disconnectCalls).toBe(1);
        expect(await storage.load()).toBeNull();
        expect(store.getState()).toMatchObject({ session: null, connectionState: "offline" });
        expect(Object.keys(store.getState().monitorState.monitors)).toEqual([]);
        expect(signedOut).toEqual([session]);
    });

    it("signs out by itself when the server rejects the token", async () => {
        const { store, storage, sockets, ready } = setup(session);
        await ready;
        await store.getState().bootstrap();

        sockets[0]!.serverSends("loginRequired");
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(store.getState().session).toBeNull();
        expect(await storage.load()).toBeNull();
    });

    it("stops the socket in the background and restarts it in the foreground without losing data", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;
        await store.getState().bootstrap();
        sockets[0]!.serverSends("monitorList", { "1": { id: 1, name: "A", type: "http", active: true, severity: "normal", interval: 60 } });

        store.getState().pause();
        expect(sockets[0]?.disconnectCalls).toBe(1);
        expect(store.getState().connectionState).toBe("offline");
        expect(store.getState().monitorState.monitors[1]?.name).toBe("A");

        store.getState().resume();
        expect(sockets).toHaveLength(1);
        expect(sockets[0]?.connectCalls).toBe(2);
    });

    it("does not touch a healthy connection when the app becomes active without having been paused", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;
        await store.getState().bootstrap();
        sockets[0]!.serverSends("session", "meera");

        store.getState().resume();

        expect(sockets[0]?.connectCalls).toBe(1);
        expect(store.getState().connectionState).toBe("live");
    });

    it("ignores pause and resume when signed out", async () => {
        const { store, sockets } = setup();
        await store.getState().bootstrap();

        store.getState().pause();
        store.getState().resume();

        expect(sockets).toHaveLength(0);
    });

    it("sends requests through the live connection", async () => {
        const { store, sockets, ready } = setup(session);
        await ready;
        await store.getState().bootstrap();
        const emitted: unknown[][] = [];
        sockets[0]!.emit = (...args: unknown[]) => {
            emitted.push(args);
            (args[args.length - 1] as (r: unknown) => void)({ ok: true, monitorID: 9 });
        };

        const reply = await store.getState().request("add", { name: "x" });

        expect(reply).toMatchObject({ monitorID: 9 });
        expect(emitted[0]?.slice(0, 2)).toEqual(["add", { name: "x" }]);
    });

    it("refuses requests when signed out", async () => {
        const { store } = setup();
        await store.getState().bootstrap();

        await expect(store.getState().request("add", {})).rejects.toThrow("You are not signed in");
    });
});
