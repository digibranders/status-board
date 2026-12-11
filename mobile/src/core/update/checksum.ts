const SHA256_HEX = /^[0-9a-fA-F]{64}$/;

/**
 * Reads the digest from a `.sha256` file. Accepts a bare digest, or a line written by `sha256sum`, which is the digest
 * followed by the file name.
 * @param text Contents of the checksum file
 * @returns The digest in lower case, or null when the text does not start with a SHA-256 digest
 */
export function parseSha256File(text: string): string | null {
    const first = text.trim().split(/\s+/)[0] ?? "";
    return SHA256_HEX.test(first) ? first.toLowerCase() : null;
}

/**
 * @param expected Digest from the release
 * @param actual Digest computed from the downloaded file
 * @returns True when both are the same digest, ignoring letter case
 */
export function checksumMatches(expected: string, actual: string): boolean {
    return expected.toLowerCase() === actual.toLowerCase();
}

/**
 * @param bytes Digest bytes
 * @returns The bytes as lower case hexadecimal, two digits per byte
 */
export function toHex(bytes: Uint8Array): string {
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
