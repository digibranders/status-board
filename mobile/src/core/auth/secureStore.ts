import * as SecureStore from "expo-secure-store";
import type { KeyValueStore } from "./sessionStorage";

/**
 * Keychain on iOS and Keystore on Android. `AFTER_FIRST_UNLOCK` lets a notification action such as Acknowledge read
 * the token while the phone is locked and the app is not running.
 */
const options: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

export const secureStore: KeyValueStore = {
    getItem: (key) => SecureStore.getItemAsync(key, options),
    setItem: (key, value) => SecureStore.setItemAsync(key, value, options),
    deleteItem: (key) => SecureStore.deleteItemAsync(key, options),
};
