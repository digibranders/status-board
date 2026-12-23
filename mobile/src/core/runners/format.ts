import { formatBytes } from "../servers/format";
import type { AttentionItem, CiStatus, LogLine, LogStep, LiveRun, LiveStep, RunJob, RunStep, StoredStep, TrendPoint } from "./types";

/** View helpers of the Runners area. `src/util-runners.js` in the web app has the same rules, so keep the two in step. */

export type RunLook = "waiting" | "running" | "passed" | "failed" | "cancelled" | "skipped" | "unknown";
export type RunTone = "up" | "down" | "warn" | "accent" | "secondary";

export const LOOKS: Record<RunLook, { tone: RunTone; label: string }> = {
    waiting: { tone: "warn", label: "Waiting" },
    running: { tone: "accent", label: "Running" },
    passed: { tone: "up", label: "Passed" },
    failed: { tone: "down", label: "Failed" },
    cancelled: { tone: "secondary", label: "Cancelled" },
    skipped: { tone: "secondary", label: "Skipped" },
    unknown: { tone: "secondary", label: "Unknown result" },
};

/** The server flags a run as heavy from this percent of the machine's memory. */
export const HEAVY_PERCENT = 80;
/** A step is slow when it takes this many times its usual time. The server uses the same factor. */
export const SLOW_FACTOR = 1.5;
/** Matching lines shown for one step of a log */
export const MAX_MATCHES = 50;

const DAY_SECONDS = 86400;
const DURATION_STEPS = [60, 120, 300, 600, 900, 1200, 1800, 3600, 7200, 14400, 28800, DAY_SECONDS];
/** One run that hung for hours must not flatten the others, so the scale stops at this many times the usual */
const AXIS_USUAL_TIMES = 4;

const EVENT_LABELS: Record<string, string> = {
    push: "Push",
    pull_request: "Pull request",
    workflow_dispatch: "Manual run",
    schedule: "Schedule",
};

const isNumber = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value);

/** How a run, a job or a step should look. */
export function lookOf({ status, conclusion, stale = false }: { status: CiStatus; conclusion: string | null; stale?: boolean }): RunLook {
    if (status !== "completed") {
        return stale ? "unknown" : status === "in_progress" ? "running" : "waiting";
    }
    switch (conclusion) {
        case "success":
            return "passed";
        case "failure":
        case "timed_out":
            return "failed";
        case "cancelled":
        case "skipped":
            return conclusion;
        default:
            return "unknown";
    }
}

/** "58s", "3m 21s" or "1h 04m", and "-" when it is not known. */
export function runDuration(seconds: number | null | undefined): string {
    if (!isNumber(seconds) || seconds < 0) {
        return "-";
    }
    const total = Math.floor(seconds);
    const pad = (n: number) => String(n).padStart(2, "0");
    if (total < 60) {
        return `${total}s`;
    }
    if (total < 3600) {
        return `${Math.floor(total / 60)}m ${pad(total % 60)}s`;
    }
    return `${Math.floor(total / 3600)}h ${pad(Math.floor((total % 3600) / 60))}m`;
}

/** For example "2.3x", or null when the run is not slow. */
export function slowRatio(run: { slow: boolean; durationSeconds: number | null; usualSeconds: number | null }): string | null {
    if (!run.slow || !isNumber(run.durationSeconds) || !isNumber(run.usualSeconds) || run.usualSeconds <= 0) {
        return null;
    }
    return `${(run.durationSeconds / run.usualSeconds).toFixed(1)}x`;
}

/** Average cores busy over a run, or null when it is not known. */
export function avgCores(cpuSeconds: number | null, durationSeconds: number | null): number | null {
    return isNumber(cpuSeconds) && isNumber(durationSeconds) && durationSeconds > 0 ? cpuSeconds / durationSeconds : null;
}

/** A part of a whole from 0 to 100, or null when either is missing. */
export function percentOf(part: number | null | undefined, whole: number | null | undefined): number | null {
    return isNumber(part) && isNumber(whole) && whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : null;
}

