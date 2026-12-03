import type { DeviceCapabilities, DeviceInput } from "../api/mobileRest";

export interface AndroidChannelSpec {
    /** Must equal the channel id the server sends. */
    id: string;
    /** Shown in the phone's settings */
    name: string;
    description: string;
    importance: "max" | "high" | "low";
    /** Base name of a file in assets/sounds, without extension. Null for no sound. */
    sound: string | null;
    audioUsage: "alarm" | "notification";
    vibrationPattern: number[];
    bypassDnd: boolean;
    lockscreen: "public";
}

export const ANDROID_CHANNELS: AndroidChannelSpec[] = [
    {
        id: "emergency",
        name: "Emergency",
        description: "Critical monitors that go down. Rings on the alarm volume.",
        importance: "max",
        sound: "emergency_soft",
        audioUsage: "alarm",
        vibrationPattern: [0, 400, 150, 400, 150, 800],
        bypassDnd: true,
        lockscreen: "public",
    },
    {
        id: "emergency_repeat",
        name: "Emergency, repeat",
        description: "Repeats of an emergency nobody acknowledged. Louder.",
        importance: "max",
        sound: "emergency_full",
        audioUsage: "alarm",
        vibrationPattern: [0, 400, 150, 400, 150, 800, 400, 400, 150, 400, 150, 800],
        bypassDnd: true,
        lockscreen: "public",
    },
    {
        id: "alerts",
        name: "Alerts",
        description: "Normal monitors going down.",
        importance: "high",
        sound: "alert",
        audioUsage: "notification",
        vibrationPattern: [0, 250, 120, 250],
        bypassDnd: false,
        lockscreen: "public",
    },
    {
        id: "recoveries",
        name: "Recoveries",
        description: "Monitors coming back up.",
        importance: "high",
        sound: "recovery",
        audioUsage: "notification",
        vibrationPattern: [0, 120],
        bypassDnd: false,
        lockscreen: "public",
    },
    {
        id: "notices",
        name: "Notices",
        description: "Low severity monitors, certificate and domain expiry. Silent.",
        importance: "low",
        sound: null,
        audioUsage: "notification",
        vibrationPattern: [],
        bypassDnd: false,
        lockscreen: "public",
    },
];

export function buildDevicePayload(input: {
    token: string;
    platform: "ios" | "android";
    deviceName: string | null;
    appVersion: string;
    osVersion: string;
    capabilities: DeviceCapabilities;
}): DeviceInput {
    return {
        platform: input.platform,
        pushToken: input.token,
        deviceName: input.deviceName || "Phone",
        appVersion: input.appVersion,
        osVersion: input.osVersion,
        capabilities: input.capabilities,
    };
}
