import Constants from "expo-constants";
import { Linking, Platform } from "react-native";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { createMobileRest } from "../api/mobileRest";
import { appStore } from "../app/useApp";
import { secureStore } from "../auth/secureStore";
import { messageOf } from "../errors";
import { dismissVersion, loadDismissedVersion } from "./dismissed";
import { downloadApk, fetchExpectedDigest, openInstaller, verifyApk } from "./install";
import type { UpdateInfo } from "./update";

export type InstallPhase = "idle" | "downloading" | "verifying" | "opening" | "failed";

export interface UpdateState {
    info: UpdateInfo | null;
    checking: boolean;
    checkFailed: boolean;
    dismissedVersion: string | null;
    phase: InstallPhase;
    progress: number;
    error: string | null;
    check: () => Promise<void>;
    later: () => Promise<void>;
    install: () => Promise<void>;
}

/** The version of this build. Native builds take it from app config, so it matches the installed APK. */
export function installedVersion(): string {
    return Constants.expoConfig?.version ?? "";
}

/**
 * Shared update state, so the popup and the Settings row agree on what is available and how far a download got.
 * Android downloads and installs the APK. iPhone opens the release page, because it cannot install an APK.
 */
export const updateStore = createStore<UpdateState>()((set, get) => {
    const busy = (): boolean => get().phase === "downloading" || get().phase === "verifying" || get().phase === "opening";

    return {
        info: null,
        checking: false,
        checkFailed: false,
        dismissedVersion: null,
        phase: "idle",
        progress: 0,
        error: null,

        async check() {
            const session = appStore.getState().session;
            if (!session || get().checking) {
                return;
            }
            set({ checking: true });
            try {
                const [info, dismissedVersion] = await Promise.all([createMobileRest(session).getAppUpdate(), loadDismissedVersion(secureStore)]);
                set({ info, dismissedVersion, checkFailed: false });
            } catch {
                set({ checkFailed: true });
            } finally {
                set({ checking: false });
            }
        },

        async later() {
            const version = get().info?.version;
            if (!version) {
                return;
            }
            await dismissVersion(secureStore, version);
            set({ dismissedVersion: version });
        },

        async install() {
            const info = get().info;
            if (!info || busy()) {
                return;
            }
            if (Platform.OS !== "android") {
                await Linking.openURL(info.releaseUrl);
                return;
            }
            set({ phase: "downloading", progress: 0, error: null });
            try {
                const expected = await fetchExpectedDigest(info.sha256Url);
                const file = await downloadApk(info, (progress) => set({ progress }));
                set({ phase: "verifying" });
                await verifyApk(file, expected);
                set({ phase: "opening" });
                await openInstaller(file);
                set({ phase: "idle" });
            } catch (error) {
                set({ phase: "failed", error: messageOf(error) });
            }
        },
    };
});

/** Checks the server for a newer release. Quiet when the phone is signed out. */
export function checkForUpdates(): Promise<void> {
    return updateStore.getState().check();
}

/**
 * @param selector Picks the part of the update state a component needs
 * @returns The selected value
 */
export function useUpdate<T>(selector: (state: UpdateState) => T): T {
    return useStore(updateStore, selector);
}
