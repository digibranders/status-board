import { useCallback, useEffect, useState } from "react";
import { messageOf } from "@/core/errors";

interface Result<T> {
    load: () => Promise<T>;
    data: T | null;
    error: string | null;
}

/**
 * Data for one part of a screen. A new `load` starts over, so wrap it in useCallback, and an answer to an older one is
 * dropped. A failed refresh keeps the data that was there. Nothing is asked while `enabled` is false.
 */
export function useLoad<T>(load: () => Promise<T>, enabled = true) {
    const [result, setResult] = useState<Result<T> | null>(null);
    const [tries, setTries] = useState(0);
    const [refreshing, setRefreshing] = useState(false);

    useEffect(() => {
        if (!enabled) {
            return undefined;
        }
        let active = true;
        load()
            .then((data) => active && setResult({ load, data, error: null }))
            .catch((e: unknown) => active && setResult((last) => ({ load, data: last?.load === load ? last.data : null, error: messageOf(e) })))
            .finally(() => active && setRefreshing(false));
        return () => {
            active = false;
        };
    }, [load, enabled, tries]);

    const refresh = useCallback(() => setTries((n) => n + 1), []);

    const current = result?.load === load ? result : null;
    return {
        data: current?.data ?? null,
        error: current?.error ?? null,
        refreshing: refreshing && enabled,
        /** A new object for every answer, null before the first. For timing the next question. */
        answer: current,
        /** Asks again without showing that it does, for updates the person did not ask for */
        refresh,
        reload: () => {
            setRefreshing(true);
            refresh();
        },
    };
}
