/** A notification row as the server sends it in `notificationList`. */
export interface RawNotification {
    id: number;
    name: string;
    /** JSON text of the channel settings, which includes its `type` */
    config: string;
    active: boolean;
    isDefault?: boolean;
}

export interface Channel {
    id: number;
    name: string;
    /** Provider type such as `MobilePush`, `smtp`, `teams` or `webhook`, or `unknown` when the config cannot be read */
    type: string;
    isDefault: boolean;
    /** The stored settings, or an empty object when they cannot be read */
    config: Record<string, unknown>;
}

export function parseChannels(list: RawNotification[]): Channel[] {
    return list.map((item) => {
        let type = "unknown";
        let config: Record<string, unknown> = {};
        try {
            const parsed: unknown = JSON.parse(item.config);
            if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
                config = parsed as Record<string, unknown>;
                if (typeof config.type === "string") {
                    type = config.type;
                }
            }
        } catch {
            // A config that is not JSON still gets listed, so the user can see and remove it
        }
        return { id: item.id, name: item.name, type, isDefault: item.isDefault === true, config };
    });
}
