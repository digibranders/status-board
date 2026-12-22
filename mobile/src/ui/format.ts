import type { Summary } from "../core/store/monitorState";

const SERVER_TIME = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(?:\.\d+)?$/;

/** The server stores UTC times as `YYYY-MM-DD HH:mm:ss(.SSS)`. @returns Milliseconds since the epoch, or null */
export function parseServerTime(value: string | null | undefined): number | null {
    const match = value ? SERVER_TIME.exec(value) : null;
    if (!match) {
        return null;
    }
    const [, year, month, day, hour, minute, second] = match.map(Number) as [number, number, number, number, number, number, number];
    return Date.UTC(year, month - 1, day, hour, minute, second);
}

/** Two coarse units at most, for example `1 h 18 min` or `3 d`. */
export function formatDuration(seconds: number): string {
    const total = Math.max(0, Math.floor(seconds));
    if (total < 60) {
        return `${total} s`;
    }
    const minutes = Math.floor(total / 60);
    if (minutes < 60) {
        return `${minutes} min`;
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
        const rest = minutes % 60;
        return rest ? `${hours} h ${rest} min` : `${hours} h`;
    }
    const days = Math.floor(hours / 24);
    const restHours = hours % 24;
    return restHours ? `${days} d ${restHours} h` : `${days} d`;
}

/** Uptime as a percentage. It is cut, not rounded, so 99.996% never reads as a perfect 100%. */
export function formatUptime(fraction: number | null | undefined): string {
    if (fraction === null || fraction === undefined) {
        return "-";
    }
    if (fraction >= 1) {
        return "100%";
    }
    if (fraction <= 0) {
        return "0%";
    }
    return `${(Math.floor(fraction * 10000 + 1e-6) / 100).toFixed(2)}%`;
}

export function timeAgo(value: string | null | undefined, now: number = Date.now()): string {
    const time = parseServerTime(value);
    if (time === null) {
        return "-";
    }
    const seconds = Math.floor((now - time) / 1000);
    if (seconds < 0) {
        return "just now";
    }
    if (seconds < 60) {
        return `${seconds} s ago`;
    }
    if (seconds < 3600) {
        return `${Math.floor(seconds / 60)} min ago`;
    }
    if (seconds < 86400) {
        return `${Math.floor(seconds / 3600)} h ago`;
    }
    return `${Math.floor(seconds / 86400)} d ago`;
}

/** The headline and detail line of the Monitors screen. */
export function describeSummary(summary: Summary): { headline: string; detail: string } {
    const noun = summary.total === 1 ? "monitor" : "monitors";
    const upLine = `${summary.up} of ${summary.total} ${noun} up`;

    switch (summary.kind) {
        case "empty":
            return { headline: "Nothing monitored yet", detail: "Add a monitor to start." };
        case "allPaused":
            return { headline: "All monitors are paused", detail: `${summary.paused} paused` };
        case "oneDown":
            return { headline: `${summary.downNames[0]} is down`, detail: upLine };
        case "someDown":
            return { headline: `${summary.down} monitors are down`, detail: upLine };
        case "checking":
            return { headline: "Checking your monitors", detail: `${upLine} so far` };
        default:
            return { headline: "All systems up", detail: summary.paused > 0 ? `${upLine}, ${summary.paused} paused` : upLine };
    }
}

/** A day such as `31 Jan 2027`, from a server time or any other date text. "-" when it is not a date. */
export function formatDay(value: string): string {
    const date = new Date(parseServerTime(value) ?? value);
    return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** Local time as 24 hour `HH:mm` with a leading zero. */
export function formatClock(ms: number): string {
    const date = new Date(ms);
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** Bar heights in points for a count chart: the tallest value fills `max`, and zero keeps a one point stub. */
export function barHeights(values: number[], max: number): number[] {
    const top = Math.max(0, ...values);
    return values.map((value) => (top > 0 && value > 0 ? Math.max(1, Math.round((value / top) * max)) : 1));
}
