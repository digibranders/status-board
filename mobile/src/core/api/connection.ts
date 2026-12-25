import { parseServerInfo, type ServerInfo } from "../about/about";
import { parseAccess, type Access } from "../access";
import type { AlarmState } from "../alarm/alarmState";
import type { Heartbeat, Monitor } from "../store/monitorState";
import type { RawNotification } from "../store/channels";
import { createRequester, type Requester } from "./socketClient";

export type ConnectionState = "offline" | "connecting" | "live" | "reconnecting" | "auth-expired";

export interface StatusPageSummary {
    id: number;
    slug: string;
    title: string;
    description?: string | null;
    icon?: string | null;
    published?: boolean;
}

/** The part of a socket.io client this app uses, so tests can use a fake. */
export interface SocketLike {
    on: (event: string, handler: (...args: any[]) => void) => unknown;
    emit: (event: string, ...args: unknown[]) => unknown;
    connect: () => unknown;
    disconnect: () => unknown;
}

/** Where the connection puts what the server sends. The app state implements it. */
export interface ConnectionSink {
    onState: (state: ConnectionState) => void;
    /** Who is signed in, sent on every connect. A changed role disconnects first. */
    onAccess?: (access: Access) => void;
    /** What the server says about itself, after every accepted sign-in */
    onInfo?: (info: ServerInfo) => void;
    onMonitorList: (list: Record<string, Monitor>) => void;
    onMonitorUpdate: (list: Record<string, Monitor>) => void;
    onMonitorRemoved: (monitorId: number) => void;
    onHeartbeat: (beat: Heartbeat) => void;
    onHeartbeatList: (monitorId: number, list: Heartbeat[], overwrite: boolean) => void;
    onNotificationList: (list: RawNotification[]) => void;
    onStatusPageList: (list: Record<string, StatusPageSummary>) => void;
    onMaintenanceList?: (list: Record<string, unknown>) => void;
    onUptime: (monitorId: number, window: number | string, value: number) => void;
    /** The certificate of a monitor as JSON text */
    onCertificate?: (monitorId: number, json: string) => void;
    onDomain?: (monitorId: number, daysRemaining: number, expiresOn: string) => void;
    onAlarmState: (state: AlarmState) => void;
    /** The server's error data changed for this project: an event arrived, or someone changed an issue or project */
    onErrorsChanged: (projectId: number) => void;
    /** An incident started, ended or was changed by someone */
    onOutagesChanged?: () => void;
    /** Server monitoring state or metrics changed for this server */
    onServersChanged?: (serverId: number | string) => void;
    /** A CI job on a runner machine started or ended, or its resource numbers arrived */
    onRunsChanged?: () => void;
}

/**
 * Own the socket for one signed in user. The server sends `session` when the token is accepted and `loginRequired`
 * when it is not, then streams the monitors and heartbeats. The socket is meant for the foreground: call `stop()`
 * when the app goes to the background and `start()` when it returns. Push covers the background.
 */
export function createConnection({
    serverUrl,
    token,
    sink,
    createSocket,
}: {
    serverUrl: string;
    token: string;
    sink: ConnectionSink;
    createSocket: (serverUrl: string, token: string) => SocketLike;
}) {
    let socket: SocketLike | null = null;
    let state: ConnectionState = "offline";
    let stopped = true;
    let hasBeenLive = false;
    let requester: Requester | null = null;

    const setState = (next: ConnectionState) => {
        if (next !== state) {
            state = next;
            sink.onState(next);
        }
    };

    const wire = (target: SocketLike) => {
        target.on("connect", () => {
            if (state !== "live" && state !== "auth-expired") {
                setState("connecting");
            }
        });
        target.on("session", (_username: string, access: unknown) => {
            hasBeenLive = true;
            sink.onAccess?.(parseAccess(access));
            setState("live");
        });
        target.on("loginRequired", () => setState("auth-expired"));
        target.on("disconnect", () => {
            if (stopped || state === "auth-expired") {
                return;
            }
            setState("reconnecting");
        });
        target.on("connect_error", () => {
            if (!stopped && state !== "auth-expired") {
                setState(hasBeenLive ? "reconnecting" : "offline");
            }
        });

        target.on("info", (input: unknown) => {
            const info = parseServerInfo(input);
            if (info) {
                sink.onInfo?.(info);
            }
        });
        target.on("monitorList", (list: Record<string, Monitor>) => sink.onMonitorList(list));
        target.on("updateMonitorIntoList", (list: Record<string, Monitor>) => sink.onMonitorUpdate(list));
        target.on("deleteMonitorFromList", (id: number) => sink.onMonitorRemoved(id));
        target.on("heartbeat", (beat: Heartbeat) => sink.onHeartbeat(beat));
        target.on("heartbeatList", (id: number, list: Heartbeat[], overwrite: boolean) =>
            sink.onHeartbeatList(id, list, overwrite)
        );
        target.on("notificationList", (list: RawNotification[]) => sink.onNotificationList(list));
        target.on("statusPageList", (list: Record<string, StatusPageSummary>) => sink.onStatusPageList(list));
        target.on("maintenanceList", (list: Record<string, unknown>) => sink.onMaintenanceList?.(list));
        target.on("uptime", (id: number, window: number | string, value: number) => sink.onUptime(id, window, value));
        target.on("certInfo", (id: number, json: string) => sink.onCertificate?.(id, json));
        target.on("domainInfo", (id: number, days: number, expiresOn: string) => sink.onDomain?.(id, days, expiresOn));
        target.on("alarmState", (state: AlarmState) => sink.onAlarmState(state));
        target.on("errorsChanged", (projectId: number) => sink.onErrorsChanged(projectId));
        target.on("outagesChanged", () => sink.onOutagesChanged?.());
        target.on("serversChanged", (serverId: number | string) => sink.onServersChanged?.(serverId));
        target.on("ciRunsChanged", () => sink.onRunsChanged?.());
    };

    return {
        start() {
            stopped = false;
            if (!socket) {
                socket = createSocket(serverUrl, token);
                requester = createRequester(socket);
                wire(socket);
            }
            setState("connecting");
            socket.connect();
        },
        stop() {
            stopped = true;
            socket?.disconnect();
            setState("offline");
        },
        /** Promise based access to the server's events, for example `request("add", monitor)` */
        get request(): Requester {
            if (!requester) {
                throw new Error("The connection has not been started");
            }
            return requester;
        },
    };
}

export type Connection = ReturnType<typeof createConnection>;
