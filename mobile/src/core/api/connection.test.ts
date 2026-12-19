import { createConnection, type ConnectionSink, type ConnectionState, type SocketLike } from "./connection";

/** A socket that lets a test play the server: `serverSends` fires the listeners the client registered. */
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

function setup() {
    const socket = fakeSocket();
    const states: ConnectionState[] = [];
    const calls: [string, ...unknown[]][] = [];
    const sink: ConnectionSink = {
        onState: (state) => states.push(state),
        onMonitorList: (list) => calls.push(["monitorList", list]),
        onMonitorUpdate: (list) => calls.push(["monitorUpdate", list]),
        onMonitorRemoved: (id) => calls.push(["monitorRemoved", id]),
        onHeartbeat: (beat) => calls.push(["heartbeat", beat]),
        onHeartbeatList: (id, list, overwrite) => calls.push(["heartbeatList", id, list, overwrite]),
        onNotificationList: (list) => calls.push(["notificationList", list]),
        onStatusPageList: (list) => calls.push(["statusPageList", list]),
        onUptime: (id, window, value) => calls.push(["uptime", id, window, value]),
        onAlarmState: (state) => calls.push(["alarmState", state]),
        onErrorsChanged: (projectId) => calls.push(["errorsChanged", projectId]),
        onServersChanged: (serverId) => calls.push(["serversChanged", serverId]),
    };
    const created: { url: string; token: string }[] = [];
    const connection = createConnection({
        serverUrl: "https://status.example.com",
        token: "tok",
        sink,
        createSocket: (url, token) => {
            created.push({ url, token });
            return socket;
        },
    });
    return { socket, states, calls, created, connection };
}

describe("createConnection()", () => {
    it("connects with the token in the handshake and reports connecting", () => {
        const { created, states, socket, connection } = setup();

        connection.start();

        expect(created).toEqual([{ url: "https://status.example.com", token: "tok" }]);
        expect(socket.connectCalls).toBe(1);
        expect(states).toEqual(["connecting"]);
    });

    it("is live once the server confirms the session", () => {
        const { socket, states, connection } = setup();
        connection.start();

        socket.serverSends("session", "meera");

        expect(states.at(-1)).toBe("live");
    });

    it("reports auth-expired when the server asks for a login", () => {
        const { socket, states, connection } = setup();
        connection.start();

        socket.serverSends("loginRequired");

        expect(states.at(-1)).toBe("auth-expired");
    });

    it("reports reconnecting after a drop while live and offline when the first connect fails", () => {
        const first = setup();
        first.connection.start();
        first.socket.serverSends("session", "meera");
        first.socket.serverSends("disconnect", "transport close");
        expect(first.states.at(-1)).toBe("reconnecting");

        const second = setup();
        second.connection.start();
        second.socket.serverSends("connect_error", new Error("xhr poll error"));
        expect(second.states.at(-1)).toBe("offline");
    });

    it("does not leave auth-expired when the socket disconnects afterwards", () => {
        const { socket, states, connection } = setup();
        connection.start();
        socket.serverSends("loginRequired");
        socket.serverSends("disconnect", "io server disconnect");

        expect(states.at(-1)).toBe("auth-expired");
    });

    it("routes the server's data events to the sink", () => {
        const { socket, calls, connection } = setup();
        connection.start();

        socket.serverSends("monitorList", { "1": { id: 1 } });
        socket.serverSends("updateMonitorIntoList", { "2": { id: 2 } });
        socket.serverSends("deleteMonitorFromList", 2);
        socket.serverSends("heartbeat", { monitorID: 1, status: 0 });
        socket.serverSends("heartbeatList", 1, [{ status: 1 }], true);
        socket.serverSends("notificationList", [{ id: 1 }]);
        socket.serverSends("statusPageList", { "1": { id: 1, slug: "kestrel" } });
        socket.serverSends("uptime", 1, 24, 0.9994);

        expect(calls.map((c) => c[0])).toEqual([
            "monitorList",
            "monitorUpdate",
            "monitorRemoved",
            "heartbeat",
            "heartbeatList",
            "notificationList",
            "statusPageList",
            "uptime",
        ]);
        expect(calls[4]).toEqual(["heartbeatList", 1, [{ status: 1 }], true]);
        expect(calls[7]).toEqual(["uptime", 1, 24, 0.9994]);
    });

    it("routes the alarm state to the sink", () => {
        const { socket, calls, connection } = setup();
        connection.start();
        const alarm = { session: { id: 7, stage: 1, startedAt: "2026-12-03 09:14:02", nextRingAt: null }, incidents: [] };

        socket.serverSends("alarmState", alarm);

        expect(calls).toEqual([["alarmState", alarm]]);
    });

    it("routes the errorsChanged event with its project id to the sink", () => {
        const { socket, calls, connection } = setup();
        connection.start();

        socket.serverSends("errorsChanged", 7);

        expect(calls).toEqual([["errorsChanged", 7]]);
    });

    it("routes the serversChanged event with its server id to the sink", () => {
        const { socket, calls, connection } = setup();
        connection.start();

        socket.serverSends("serversChanged", 12);

        expect(calls).toEqual([["serversChanged", 12]]);
    });

    it("disconnects on stop and reports offline", () => {
        const { socket, states, connection } = setup();
        connection.start();

        connection.stop();

        expect(socket.disconnectCalls).toBe(1);
        expect(states.at(-1)).toBe("offline");
    });

    it("reconnects the same socket on resume instead of creating another", () => {
        const { socket, created, connection } = setup();
        connection.start();
        connection.stop();

        connection.start();

        expect(created).toHaveLength(1);
        expect(socket.connectCalls).toBe(2);
    });
});
