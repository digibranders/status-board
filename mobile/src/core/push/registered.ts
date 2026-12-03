/**
 * The server lists every phone of the account. This phone is registered only when the id it saved at registration is
 * among them, so another phone of the same account does not count.
 */
export function isThisPhoneRegistered(devices: { id: number }[], savedId: string | null): boolean {
    const id = Number(savedId);
    return savedId !== null && Number.isInteger(id) && devices.some((device) => device.id === id);
}

export interface EmergencyChannelStatus {
    exists: boolean;
    bypassDnd: boolean;
}

/** What the emergency channel lets us tell the user. The channel is null when it was never created. */
export function toEmergencyChannelStatus(channel: { bypassDnd: boolean } | null): EmergencyChannelStatus {
    return { exists: channel !== null, bypassDnd: channel?.bypassDnd === true };
}
