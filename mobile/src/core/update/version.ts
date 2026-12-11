const PLAIN_VERSION = /^\d+(\.\d+)*$/;

/**
 * True for plain dotted numbers such as "1.4" or "1.10.0". Pre-releases such as "1.4.0-beta.1" are not plain, so a
 * pre-release never counts as an update.
 * @param text Text that may be a version
 * @returns Whether the text is a plain version
 */
export function isPlainVersion(text: string): boolean {
    return PLAIN_VERSION.test(text);
}

/**
 * Compares two plain versions part by part as numbers, so "1.10.0" is newer than "1.9.2". A missing part counts as zero.
 * @param latest Version offered by the server
 * @param installed Version the phone runs
 * @returns True only when both are plain versions and `latest` is higher
 */
export function isNewerVersion(latest: string, installed: string): boolean {
    if (!isPlainVersion(latest) || !isPlainVersion(installed)) {
        return false;
    }
    const a = latest.split(".").map(Number);
    const b = installed.split(".").map(Number);
    const parts = Math.max(a.length, b.length);
    for (let index = 0; index < parts; index += 1) {
        const x = a[index] ?? 0;
        const y = b[index] ?? 0;
        if (x !== y) {
            return x > y;
        }
    }
    return false;
}
