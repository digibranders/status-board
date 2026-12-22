export type FullScreenState = "enabled" | "disabled" | "unsupported";

export type ReadinessKey = "notifications" | "fullScreen" | "dnd" | "battery";

export interface ReadinessFacts {
    notifications: boolean;
    fullScreen: FullScreenState;
    dndOverride: boolean;
    batteryRestricted: boolean;
}

export interface ReadinessRow {
    key: ReadinessKey;
    label: string;
    ok: boolean;
    detail: string;
    /** The settings page that fixes this row, or null when the row is fine. */
    action: ReadinessKey | null;
}

function row(key: ReadinessKey, label: string, ok: boolean, okDetail: string, badDetail: string): ReadinessRow {
    return { key, label, ok, detail: ok ? okDetail : badDetail, action: ok ? null : key };
}

/** Turn the raw phone permission facts into the rows the Alerts screen shows. */
export function readinessRows(facts: ReadinessFacts): ReadinessRow[] {
    return [
        row("notifications", "Notifications", facts.notifications, "Allowed", "Blocked. Emergencies cannot reach you"),
        row("fullScreen", "Wake the screen", facts.fullScreen !== "disabled", "Allowed", "Not allowed. Emergencies cannot wake a locked screen"),
        row("dnd", "Break through Do Not Disturb", facts.dndOverride, "On", "Off. Emergencies are silenced by Do Not Disturb"),
        row("battery", "Battery", !facts.batteryRestricted, "Unrestricted", "Optimized. Android may delay alerts when the phone sleeps"),
    ];
}
