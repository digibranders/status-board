import notifee, { AndroidCategory, AndroidImportance, AndroidVisibility } from "react-native-notify-kit";
import { WAKE_CHANNEL_ID, type WakeSpec } from "./wake";

let channelReady: Promise<string> | null = null;

/** Create the silent wake channel once per process. Sound is omitted on purpose: the library plays none by default. */
function ensureChannel(): Promise<string> {
    channelReady ??= notifee.createChannel({
        id: WAKE_CHANNEL_ID,
        name: "Emergency wake",
        importance: AndroidImportance.HIGH,
        vibration: false,
        lights: false,
        bypassDnd: true,
        visibility: AndroidVisibility.PUBLIC,
    });
    return channelReady;
}

/** Show a silent notification with a full-screen action so Android turns the locked screen on. Never throws. */
export async function showWakeNotification(spec: WakeSpec): Promise<void> {
    try {
        const channelId = await ensureChannel();
        await notifee.displayNotification({
            id: spec.id,
            title: spec.title,
            body: spec.body,
            android: {
                channelId,
                category: AndroidCategory.ALARM,
                importance: AndroidImportance.HIGH,
                smallIcon: "notification_icon",
                color: "#6B9AFF",
                autoCancel: true,
                timeoutAfter: spec.timeoutMs,
                fullScreenAction: { id: "wake" },
                pressAction: { id: "default" },
            },
        });
    } catch {
        // Ignored on purpose: the real emergency notification and the ring tone do not depend on this one
        channelReady = null;
    }
}
