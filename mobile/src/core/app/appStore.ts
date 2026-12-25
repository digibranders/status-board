import { createStore, type StoreApi } from "zustand/vanilla";
import type { ServerInfo } from "../about/about";
import type { Access } from "../access";
import { createConnection, type Connection, type ConnectionState, type SocketLike, type StatusPageSummary } from "../api/connection";
import type { Requester } from "../api/socketClient";
import type { Session, SessionStorage } from "../auth/sessionStorage";
import { emptyAlarmState, type AlarmState } from "../alarm/alarmState";
import { parseChannels, type Channel } from "../store/channels";
import { parseCertificate, type MonitorInfo } from "../monitors/insight";
import { parseMaintenanceList } from "../maintenance/api";
import type { MaintenanceSummary } from "../maintenance/types";
import {
    applyHeartbeat,
    applyHeartbeatList,
    applyMonitorList,
    applyMonitorUpdate,
    emptyMonitorState,
    removeMonitor,
    type MonitorState,
} from "../store/monitorState";

export interface AppDeps {
    storage: SessionStorage;
    createSocket: (serverUrl: string, token: string) => SocketLike;
    /** Called after sign out so the push layer can remove this phone from the server. It must not throw. */
    onSignedOut?: (session: Session) => Promise<void>;
}

export interface AppState {
    session: Session | null;
    /** False until the stored session has been read, so the app can keep the splash screen up */
    sessionLoaded: boolean;
    connectionState: ConnectionState;
    /** Null until the server has said who is signed in */
    access: Access | null;
    /** Null until the server has said what it is */
    serverInfo: ServerInfo | null;
    monitorState: MonitorState;
    channels: Channel[];
    statusPages: StatusPageSummary[];
    maintenances: MaintenanceSummary[];
    /** 24 hour uptime as a fraction from 0 to 1, by monitor id */
    uptime24: Record<number, number>;
    /** Longer uptime, certificate and domain expiry, by monitor id */
    monitorInfo: Record<number, MonitorInfo>;
    alarm: AlarmState;
    /** Goes up by one on every `errorsChanged` event. Error screens put it in an effect dependency to reload. */
    errorsVersion: number;
    /** Goes up by one on every `outagesChanged` event. */
    outagesVersion: number;
    /** Goes up by one on every `serversChanged` event, with the last server id that changed. */
    serversVersion: number;
    lastChangedServerId: number | string | null;
    /** Goes up by one on every `ciRunsChanged` event. */
    runsVersion: number;
    /** Replace the alarm after a REST refresh. The socket's `alarmState` event does the same. */
    setAlarm: (alarm: AlarmState) => void;
    /** The server does not re-send `statusPageList` after add or save, so the app keeps its own list current. */
    upsertStatusPage: (page: StatusPageSummary) => void;
    removeStatusPage: (slug: string) => void;
    bootstrap: () => Promise<void>;
    signIn: (session: Session) => Promise<void>;
    signOut: () => Promise<void>;
    /** App went to the background: close the socket. Push covers alerts from here. */
    pause: () => void;
    /** App came back to the foreground */
    resume: () => void;
    request: Requester;
}

const emptyData = () => ({
    access: null as Access | null,
    serverInfo: null as ServerInfo | null,
    monitorState: emptyMonitorState(),
    channels: [] as Channel[],
    statusPages: [] as StatusPageSummary[],
    maintenances: [] as MaintenanceSummary[],
    uptime24: {} as Record<number, number>,
    monitorInfo: {} as Record<number, MonitorInfo>,
    alarm: emptyAlarmState(),
});

