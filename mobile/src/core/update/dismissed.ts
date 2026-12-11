import type { KeyValueStore } from "../auth/sessionStorage";

export const DISMISSED_UPDATE_KEY = "update.dismissedVersion";

/**
 * @param store Key-value store, the secure store in the app
 * @returns The version the user chose Later on, or null
 */
export async function loadDismissedVersion(store: KeyValueStore): Promise<string | null> {
    return store.getItem(DISMISSED_UPDATE_KEY);
}

/**
 * Remembers that the user chose Later on this version, so the popup stays quiet until a newer one exists.
 * @param store Key-value store, the secure store in the app
 * @param version Version the user dismissed
 * @returns Nothing
 */
export async function dismissVersion(store: KeyValueStore, version: string): Promise<void> {
    await store.setItem(DISMISSED_UPDATE_KEY, version);
}
