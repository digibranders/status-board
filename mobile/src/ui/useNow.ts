import { useEffect, useState } from "react";

/** The current time in milliseconds, refreshed on an interval so durations such as "Down for 4 min" stay live. */
export function useNow(intervalMs = 30_000): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), intervalMs);
        return () => clearInterval(timer);
    }, [intervalMs]);
    return now;
}
