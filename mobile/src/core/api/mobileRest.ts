import type { AlarmState } from "../alarm/alarmState";
import { parseUpdateInfo, type UpdateInfo } from "../update/update";
import { ApiError } from "./socketClient";

type FetchLike = typeof fetch;

export interface DeviceCapabilities {
    criticalAlerts?: boolean;
    dndBypass?: boolean;
    fullScreenIntent?: boolean;
    batteryExempt?: boolean;
    timeSensitive?: boolean;
}

export interface DeviceInput {
    platform: "ios" | "android";
    pushToken: string;
    deviceName: string;
    appVersion?: string;
    osVersion?: string;
    capabilities: DeviceCapabilities;
}

export interface Device extends Omit<DeviceInput, "pushToken"> {
    id: number;
    last_seen_at: string | null;
    last_push_ok_at: string | null;
    last_emergency_received_at: string | null;
}

export type IncidentState = "all" | "open" | "resolved";

export interface IncidentItem {
    incidentKey: string;
    monitorId: number;
    monitorName: string;
    /** Missing from servers that only know outages */
    kind?: "down" | "slow";
    /** "local" when other places could reach it, "confirmed" when they could not either */
    confirmState?: string | null;
    severity: "critical" | "normal" | "low";
    startedAt: string;
    resolvedAt: string | null;
    cause: string;
    ackedAt: string | null;
    ackedBy: string | null;
    snoozedUntil: string | null;
}

export interface IncidentPage {
    incidents: IncidentItem[];
    nextBefore: string | null;
}

export interface AckState {
    incidentKey: string;
    ackedAt: string | null;
    ackedBy: string | null;
    snoozedUntil: string | null;
}

export interface Delivery {
    id: number;
    notification_id: number;
    name: string;
    kind: string;
    status: "ok" | "error" | "timeout";
    error: string | null;
    latency_ms: number;
    created_date: string;
}

const UNREACHABLE = "Can't reach the server. Check the address and your connection.";

/** Build a query string without `URLSearchParams`, whose React Native implementation is incomplete. */
function query(params: Record<string, string | number | undefined>): string {
    const parts = Object.entries(params)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    return parts.length ? `?${parts.join("&")}` : "";
}

/**
 * Client for the REST routes under `/api/mobile`. They exist for what must work without a socket: registering a push
 * token, and acknowledging or snoozing from a notification action while the app is closed.
 */
export function createMobileRest({ serverUrl, token }: { serverUrl: string; token: string }, fetchImpl: FetchLike = fetch) {
    async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
        let response: Response;
        try {
            response = await fetchImpl(`${serverUrl}/api/mobile${path}`, {
                method,
                headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
                body: body === undefined ? undefined : JSON.stringify(body),
            });
        } catch {
            throw new ApiError(UNREACHABLE, "network");
        }

        let data: Record<string, unknown> = {};
        try {
            data = (await response.json()) as Record<string, unknown>;
        } catch {
            // A body that is not JSON is handled by the status check below
        }
        const message = typeof data.msg === "string" ? data.msg : undefined;

        if (response.status === 401) {
            throw new ApiError(message ?? "You are not logged in.", "unauthorized");
        }
        if (!response.ok || data.ok === false) {
            throw new ApiError(message ?? `The request failed (${response.status})`, "server");
        }
        return data as T;
    }

    return {
        async listDevices(): Promise<Device[]> {
            return (await call<{ devices: Device[] }>("GET", "/devices")).devices;
        },
        async registerDevice(input: DeviceInput): Promise<Device> {
            return (await call<{ device: Device }>("POST", "/devices", input)).device;
        },
        async removeDevice(id: number): Promise<void> {
            await call("DELETE", `/devices/${id}`);
        },
        listIncidents(options: { state?: IncidentState; before?: string; limit?: number } = {}): Promise<IncidentPage> {
            return call<IncidentPage>("GET", `/incidents${query(options)}`);
        },
        async acknowledge(incidentKey: string): Promise<AckState> {
            return (await call<{ state: AckState }>("POST", "/ack", { incidentKey })).state;
        },
        async snooze(incidentKey: string, minutes: number): Promise<AckState> {
            return (await call<{ state: AckState }>("POST", "/snooze", { incidentKey, minutes })).state;
        },
        async getAlarm(): Promise<AlarmState> {
            const { session, incidents } = await call<AlarmState>("GET", "/alarm");
            return { session, incidents };
        },
        async acknowledgeSession(sessionId: number): Promise<number> {
            return (await call<{ acknowledged: number }>("POST", "/ack", { sessionId })).acknowledged;
        },
        async snoozeSession(sessionId: number, minutes: number): Promise<number> {
            return (await call<{ snoozed: number }>("POST", "/snooze", { sessionId, minutes })).snoozed;
        },
        async sendReceipt(input: { deviceId: number; sessionId: number; stage: number }): Promise<boolean> {
            return (await call<{ recorded: boolean }>("POST", "/receipt", input)).recorded;
        },
        async deliveries(incidentKey: string): Promise<Delivery[]> {
            return (await call<{ deliveries: Delivery[] }>("GET", `/deliveries${query({ incidentKey })}`)).deliveries;
        },
        async getAppUpdate(): Promise<UpdateInfo | null> {
            try {
                return parseUpdateInfo(await call<unknown>("GET", "/app-update"));
            } catch (error) {
                // A server older than the update feature has no such route, which means no release
                if (error instanceof ApiError && error.code === "server" && error.message.endsWith("(404)")) {
                    return null;
                }
                throw error;
            }
        },
    };
}

export type MobileRest = ReturnType<typeof createMobileRest>;
