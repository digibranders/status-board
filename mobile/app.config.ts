import fs from "node:fs";
import path from "node:path";
import type { ExpoConfig } from "expo/config";

/**
 * Push needs a Firebase project. Put `google-services.json` next to this file for local builds, or point the
 * `GOOGLE_SERVICES_JSON` environment variable at it (EAS file secrets do this). Without one the app still builds
 * and runs, but Android cannot obtain a push token.
 */
function googleServicesFile(): string | undefined {
    const fromEnv = process.env.GOOGLE_SERVICES_JSON;
    if (fromEnv) {
        return fromEnv;
    }
    const local = path.join(__dirname, "google-services.json");
    return fs.existsSync(local) ? "./google-services.json" : undefined;
}

const config: ExpoConfig = {
    name: "Status Board",
    slug: "status-board",
    scheme: "statusboard",
    version: "0.1.1",
    orientation: "portrait",
    icon: "./assets/images/icon.png",
    userInterfaceStyle: "automatic",
    ios: {
        bundleIdentifier: "com.digibranders.statusboard",
        supportsTablet: false,
        infoPlist: {
            UIBackgroundModes: ["remote-notification"],
            ITSAppUsesNonExemptEncryption: false,
        },
        // Time Sensitive needs no approval. The Critical Alerts entitlement
        // (com.apple.developer.usernotifications.critical-alerts) must be added only after Apple grants it,
        // because a profile without it fails to build.
        entitlements: {
            "com.apple.developer.usernotifications.time-sensitive": true,
        },
    },
    android: {
        package: "com.digibranders.statusboard",
        googleServicesFile: googleServicesFile(),
        adaptiveIcon: {
            backgroundColor: "#0B0D10",
            foregroundImage: "./assets/images/android-icon-foreground.png",
            backgroundImage: "./assets/images/android-icon-background.png",
            monochromeImage: "./assets/images/android-icon-monochrome.png",
        },
        permissions: [
            "android.permission.POST_NOTIFICATIONS",
            "android.permission.VIBRATE",
            "android.permission.ACCESS_NOTIFICATION_POLICY",
            "android.permission.USE_FULL_SCREEN_INTENT",
            // Lets the in-app updater open the system installer for the new APK
            "android.permission.REQUEST_INSTALL_PACKAGES",
        ],
        predictiveBackGestureEnabled: false,
    },
    plugins: [
        "expo-router",
        "expo-secure-store",
        "expo-task-manager",
        ["expo-audio", { microphonePermission: false, recordAudioAndroid: false }],
        // arm64 only: nearly every phone from the last several years, and about a third of the size of a four-chip APK
        ["expo-build-properties", { android: { buildArchs: ["arm64-v8a"] } }],
        [
            "expo-splash-screen",
            {
                backgroundColor: "#0B0D10",
                image: "./assets/images/splash-icon.png",
                imageWidth: 120,
            },
        ],
        [
            "expo-notifications",
            {
                color: "#6B9AFF",
                defaultChannel: "alerts",
                icon: "./assets/images/notification-icon.png",
                sounds: [
                    "./assets/sounds/alert.wav",
                    "./assets/sounds/emergency_firm.wav",
                    "./assets/sounds/emergency_full.wav",
                    "./assets/sounds/emergency_soft.wav",
                    "./assets/sounds/recovery.wav",
                ],
            },
        ],
    ],
    experiments: {
        reactCompiler: true,
    },
    extra: {
        defaultServerUrl: process.env.STATUS_BOARD_SERVER_URL ?? "",
        eas: {
            projectId: "a795c0e0-8a7c-4793-8d10-ca84080c18fb",
        },
    },
};

export default config;