/** A whole percent, "<1%" for a small value and "-" when it is not known. */
export function percentText(value: number | null | undefined): string {
    if (!isNumber(value)) {
        return "-";
    }
    return value > 0 && value < 1 ? "<1%" : `${Math.round(value)}%`;
}

/** Where a bar sits between two times, in percent. Null when it lies outside them. */
export function lanePosition(start: number | null, end: number, from: number, to: number): { left: number; width: number } | null {
    const span = to - from;
    if (!isNumber(start) || span <= 0 || end < start || end < from || start > to) {
        return null;
    }
    const left = Math.max(0, ((start - from) / span) * 100);
    // Thinner than this cannot be seen
    const width = Math.max(0.6, Math.min(100, ((end - from) / span) * 100) - left);
    return { left: Math.min(left, 100 - width), width };
}

/** What started a workflow run, in words. Empty when GitHub did not say. */
export function eventLabel(event: string | null): string {
    return EVENT_LABELS[event ?? ""] ?? (event ?? "").replaceAll("_", " ");
}

export function plural(count: number, one: string, many: string): string {
    return `${count} ${count === 1 ? one : many}`;
}

const hourClock = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

export function slowerText({ usualSeconds, recentSeconds, step, stepRatio }: Extract<AttentionItem, { kind: "slower" }>["detail"]): string {
    const grown = step && isNumber(stepRatio) ? ` The ${step} step grew ${stepRatio.toFixed(1)}x.` : "";
    return `Usual ${runDuration(usualSeconds)}, recent runs about ${runDuration(recentSeconds)}.${grown}`;
}

/** The words and the number of one "needs attention" row. */
export function attentionText(item: AttentionItem): { tone: "warn" | "down"; title: string; detail: string; value: string } {
    switch (item.kind) {
        case "slower":
            return { tone: "warn", title: `${item.repo}: ${item.jobName} got slower`, detail: slowerText(item.detail), value: `${item.value.toFixed(1)}x` };
        case "fails":
            return {
                tone: "down",
                title: `${item.repo}: ${item.jobName} fails often`,
                detail: `${item.detail.failed} of ${item.detail.total} runs failed`,
                value: percentText(item.value),
            };
        case "memory":
            return {
                tone: "down",
                title: item.repo ? `${item.repo}: memory near the limit` : "Memory near the limit",
                detail: `Runs that came close to the memory limit: ${item.detail.count}`,
                value: formatBytes(item.value),
            };
        case "queue":
            return {
                tone: "warn",
                title: "Jobs queue up",
                detail: `Jobs that waited over 2 minutes: ${item.detail.count}, mostly ${hourClock(item.detail.fromHour)} to ${hourClock(item.detail.toHour)}`,
                value: runDuration(item.value),
            };
    }
}

/**
 * The steps of the run page: what GitHub says now when it can be asked, with the usual times of the stored steps.
 * Without a token `live` is empty and only the stored steps, which arrive when the job ends, are left.
 */
export function mergeSteps(stored: StoredStep[], live: LiveStep[], nowSec: number): RunStep[] {
    if (live.length === 0) {
        return stored.map((step) => ({ ...step, status: "completed" }));
    }
    const known = new Map(stored.map((step) => [step.number, step]));
    return live.map((step) => {
        const end = step.status === "in_progress" ? nowSec : step.completedAt;
        return {
            ...step,
            seconds: isNumber(step.startedAt) && isNumber(end) ? Math.max(0, end - step.startedAt) : null,
            usualSeconds: known.get(step.number)?.usualSeconds ?? null,
            slow: known.get(step.number)?.slow ?? false,
        };
    });
}

/** The jobs of a run: what GitHub says now, except that a job with a stored end stays ended when that answer is older. */
export function mergeJobs(stored: RunJob[], live: RunJob[]): RunJob[] {
    if (live.length === 0) {
        return stored;
    }
    const ended = new Map(stored.filter((job) => job.id !== null && job.status === "completed").map((job) => [job.id, job]));
    return live.map((job) => (job.status === "completed" ? job : (ended.get(job.id) ?? job)));
}

/** Whether GitHub may still have news about a run. */
export function isGoing(run: { status: CiStatus }, live: LiveRun | null): boolean {
    return live && live.jobs.length > 0 ? live.jobs.some((job) => job.status !== "completed") : run.status !== "completed";
}

