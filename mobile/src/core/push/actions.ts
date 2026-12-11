import type { AlertPayload } from "./payload";

export const ACTION_ACKNOWLEDGE = "acknowledge";
export const ACTION_SNOOZE = "snooze";
export const SNOOZE_MINUTES = 60;

export type PlannedAction =
    | { kind: "acknowledge-session"; sessionId: number; route: string }
    | { kind: "snooze-session"; sessionId: number; minutes: number; route: string }
    | { kind: "open"; route: string }
    | { kind: "none" };

const INCIDENT_LIST = "/incidents";
const SETTINGS = "/settings";

/** The route of an incident: `/incident/${encodeURIComponent(key)}`. */
export function incidentRoute(incidentKey: string): string {
    return `/incident/${encodeURIComponent(incidentKey)}`;
}

/** The route of an error issue: `/error/${issueId}`. */
export function errorRoute(issueId: number): string {
    return `/error/${issueId}`;
}

function routeForKey(key: string | undefined): string {
    return key ? incidentRoute(key) : INCIDENT_LIST;
}

/**
 * @param actionId The pressed button's identifier, or anything else for a plain tap on the notification
 * @param payload The alert's payload, or null when it could not be read
 */
export function planAction(actionId: string, payload: AlertPayload | null): PlannedAction {
    if (!payload || payload.type === "test") {
        return { kind: "none" };
    }
    if (payload.kind === "update") {
        return { kind: "open", route: SETTINGS };
    }
    const { issueId } = payload;
    if (payload.type === "notice" && typeof issueId === "number" && Number.isInteger(issueId) && issueId > 0) {
        return { kind: "open", route: errorRoute(issueId) };
    }
    if (payload.type !== "emergency") {
        return { kind: "open", route: routeForKey(payload.incidentKey) };
    }
    const route = routeForKey(payload.incidents?.[0]?.key);
    const { sessionId } = payload;
    if (sessionId !== undefined) {
        if (actionId === ACTION_ACKNOWLEDGE) {
            return { kind: "acknowledge-session", sessionId, route };
        }
        if (actionId === ACTION_SNOOZE) {
            return { kind: "snooze-session", sessionId, minutes: SNOOZE_MINUTES, route };
        }
    }
    return { kind: "open", route };
}
