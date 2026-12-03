import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { parseAlertPayload } from "./payload";

/**
 * Behavior of an alert that arrives while the app is open. On iPhone a ringing emergency keeps its sound but shows no
 * banner, because the in-app card is already on screen. Everything else shows and sounds as usual.
 */
export function installForegroundHandler(): void {
    Notifications.setNotificationHandler({
        handleNotification: async (notification) => {
            const payload = parseAlertPayload(notification.request.content.data);
            const ringingOnIphone = payload?.type === "emergency" && payload.ring && Platform.OS === "ios";
            return {
                shouldPlaySound: true,
                shouldShowBanner: !ringingOnIphone,
                shouldShowList: true,
                shouldSetBadge: false,
            };
        },
    });
}
