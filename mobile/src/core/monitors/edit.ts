import type { Requester } from "../api/socketClient";
import { retriesFromChecks, validateNewMonitor, type MonitorType, type NewMonitorInput, type Severity } from "./factory";

export const EDITABLE_TYPES: readonly MonitorType[] = ["http", "keyword", "ping", "port", "push"];

const NOT_EDITABLE = "This monitor type cannot be edited in the app";
const DEFAULT_RETRY_SECONDS = 60;

/** True for the five types the app can edit. Other monitors can still be viewed, paused and deleted. */
export function isEditableType(type: string): type is MonitorType {
    return (EDITABLE_TYPES as readonly string[]).includes(type);
}

/**
 * The monitor object the server sends in `getMonitor`. Only the keys the app reads are typed. Every other key is kept
 * exactly as received, because `editMonitor` overwrites each column from this object.
 */
export interface ServerMonitor {
    id: number;
    type: string;
    name: string;
    url?: string | null;
    hostname?: string | null;
    port?: number | null;
    keyword?: string | null;
    invertKeyword?: boolean | null;
    interval: number;
    retryInterval: number;
    maxretries: number;
    severity?: Severity | null;
    notificationIDList?: Record<string, boolean>;
    [key: string]: unknown;
}

function addressOf(monitor: ServerMonitor): string {
    if (monitor.type === "http" || monitor.type === "keyword") {
        return monitor.url ?? "";
    }
    if (monitor.type === "ping" || monitor.type === "port") {
        return monitor.hostname ?? "";
    }
    return "";
}

function enabledChannelIds(list: Record<string, boolean> | undefined): number[] {
    return Object.entries(list ?? {})
        .filter(([, on]) => on)
        .map(([id]) => Number(id))
        .sort((a, b) => a - b);
}

function checksFromRetries(maxretries: number): 1 | 2 | 3 {
    const checks = maxretries + 1;
    return checks <= 1 ? 1 : checks >= 3 ? 3 : 2;
}

/**
 * The form's view of a monitor.
 * @throws Error "This monitor type cannot be edited in the app" for a type outside EDITABLE_TYPES
 */
export function monitorToInput(monitor: ServerMonitor): NewMonitorInput {
    if (!isEditableType(monitor.type)) {
        throw new Error(NOT_EDITABLE);
    }
    return {
        type: monitor.type,
        name: monitor.name,
        address: addressOf(monitor),
        port: monitor.port ?? undefined,
        keyword: monitor.keyword ?? "",
        invertKeyword: monitor.invertKeyword === true,
        intervalSeconds: monitor.interval,
        confirmChecks: checksFromRetries(monitor.maxretries),
        severity: monitor.severity ?? "normal",
        notificationIds: enabledChannelIds(monitor.notificationIDList),
    };
}

function sameIds(a: number[], b: number[]): boolean {
    return a.length === b.length && a.every((id, index) => id === b[index]);
}

/**
 * Build the object for `editMonitor`.
 * @param target The monitor to change. Use the freshest copy from the server.
 * @param input What the form holds now
 * @param seen The monitor as the form first showed it. A field is written only when `input` differs from
 *   `monitorToInput(seen)`. Defaults to `target`.
 * @returns A new object. `target` is never mutated.
 * @throws Error with the message of `validateNewMonitor(input)` when the input is not valid, and the editable-type error
 */
export function applyEdit(target: ServerMonitor, input: NewMonitorInput, seen: ServerMonitor = target): ServerMonitor {
    if (!isEditableType(target.type)) {
        throw new Error(NOT_EDITABLE);
    }
    const problem = validateNewMonitor(input);
    if (problem) {
        throw new Error(problem);
    }

    const before = monitorToInput(seen);
    const next: ServerMonitor = { ...target };

    if (input.name !== before.name) {
        next.name = input.name.trim();
    }
    if (input.address !== before.address) {
        if (target.type === "http" || target.type === "keyword") {
            next.url = input.address.trim();
        } else if (target.type === "ping" || target.type === "port") {
            next.hostname = input.address.trim();
        }
    }
    if (target.type === "port" && input.port !== before.port) {
        next.port = input.port;
    }
    if (target.type === "keyword") {
        if (input.keyword !== before.keyword) {
            next.keyword = (input.keyword ?? "").trim();
        }
        if (input.invertKeyword !== before.invertKeyword) {
            next.invertKeyword = input.invertKeyword === true;
        }
    }
    if (input.intervalSeconds !== before.intervalSeconds) {
        next.interval = input.intervalSeconds;
        const retry = Number.isFinite(target.retryInterval) ? target.retryInterval : DEFAULT_RETRY_SECONDS;
        next.retryInterval = Math.min(retry, input.intervalSeconds);
    }
    if (input.confirmChecks !== before.confirmChecks) {
        next.maxretries = retriesFromChecks(input.confirmChecks);
    }
    if (input.severity !== before.severity) {
        next.severity = input.severity;
    }
    const ids = [...input.notificationIds].sort((a, b) => a - b);
    if (!sameIds(ids, before.notificationIds)) {
        next.notificationIDList = Object.fromEntries(ids.map((id) => [String(id), true]));
    }
    return next;
}

export async function loadMonitor(request: Requester, monitorId: number): Promise<ServerMonitor> {
    const reply = await request("getMonitor", monitorId);
    const monitor = reply.monitor;
    if (typeof monitor !== "object" || monitor === null) {
        throw new Error("The server did not return the monitor");
    }
    return monitor as ServerMonitor;
}

export async function saveMonitor(request: Requester, monitor: ServerMonitor): Promise<void> {
    await request("editMonitor", monitor);
}

/** Attach (`on`) or detach one channel on any monitor, whatever its type, by sending the full monitor back. */
export async function setMonitorChannel(request: Requester, monitorId: number, channelId: number, on: boolean): Promise<void> {
    const monitor = await loadMonitor(request, monitorId);
    const list = { ...monitor.notificationIDList };
    const key = String(channelId);
    if (Boolean(list[key]) === on) {
        return;
    }
    if (on) {
        list[key] = true;
    } else {
        delete list[key];
    }
    await saveMonitor(request, { ...monitor, notificationIDList: list });
}
