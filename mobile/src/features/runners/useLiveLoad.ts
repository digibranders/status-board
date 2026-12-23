import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useApp } from "@/core/app/useApp";
import { useLoad } from "@/ui/useLoad";

/** GitHub sends several events at once, so wait until they stop */
const SETTLE_MS = 500;

function useInForeground(): boolean {
    const [active, setActive] = useState(AppState.currentState !== "background");
    useEffect(() => {
        const subscription = AppState.addEventListener("change", (state) => setActive(state !== "background"));
        return () => subscription.remove();
    }, []);
    return active;
}

/**
 * useLoad for CI data. While the screen is in front it also loads again when the server says runs changed, and, when
 * `every` gives a number of milliseconds, that long after each answer. Without a connection it keeps what it has.
 */
export function useLiveLoad<T>(load: () => Promise<T>, every?: number | ((data: T | null, error: string | null) => number | null)) {
    const live = useApp((s) => s.connectionState === "live");
    const version = useApp((s) => s.runsVersion);
    const inForeground = useInForeground();
    const result = useLoad(load, live);
    const { answer, refresh } = result;
    const seen = useRef(version);

    useFocusEffect(
        useCallback(() => {
            if (seen.current === version) {
                return undefined;
            }
            const timer = setTimeout(() => {
                seen.current = version;
                refresh();
            }, SETTLE_MS);
            return () => clearTimeout(timer);
        }, [version, refresh])
    );

    const wait = typeof every === "function" ? every(result.data, result.error) : (every ?? null);
    useFocusEffect(
        useCallback(() => {
            // Counted from the answer, so a slow server is never asked again before it answers
            if (wait === null || !answer || !inForeground) {
                return undefined;
            }
            const timer = setTimeout(refresh, wait);
            return () => clearTimeout(timer);
        }, [wait, answer, inForeground, refresh])
    );

    return result;
}