/** The lines of each step that contain a text, ignoring case: how many, and the first MAX_MATCHES. */
export function searchLog(steps: LogStep[], query: string): Map<number, { count: number; lines: LogLine[] }> {
    const wanted = query.trim().toLowerCase();
    const found = new Map<number, { count: number; lines: LogLine[] }>();
    if (wanted === "") {
        return found;
    }
    for (const step of steps) {
        const lines = step.lines.filter((line) => line.text.toLowerCase().includes(wanted));
        if (lines.length > 0) {
            found.set(step.number, { count: lines.length, lines: lines.slice(0, MAX_MATCHES) });
        }
    }
    return found;
}

/** The last lines of a step, or from just before its last error when that is further up. */
export function firstLineToShow(lines: LogLine[], wanted: number): number {
    const error = lines.findLastIndex((line) => line.kind === "error");
    const tail = Math.max(0, lines.length - wanted);
    return error === -1 ? tail : Math.min(tail, Math.max(0, error - 10));
}

/** A line cut around the matches of a search, so they can be marked. */
export function markMatches(text: string, query: string): { text: string; hit: boolean }[] {
    const wanted = query.trim().toLowerCase();
    const lower = text.toLowerCase();
    // A few letters change length in lower case, and the pieces would be cut in the wrong place
    if (wanted === "" || lower.length !== text.length) {
        return [{ text, hit: false }];
    }
    const pieces: { text: string; hit: boolean }[] = [];
    let from = 0;
    for (let at = lower.indexOf(wanted); at !== -1; at = lower.indexOf(wanted, from)) {
        if (at > from) {
            pieces.push({ text: text.slice(from, at), hit: false });
        }
        from = at + wanted.length;
        pieces.push({ text: text.slice(at, from), hit: true });
    }
    if (from < text.length) {
        pieces.push({ text: text.slice(from), hit: false });
    }
    return pieces;
}

export interface BusyWeek {
    /** Busy seconds by day, Monday first, and hour */
    grid: number[][];
    waited: boolean[][];
    peak: { day: number; hour: number; busySeconds: number } | null;
}

/** Fold busy hours into one week on this phone's clock. */
export function foldHours(hours: [number, number, number][]): BusyWeek {
    const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
    const waited = Array.from({ length: 7 }, () => new Array<boolean>(24).fill(false));
    let peak: BusyWeek["peak"] = null;
    for (const [ts, busy, waitedCount] of hours) {
        const at = new Date(ts * 1000);
        const day = (at.getDay() + 6) % 7;
        const hour = at.getHours();
        const busySeconds = grid[day]![hour]! + busy;
        grid[day]![hour] = busySeconds;
        waited[day]![hour] ||= waitedCount > 0;
        if (busySeconds > (peak?.busySeconds ?? 0)) {
            peak = { day, hour, busySeconds };
        }
    }
    return { grid, waited, peak };
}

export function pointKind(point: Pick<TrendPoint, "conclusion" | "slow">): "failed" | "slow" | "passed" {
    if (lookOf({ status: "completed", conclusion: point.conclusion }) === "failed") {
        return "failed";
    }
    return point.slow ? "slow" : "passed";
}

/** Top of a duration scale: the next round time above the longest run, held at 4 times the usual. */
export function axisTop(longest: number, usualSeconds: number | null): number {
    const wanted = isNumber(usualSeconds) && usualSeconds > 0 ? Math.min(Math.max(longest, usualSeconds), usualSeconds * AXIS_USUAL_TIMES) : longest;
    return DURATION_STEPS.find((step) => step >= wanted) ?? Math.ceil(wanted / DAY_SECONDS) * DAY_SECONDS;
}

/** Where GitHub sends the events of a machine. */
export function webhookUrl(baseUrl: string, serverId: number): string {
    return `${baseUrl.replace(/\/+$/, "")}/api/github/webhook/${serverId}`;
}

/** An address from GitHub is untrusted, so only its own secure pages are opened. */
export function githubLink(url: string | null | undefined): string | null {
    return typeof url === "string" && url.startsWith("https://github.com/") ? url : null;
}
