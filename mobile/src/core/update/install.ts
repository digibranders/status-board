import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { checksumMatches, parseSha256File, toHex } from "./checksum";
import type { UpdateInfo } from "./update";

const APK_MIME_TYPE = "application/vnd.android.package-archive";
const ACTION_VIEW = "android.intent.action.VIEW";
const FLAG_GRANT_READ_URI_PERMISSION = 1;

/**
 * @param url Address of the `.sha256` file of the release
 * @returns The expected SHA-256 digest in lower case
 * @throws {Error} When the file cannot be read or does not start with a digest
 */
export async function fetchExpectedDigest(url: string): Promise<string> {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error("The checksum for this release could not be downloaded.");
    }
    const digest = parseSha256File(await response.text());
    if (digest === null) {
        throw new Error("The checksum for this release is not valid.");
    }
    return digest;
}

/**
 * Downloads the APK into the cache folder. Earlier downloads are removed first, so only one APK is kept.
 * @param info Release to download
 * @param onProgress Receives the fraction downloaded, from 0 to 1
 * @returns The downloaded file
 * @throws {Error} When the download does not finish
 */
export async function downloadApk(info: UpdateInfo, onProgress: (fraction: number) => void): Promise<File> {
    const folder = new Directory(Paths.cache, "app-update");
    if (folder.exists) {
        folder.delete();
    }
    folder.create({ intermediates: true });

    const target = new File(folder, `status-board-${info.version}.apk`);
    const task = File.createDownloadTask(info.apkUrl, target, {
        onProgress: ({ bytesWritten, totalBytes }) => onProgress(totalBytes > 0 ? Math.min(1, bytesWritten / totalBytes) : 0),
    });
    const file = await task.downloadAsync();
    if (!file) {
        throw new Error("The download did not finish. Try again.");
    }
    return file;
}

/**
 * Hashes the file's bytes and compares them with the expected digest. A file that does not match is deleted, so it can
 * never be installed.
 * @param file Downloaded APK
 * @param expected Expected SHA-256 digest
 * @returns Nothing when the digest matches
 * @throws {Error} When the digest does not match
 */
export async function verifyApk(file: File, expected: string): Promise<void> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
    if (!checksumMatches(expected, toHex(new Uint8Array(digest)))) {
        file.delete();
        throw new Error("The download does not match its checksum, so it was discarded. Try again.");
    }
}

/**
 * Opens the Android package installer for a verified APK. When this app may not install packages yet, the system
 * installer shows its own screen that leads to the "install unknown apps" setting.
 * @param file Verified APK
 * @returns Nothing once the installer has been opened
 */
export async function openInstaller(file: File): Promise<void> {
    const contentUri = await getContentUriAsync(file.uri);
    await IntentLauncher.startActivityAsync(ACTION_VIEW, {
        data: contentUri,
        type: APK_MIME_TYPE,
        flags: FLAG_GRANT_READ_URI_PERMISSION,
    });
}
