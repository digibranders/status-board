import type { Monitor } from "../store/monitorState";

/** Monitors that send through the channel, sorted by name (case-insensitive). */
export function monitorsUsingChannel(monitors: Record<number, Monitor>, channelId: number): Monitor[] {
    return Object.values(monitors)
        .filter((monitor) => monitor.notificationIDList?.[String(channelId)] === true)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}
