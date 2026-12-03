import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { AppState, Platform } from "react-native";
import { createMobileRest, type MobileRest } from "../api/mobileRest";
import { secureStore } from "../auth/secureStore";
import { createSessionStorage } from "../auth/sessionStorage";
import { planAction } from "./actions";
import { parseAlertPayload, parseAndroidDisplay, type AlertPayload } from "./payload";
import { performAction } from "./perform";
import { savedDeviceId } from "./register";
import { playRingTone } from "./tonePlayer";
import { wakeSpecFor } from "./wake";
import { showWakeNotification } from "./wakeNotification";

export const ALERT_TASK = "status-board-alerts";

/** The REST client of the signed in user, or null when nobody is signed in. Built here because React is not loaded. */
async function signedInRest(): Promise<MobileRest | null> {
    const session = await createSessionStorage(secureStore).load();
    return session ? createMobileRest(session) : null;
}

/** Tell the server this phone received ring number `stage` of a session. A failure is ignored: the server retries by ringing again. */
async function sendReceipt(payload: AlertPayload, rest: MobileRest | null): Promise<void> {
    const { sessionId, stage } = payload;
    if (!rest || !sessionId || !stage) {
        return;
    }
    const deviceId = Number(await savedDeviceId());
    if (!Number.isInteger(deviceId)) {
        return;
    }
    try {
        await rest.sendReceipt({ deviceId, sessionId, stage });
    } catch {
        // Ignored on purpose
    }
}

/** While the app is open Android shows nothing for a data message, so show it here. */
async function presentLocally(data: unknown, payload: AlertPayload): Promise<void> {
    if (Platform.OS !== "android" || AppState.currentState !== "active") {
        return;
    }
    const display = parseAndroidDisplay(data);
    if (!display) {
        return;
    }
    await Notifications.scheduleNotificationAsync({
        identifier: display.tag,
        content: {
            title: display.title,
            body: display.message,
            data: { ...payload },
            categoryIdentifier: display.categoryId ?? undefined,
            sticky: display.sticky,
        },
        trigger: { channelId: display.channelId },
    });
}

TaskManager.defineTask<Notifications.NotificationTaskPayload>(ALERT_TASK, async ({ data, error }) => {
    try {
        if (error || !data) {
            return Notifications.BackgroundNotificationTaskResult.NoData;
        }
        if ("actionIdentifier" in data) {
            // A button pressed on Android while the app was in the background or closed
            const action = planAction(data.actionIdentifier, parseAlertPayload(data.notification.request.content.data));
            const rest = await signedInRest();
            if (rest) {
                const handled = await performAction(action, rest);
                // A stale notification makes the server answer 0: keep it, so nobody believes the outage was handled
                if (handled !== null && handled > 0) {
                    await Notifications.dismissNotificationAsync(data.notification.request.identifier);
                }
            }
            return Notifications.BackgroundNotificationTaskResult.NewData;
        }
        const payload = parseAlertPayload(data.data);
        if (!payload) {
            return Notifications.BackgroundNotificationTaskResult.NoData;
        }
        if (payload.type === "emergency" && payload.ring) {
            await sendReceipt(payload, await signedInRest());
        }
        await presentLocally(data.data, payload);
        if (Platform.OS === "android" && payload.type === "emergency" && payload.ring) {
            await playRingTone(payload.stage);
            // currentState is null before React Native reports it, which counts as not active
            const wake = wakeSpecFor(payload, AppState.currentState ?? "unknown", Platform.OS);
            if (wake) {
                await showWakeNotification(wake);
            }
        }
        return Notifications.BackgroundNotificationTaskResult.NewData;
    } catch {
        // A background task that throws can be disabled by the OS, so it never does
        return Notifications.BackgroundNotificationTaskResult.NoData;
    }
});

/** Ask Expo to run the alert task for every incoming alert and, on Android, every notification button press. */
export async function registerAlertTask(): Promise<void> {
    await Notifications.registerTaskAsync(ALERT_TASK);
}
