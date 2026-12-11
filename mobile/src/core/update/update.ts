import { isNewerVersion, isPlainVersion } from "./version";

/** The newest app release the server knows about. The APK and its checksum are on GitHub. */
export interface UpdateInfo {
    version: string;
    apkUrl: string;
    sha256Url: string;
    releaseUrl: string;
    notes: string;
}

/**
 * Reads the reply of `GET /api/mobile/app-update`. Returns null when the server has no release or the reply is not
 * shaped like one. Only the fields the app uses are kept.
 * @param input Parsed JSON reply
 * @returns The release, or null
 */
export function parseUpdateInfo(input: unknown): UpdateInfo | null {
    if (typeof input !== "object" || input === null) {
        return null;
    }
    const { version, apkUrl, sha256Url, releaseUrl, notes } = input as Record<string, unknown>;
    if (
        typeof version !== "string" ||
        !isPlainVersion(version) ||
        typeof apkUrl !== "string" ||
        typeof sha256Url !== "string" ||
        typeof releaseUrl !== "string"
    ) {
        return null;
    }
    return { version, apkUrl, sha256Url, releaseUrl, notes: typeof notes === "string" ? notes : "" };
}

/**
 * @param installed Version the phone runs
 * @param info Latest release, or null
 * @returns The release when it is newer than the installed version, otherwise null
 */
export function updateAvailable(installed: string, info: UpdateInfo | null): UpdateInfo | null {
    return info !== null && isNewerVersion(info.version, installed) ? info : null;
}

/**
 * The popup appears when an update exists and the user has not chosen Later for that exact version.
 * @param args Installed version, latest release and the version the user dismissed
 * @returns True when the popup should be shown
 */
export function shouldShowPopup(args: { installed: string; info: UpdateInfo | null; dismissedVersion: string | null }): boolean {
    const available = updateAvailable(args.installed, args.info);
    return available !== null && available.version !== args.dismissedVersion;
}

/**
 * Text of the Settings row. A failed check says so instead of claiming the phone is up to date.
 * @param state What the check found
 * @returns Short status text in sentence case
 */
export function updateRowText(state: { checking: boolean; failed: boolean; info: UpdateInfo | null; installed: string }): string {
    if (state.checking) {
        return "Checking";
    }
    if (state.failed) {
        return "Could not check";
    }
    const available = updateAvailable(state.installed, state.info);
    return available ? `Version ${available.version} available` : "Up to date";
}
