import { DOWN, MAINTENANCE, PENDING, UP } from "@/shared/status";

export const BEATS_PER_MONITOR = 100;

export interface Monitor {
    id: number;
    name: string;
    type: string;
    active: boolean;
    severity: "critical" | "normal" | "low";
    interval: number;
    url?: string;
    hostname?: string | null;
    port?: number | null;
    parent?: number | null;
    /** Channel ids (as text) that this monitor alerts through */
    notificationIDList?: Record<string, boolean>;
}

export interface Heartbeat {
    monitorID: number;
    status: number;
    time: string;
    msg: string;
    ping: number | null;
    important: boolean;
}

export interface MonitorState {
    monitors: Record<number, Monitor>;
    beats: Record<number, Heartbeat[]>;
}

export type MonitorHealth = "up" | "down" | "pending" | "maintenance" | "paused" | "unknown";

export function emptyMonitorState(): MonitorState {
    return { monitors: {}, beats: {} };
}

/** Replace the monitors with the server's list. Beats of monitors that no longer exist are dropped. */
export function applyMonitorList(state: MonitorState, list: Record<string, Monitor>): MonitorState {
    const monitors: Record<number, Monitor> = {};
    for (const monitor of Object.values(list)) {
        monitors[monitor.id] = monitor;
    }
    const beats: Record<number, Heartbeat[]> = {};
    for (const [id, items] of Object.entries(state.beats)) {
        if (monitors[Number(id)]) {
            beats[Number(id)] = items;
        }
    }
    return { monitors, beats };
}

/** Merge monitors the server changed, as sent by `updateMonitorIntoList`, keeping all the others. */
export function applyMonitorUpdate(state: MonitorState, list: Record<string, Monitor>): MonitorState {
    const monitors = { ...state.monitors };
    for (const monitor of Object.values(list)) {
        monitors[monitor.id] = monitor;
    }
    return { ...state, monitors };
}

/** Forget a monitor the server deleted, with its beats. */
export function removeMonitor(state: MonitorState, monitorId: number): MonitorState {
    const monitors = { ...state.monitors };
    const beats = { ...state.beats };
    delete monitors[monitorId];
    delete beats[monitorId];
    return { monitors, beats };
}

/** Append a live heartbeat, keeping the newest 100. */
export function applyHeartbeat(state: MonitorState, beat: Heartbeat): MonitorState {
    const current = state.beats[beat.monitorID] ?? [];
    return {
        ...state,
        beats: { ...state.beats, [beat.monitorID]: [...current, beat].slice(-BEATS_PER_MONITOR) },
    };
}

/** Apply the server's `heartbeatList`: replace the beats when `overwrite` is set, merge by time otherwise. */
export function applyHeartbeatList(
    state: MonitorState,
    monitorId: number,
    list: Heartbeat[],
    overwrite: boolean
): MonitorState {
    let next = list;
    if (!overwrite) {
        const byTime = new Map<string, Heartbeat>();
        for (const beat of [...(state.beats[monitorId] ?? []), ...list]) {
            byTime.set(beat.time, beat);
        }
        next = [...byTime.values()].sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
    }
    return { ...state, beats: { ...state.beats, [monitorId]: next.slice(-BEATS_PER_MONITOR) } };
}

export function latestState(state: MonitorState, monitorId: number): MonitorHealth {
    const monitor = state.monitors[monitorId];
    if (monitor && !monitor.active) {
        return "paused";
    }
    const beats = state.beats[monitorId];
    const last = beats?.[beats.length - 1];
    if (!last) {
        return "unknown";
    }
    switch (last.status) {
        case DOWN:
            return "down";
        case UP:
            return "up";
        case PENDING:
            return "pending";
        case MAINTENANCE:
            return "maintenance";
        default:
            return "unknown";
    }
}

/** Time of the first beat of the run of failures that ends with the latest beat, or null when the latest beat is not a failure. */
export function downSince(beats: Heartbeat[]): string | null {
    let since: string | null = null;
    for (let i = beats.length - 1; i >= 0; i--) {
        if (beats[i]?.status !== DOWN) {
            break;
        }
        since = beats[i]?.time ?? since;
    }
    return since;
}

export type SummaryKind = "empty" | "allUp" | "oneDown" | "someDown" | "checking" | "allPaused";

export interface Summary {
    kind: SummaryKind;
    total: number;
    up: number;
    down: number;
    paused: number;
    downNames: string[];
}

/** The state of the whole system in one value, for the headline of the Monitors screen. */
export function summarize(state: MonitorState): Summary {
    const monitors = Object.values(state.monitors);
    let up = 0;
    let paused = 0;
    let unsettled = 0;
    const downNames: string[] = [];

    for (const monitor of monitors) {
        switch (latestState(state, monitor.id)) {
            case "up":
                up++;
                break;
            case "paused":
                paused++;
                break;
            case "down":
                downNames.push(monitor.name);
                break;
            case "maintenance":
                break;
            default:
                unsettled++;
        }
    }

    const down = downNames.length;
    const base = { total: monitors.length, up, down, paused, downNames };
    if (monitors.length === 0) {
        return { ...base, kind: "empty" };
    }
    if (paused === monitors.length) {
        return { ...base, kind: "allPaused" };
    }
    if (down === 1) {
        return { ...base, kind: "oneDown" };
    }
    if (down > 1) {
        return { ...base, kind: "someDown" };
    }
    return { ...base, kind: unsettled > 0 ? "checking" : "allUp" };
}