export function createAppStore(deps: AppDeps): StoreApi<AppState> {
    let connection: Connection | null = null;
    let paused = false;

    const store = createStore<AppState>((set, get) => {
        const addInfo = (id: number, info: MonitorInfo) =>
            set((s) => ({ monitorInfo: { ...s.monitorInfo, [id]: { ...s.monitorInfo[id], ...info } } }));

        const startConnection = (session: Session) => {
            connection?.stop();
            paused = false;
            connection = createConnection({
                serverUrl: session.serverUrl,
                token: session.token,
                createSocket: deps.createSocket,
                sink: {
                    onState: (connectionState) => {
                        set({ connectionState });
                        if (connectionState === "auth-expired") {
                            void get().signOut();
                        }
                    },
                    onAccess: (access) => set({ access }),
                    onInfo: (serverInfo) => set({ serverInfo }),
                    onMonitorList: (list) => set((s) => ({ monitorState: applyMonitorList(s.monitorState, list) })),
                    onMonitorUpdate: (list) => set((s) => ({ monitorState: applyMonitorUpdate(s.monitorState, list) })),
                    onMonitorRemoved: (id) => set((s) => ({ monitorState: removeMonitor(s.monitorState, id) })),
                    onHeartbeat: (beat) => set((s) => ({ monitorState: applyHeartbeat(s.monitorState, beat) })),
                    onHeartbeatList: (id, list, overwrite) =>
                        set((s) => ({ monitorState: applyHeartbeatList(s.monitorState, id, list, overwrite) })),
                    onNotificationList: (list) => set({ channels: parseChannels(list) }),
                    onStatusPageList: (list) => set({ statusPages: Object.values(list) }),
                    onMaintenanceList: (list) => set({ maintenances: parseMaintenanceList(list) }),
                    onUptime: (id, window, value) => {
                        if (window === 24) {
                            set((s) => ({ uptime24: { ...s.uptime24, [id]: value } }));
                        } else if (window === 720) {
                            addInfo(id, { uptime30d: value });
                        } else if (window === "1y") {
                            addInfo(id, { uptime1y: value });
                        }
                    },
                    onCertificate: (id, json) => {
                        const certificate = parseCertificate(json);
                        if (certificate) {
                            addInfo(id, { certificate });
                        }
                    },
                    onDomain: (id, daysRemaining, expiresOn) => addInfo(id, { domain: { daysRemaining, expiresOn } }),
                    onAlarmState: (alarm) => set({ alarm }),
                    onErrorsChanged: () => set((s) => ({ errorsVersion: s.errorsVersion + 1 })),
                    onOutagesChanged: () => set((s) => ({ outagesVersion: s.outagesVersion + 1 })),
                    onServersChanged: (serverId) => set((s) => ({ serversVersion: s.serversVersion + 1, lastChangedServerId: serverId })),
                    onRunsChanged: () => set((s) => ({ runsVersion: s.runsVersion + 1 })),
                },
            });
            connection.start();
        };

        return {
            session: null,
            sessionLoaded: false,
            connectionState: "offline",
            errorsVersion: 0,
            outagesVersion: 0,
            serversVersion: 0,
            lastChangedServerId: null,
            runsVersion: 0,
            ...emptyData(),

            setAlarm(alarm) {
                set({ alarm });
            },

            upsertStatusPage(page) {
                set((s) => ({
                    statusPages: s.statusPages.some((p) => p.slug === page.slug)
                        ? s.statusPages.map((p) => (p.slug === page.slug ? page : p))
                        : [...s.statusPages, page],
                }));
            },

            removeStatusPage(slug) {
                set((s) => ({ statusPages: s.statusPages.filter((p) => p.slug !== slug) }));
            },

            async bootstrap() {
                const session = await deps.storage.load();
                set({ session, sessionLoaded: true });
                if (session) {
                    startConnection(session);
                }
            },

            async signIn(session) {
                await deps.storage.save(session);
                set({ session, sessionLoaded: true });
                startConnection(session);
            },

            async signOut() {
                const session = get().session;
                connection?.stop();
                connection = null;
                paused = false;
                await deps.storage.clear();
                set({ session: null, connectionState: "offline", ...emptyData() });
                if (session && deps.onSignedOut) {
                    try {
                        await deps.onSignedOut(session);
                    } catch {
                        // The phone may stay registered if the server cannot be reached. The server prunes dead tokens.
                    }
                }
            },

            pause() {
                if (connection && !paused) {
                    paused = true;
                    connection.stop();
                }
            },

            resume() {
                // iOS also reports "active" for things like Control Center, so only restart what was paused
                if (connection && paused) {
                    paused = false;
                    connection.start();
                }
            },

            async request(event, ...args) {
                if (!connection) {
                    throw new Error("You are not signed in");
                }
                return connection.request(event, ...args);
            },
        };
    });

    return store;
}
