import type { AlertPayload } from "./payload";

export const WAKE_CHANNEL_ID = "emergency_wake";

export interface WakeSpec {
    id: string;
    title: string;
    body: string;
    channelId: typeof WAKE_CHANNEL_ID;
    timeoutMs: number;
}

/**
 * Plan the short silent notification that lights a locked Android screen for an emergency ring.
 * @returns The notification to show, or null when none is needed (not Android, not a ring, or the app is open)
 */
export function wakeSpecFor(payload: AlertPayload | null, appState: string, platform: string): WakeSpec | null {
    if (platform !== "android" || !payload || payload.type !== "emergency" || !payload.ring || appState === "active") {
        return null;
    }
    const count = payload.count ?? 1;
    return {
        id: `wake-${payload.sessionId ?? 0}`,
        title: "Emergency",
        body: count === 1 ? "1 monitor is down" : `${count} monitors are down`,
        channelId: WAKE_CHANNEL_ID,
        timeoutMs: 15000,
    };
}
