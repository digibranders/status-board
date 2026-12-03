/**
 * The server lists every phone of the account. This phone is registered only when the id it saved at registration is
 * among them, so another phone of the same account does not count.
 */
export function isThisPhoneRegistered(devices: { id: number }[], savedId: string | null): boolean {
    const id = Number(savedId);
    return savedId !== null && Number.isInteger(id) && devices.some((device) => device.id === id);
}

/**
 * When the phone with the saved id last confirmed an emergency ring, as the server's UTC text, or null when it never did
 * or is not in the list.
 */
export function lastEmergencyFor(
    devices: { id: number; last_emergency_received_at?: string | null }[],
    savedId: string | null
): string | null {
    if (!isThisPhoneRegistered(devices, savedId)) {
        return null;
    }
    return devices.find((device) => device.id === Number(savedId))?.last_emergency_received_at ?? null;
}

export interface EmergencyChannelStatus {
    exists: boolean;
    bypassDnd: boolean;
}

/** What the emergency channel lets us tell the user. The channel is null when it was never created. */
export function toEmergencyChannelStatus(channel: { bypassDnd: boolean } | null): EmergencyChannelStatus {
    return { exists: channel !== null, bypassDnd: channel?.bypassDnd === true };
}

export const REFRESH_INTERVAL_MS = 10 * 60 * 1000;

/** True when the registration was never refreshed in this app run, or the last refresh is at least REFRESH_INTERVAL_MS old. */
export function shouldRefreshRegistration(lastMs: number | null, nowMs: number): boolean {
    return lastMs === null || nowMs - lastMs >= REFRESH_INTERVAL_MS;
}
