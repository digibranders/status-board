export type AlertType = "emergency" | "alert" | "recovery" | "notice" | "test";
export type AlarmSessionState = "ringing" | "acknowledged" | "snoozed" | "gave_up";

const ALERT_TYPES: readonly string[] = ["emergency", "alert", "recovery", "notice", "test"];

export interface AlertPayload {
    v: 2;
    type: AlertType;
    ring: boolean;
    // emergency only
    sessionId?: number;
    stage?: number;
    state?: AlarmSessionState;
    count?: number;
    incidents?: { key: string; monitorId: number; name: string }[];
    // alert, recovery, notice
    incidentKey?: string;
    monitorId?: number;
    // notice about an error, sent by servers that track errors: the issue to open. Older servers omit it.
    issueId?: number;
    // notice that a newer app version can be installed. Older apps and servers omit both fields.
    kind?: string;
    version?: string;
}

/** What Expo needs to show an Android data message locally while the app is open. */
export interface AndroidDisplay {
    title: string;
    message: string;
    channelId: string;
    tag: string;
    categoryId: string | null;
    sticky: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parse a JSON string into an object, or null. Never throws. */
function parseObject(text: string): Record<string, unknown> | null {
    try {
        const value: unknown = JSON.parse(text);
        return isRecord(value) ? value : null;
    } catch {
        return null;
    }
}

function isPayload(value: Record<string, unknown>): boolean {
    return value.v === 2 && typeof value.type === "string" && ALERT_TYPES.includes(value.type) && typeof value.ring === "boolean";
}

/** Unwrap `{ dataString }` into the data map it holds. Other inputs pass through. */
function unwrapDataString(input: unknown): Record<string, unknown> | null {
    if (!isRecord(input)) {
        return null;
    }
    return typeof input.dataString === "string" ? parseObject(input.dataString) : input;
}

/**
 * Find the version 2 payload in whatever the platform handed over. Accepts the payload itself, `{ body: "<json>" }`
 * (Android FCM data), `{ body: { ...payload } }` (iPhone) and `{ dataString }` (Expo background task on Android).
 * @returns The payload, or null when the input is not a version 2 alert
 */
export function parseAlertPayload(input: unknown): AlertPayload | null {
    const data = unwrapDataString(input);
    if (!data) {
        return null;
    }
    if (isPayload(data)) {
        return data as unknown as AlertPayload;
    }
    const body = typeof data.body === "string" ? parseObject(data.body) : isRecord(data.body) ? data.body : null;
    return body && isPayload(body) ? (body as unknown as AlertPayload) : null;
}

/** Read the display fields of an Android data message. Null when title, message, channelId or tag is missing. */
export function parseAndroidDisplay(input: unknown): AndroidDisplay | null {
    const data = unwrapDataString(input);
    if (!data) {
        return null;
    }
    const { title, message, channelId, tag, categoryId, sticky } = data;
    if (typeof title !== "string" || typeof message !== "string" || typeof channelId !== "string" || typeof tag !== "string") {
        return null;
    }
    return {
        title,
        message,
        channelId,
        tag,
        categoryId: typeof categoryId === "string" && categoryId !== "" ? categoryId : null,
        sticky: sticky === "true" || sticky === true,
    };
}
