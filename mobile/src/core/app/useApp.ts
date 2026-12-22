import { useMemo } from "react";
import { useStore } from "zustand";
import { permissionsOf, type Permissions } from "../access";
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

/** What the signed-in person may do, to hide buttons the server would refuse. */
export function usePermissions(): Permissions {
    return permissionsOf(useApp((s) => s.access));
}

/** REST client for the signed in user, or null when signed out. */
export function useRest(): MobileRest | null {
    const session = useApp((s) => s.session);
    return useMemo(() => (session ? createMobileRest(session) : null), [session]);
}
