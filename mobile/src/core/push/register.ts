import * as Device from "expo-device";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { AndroidAudioContentType, AndroidAudioUsage, AndroidImportance, AndroidNotificationVisibility } from "expo-notifications";
import { Platform } from "react-native";
import { createMobileRest, type DeviceCapabilities } from "../api/mobileRest";
import { secureStore } from "../auth/secureStore";
import type { Session } from "../auth/sessionStorage";
import { toEmergencyChannelStatus, type EmergencyChannelStatus } from "./registered";
import { ACTION_ACKNOWLEDGE, ACTION_SNOOZE } from "./actions";
import { ANDROID_CHANNELS, buildDevicePayload, type AndroidChannelSpec } from "./channels";
import { registerAlertTask } from "./task";

const DEVICE_ID_KEY = "deviceId";

const IMPORTANCE: Record<AndroidChannelSpec["importance"], AndroidImportance> = {
    max: AndroidImportance.MAX,
    high: AndroidImportance.HIGH,
    low: AndroidImportance.LOW,
};

const VISIBILITY: Record<AndroidChannelSpec["lockscreen"], AndroidNotificationVisibility> = {
    public: AndroidNotificationVisibility.PUBLIC,
};

/** Create the Android channels the server's push messages name. Does nothing on iOS. */
export async function ensureChannels(): Promise<void> {
    if (Platform.OS !== "android") {
        return;
    }
    for (const channel of ANDROID_CHANNELS) {
        const input: Notifications.NotificationChannelInput = {
            name: channel.name,
            description: channel.description,
            importance: IMPORTANCE[channel.importance],
            vibrationPattern: channel.vibrationPattern,
            enableVibrate: channel.vibrationPattern.length > 0,
            bypassDnd: channel.bypassDnd,
            lockscreenVisibility: VISIBILITY[channel.lockscreen],
        };
        // Leave the keys out entirely when unused: the native side acts on a key being present
        if (channel.sound !== null) {
            input.sound = `${channel.sound}.wav`;
        }
        if (channel.audioUsage === "alarm") {
            input.audioAttributes = { usage: AndroidAudioUsage.ALARM, contentType: AndroidAudioContentType.SONIFICATION };
        }
        await Notifications.setNotificationChannelAsync(channel.id, input);
    }
}

/**
 * The Acknowledge and Snooze buttons of a ringing emergency. On iPhone a press reaches JavaScript only when the button
 * opens the app. On Android the background task handles it without opening the app.
 */
export async function ensureCategories(): Promise<void> {
    const options = { opensAppToForeground: Platform.OS === "ios" };
    await Notifications.setNotificationCategoryAsync("emergency", [
        { identifier: ACTION_ACKNOWLEDGE, buttonTitle: "Acknowledge", options },
        { identifier: ACTION_SNOOZE, buttonTitle: "Snooze 1 h", options },
    ]);
}

export type PermissionState = "granted" | "denied" | "undetermined";

export async function notificationPermission(): Promise<PermissionState> {
    const result = await Notifications.getPermissionsAsync();
    if (result.granted) {
        return "granted";
    }
    return result.canAskAgain ? "undetermined" : "denied";
}

/** Ask for permission. Critical alerts are not requested until Apple grants the entitlement. */
export async function requestNotificationPermission(): Promise<PermissionState> {
    const result = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowSound: true, allowBadge: false },
    });
    return result.granted ? "granted" : result.canAskAgain ? "undetermined" : "denied";
}

/** Whether the emergency channel exists and may break through Do Not Disturb. Null on iPhone, which has no channels. */
export async function emergencyChannelStatus(): Promise<EmergencyChannelStatus | null> {
    if (Platform.OS !== "android") {
        return null;
    }
    return toEmergencyChannelStatus(await Notifications.getNotificationChannelAsync("emergency"));
}

/** What this phone can do for alerts, as far as the OS lets an app find out. Reported to the server. */
async function capabilities(): Promise<DeviceCapabilities> {
    if (Platform.OS !== "android") {
        return { criticalAlerts: false, timeSensitive: true };
    }
    const emergency = await Notifications.getNotificationChannelAsync("emergency");
    return { dndBypass: emergency?.bypassDnd === true };
}

/** Channels, buttons, background task and token, then tell the server and keep the id it gives. Needs permission already. */
async function registerWithServer(session: Session): Promise<void> {
    await ensureChannels();
    await ensureCategories();
    await registerAlertTask();

    // A native token: FCM on Android, APNs on iOS. The server sends to each through its own service.
    const token = await Notifications.getDevicePushTokenAsync();
    const device = await createMobileRest(session).registerDevice(
        buildDevicePayload({
            token: String(token.data),
            platform: Platform.OS === "ios" ? "ios" : "android",
            deviceName: Device.deviceName,
            appVersion: Constants.expoConfig?.version ?? "0",
            osVersion: Device.osVersion ?? "",
            capabilities: await capabilities(),
        })
    );
    await secureStore.setItem(DEVICE_ID_KEY, String(device.id));
}

/**
 * Register this phone for push: permission, channels, token, then tell the server. Returns false when the user has
 * not allowed notifications or this is not a real device, so the caller can explain what is missing.
 */
export async function registerThisDevice(session: Session): Promise<boolean> {
    if (!Device.isDevice) {
        return false;
    }
    if ((await requestNotificationPermission()) !== "granted") {
        return false;
    }
    await registerWithServer(session);
    return true;
}

/**
 * Re-send this phone's token and capabilities without ever asking for permission. Push tokens change (restore,
 * reinstall, cleared data), and the server drops a phone whose token stops working. The server upserts by token, so
 * calling this often is safe. Returns false when this is not a real device or notifications are not allowed.
 */
export async function refreshRegistration(session: Session): Promise<boolean> {
    if (!Device.isDevice || (await notificationPermission()) !== "granted") {
        return false;
    }
    await registerWithServer(session);
    return true;
}

/** The id the server gave this phone when it registered, or null when it never did. */
export function savedDeviceId(): Promise<string | null> {
    return secureStore.getItem(DEVICE_ID_KEY);
}

/** Remove this phone from the server at sign out, so it stops receiving alerts for an account it left. */
export async function unregisterThisDevice(session: Session): Promise<void> {
    const id = await secureStore.getItem(DEVICE_ID_KEY);
    if (!id) {
        return;
    }
    await createMobileRest(session).removeDevice(Number(id));
    await secureStore.deleteItem(DEVICE_ID_KEY);
}
