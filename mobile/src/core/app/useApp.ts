import { useMemo } from "react";
import { useStore } from "zustand";
import { createMobileRest, type MobileRest } from "../api/mobileRest";
import { createSocket } from "../api/socketFactory";
import { secureStore } from "../auth/secureStore";
import { createSessionStorage } from "../auth/sessionStorage";
import { unregisterThisDevice } from "../push/register";
import { createAppStore, type AppState } from "./appStore";

export const sessionStorage = createSessionStorage(secureStore);

export const appStore = createAppStore({
    storage: sessionStorage,
    createSocket,
    onSignedOut: unregisterThisDevice,
});

export function useApp<T>(selector: (state: AppState) => T): T {
    return useStore(appStore, selector);
}

/** REST client for the signed in user, or null when signed out. */
export function useRest(): MobileRest | null {
    const session = useApp((s) => s.session);
    return useMemo(() => (session ? createMobileRest(session) : null), [session]);
}
