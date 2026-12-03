/** Reads the build-time default server address from the Expo `extra` config. Returns "" when none is set. */
export function defaultServerAddress(extra: unknown): string {
    if (typeof extra !== "object" || extra === null) {
        return "";
    }
    const value = (extra as { defaultServerUrl?: unknown }).defaultServerUrl;
    return typeof value === "string" ? value.trim() : "";
}
