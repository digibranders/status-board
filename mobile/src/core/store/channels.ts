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
}

export function parseChannels(list: RawNotification[]): Channel[] {
    return list.map((item) => {
        let type = "unknown";
        try {
            const config = JSON.parse(item.config) as { type?: unknown };
            if (typeof config.type === "string") {
                type = config.type;
            }
        } catch {
            // A config that is not JSON still gets listed, so the user can see and remove it
        }
        return { id: item.id, name: item.name, type, isDefault: item.isDefault === true };
    });
}
