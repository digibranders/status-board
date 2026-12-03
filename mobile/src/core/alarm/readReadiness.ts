import { Platform } from "react-native";
import notifee, { AndroidNotificationSetting, AuthorizationStatus } from "react-native-notify-kit";
import type { FullScreenState, ReadinessFacts, ReadinessKey } from "./readiness";

const EMERGENCY_CHANNEL_ID = "emergency";

const ALL_OK: ReadinessFacts = { notifications: true, fullScreen: "enabled", dndOverride: true, batteryRestricted: false };

/** One read that must not fail the whole card: a read that throws counts as not ready, so the user is sent to the page. */
async function safely<T>(read: () => Promise<T>, fallback: T): Promise<T> {
    try {
        return await read();
    } catch {
        return fallback;
    }
}

function toFullScreenState(setting: AndroidNotificationSetting | undefined): FullScreenState {
    if (setting === undefined || setting === AndroidNotificationSetting.NOT_SUPPORTED) {
        return "unsupported";
    }
    return setting === AndroidNotificationSetting.ENABLED ? "enabled" : "disabled";
}

/** Read what the alarm needs from the phone. Android only: any other platform reports everything ready. Never throws. */
export async function readReadiness(): Promise<ReadinessFacts> {
    if (Platform.OS !== "android") {
        return ALL_OK;
    }
    const settings = await safely(() => notifee.getNotificationSettings(), null);
    const [dndOverride, batteryRestricted] = await Promise.all([
        safely(async () => (await notifee.getChannel(EMERGENCY_CHANNEL_ID))?.bypassDnd === true, false),
        safely(() => notifee.isBatteryOptimizationEnabled(), true),
    ]);
    return {
        notifications: settings?.authorizationStatus === AuthorizationStatus.AUTHORIZED,
        fullScreen: settings ? toFullScreenState(settings.android.fullScreenIntent) : "disabled",
        dndOverride,
        batteryRestricted,
    };
}

/** Open the Android settings page that fixes one row. Never throws. */
export async function openSettingsFor(action: ReadinessKey): Promise<void> {
    try {
        if (action === "battery") {
            await notifee.openBatteryOptimizationSettings();
        } else if (action === "dnd") {
            await notifee.openNotificationSettings(EMERGENCY_CHANNEL_ID);
        } else {
            await notifee.openNotificationSettings();
        }
    } catch {
        // Ignored on purpose: the card stays as it is and the button can be pressed again
    }
}
