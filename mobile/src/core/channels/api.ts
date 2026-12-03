import type { Requester } from "../api/socketClient";

/**
 * Create (id null) or replace a channel.
 * @returns The channel id
 * @throws Error when the server does not return the id
 */
export async function saveChannel(request: Requester, notification: Record<string, unknown>, id: number | null): Promise<number> {
    const reply = await request("addNotification", notification, id);
    const savedId = Number(reply.id);
    if (reply.id === null || reply.id === undefined || !Number.isFinite(savedId)) {
        throw new Error("The server did not return the channel id");
    }
    if (notification.applyExisting === true) {
        // The server links every monitor but does not push the list, so ask for it. Best effort: the channel is saved.
        try {
            await request("getMonitorList");
        } catch {
            // A stale list fixes itself on the next monitor update
        }
    }
    return savedId;
}

/** Send a test through the settings in `notification`, saved or not. @returns The provider's success text */
export async function testChannel(request: Requester, notification: Record<string, unknown>): Promise<string> {
    const reply = await request("testNotification", notification);
    return typeof reply.msg === "string" && reply.msg !== "" ? reply.msg : "Test sent";
}

export async function deleteChannel(request: Requester, id: number): Promise<void> {
    await request("deleteNotification", id);
}
