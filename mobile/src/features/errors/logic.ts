import type { Activity, Breadcrumb, ErrorEvent, Frame, IssueFilter, IssueSort, IssueStatus } from "@/core/errors/types";

export type Tone = "down" | "warn" | "secondary";

const VALUE_LIMIT = 4000;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Event data is untrusted and can be any JSON type, so everything is turned into text before it reaches a `Text`.
 * Objects become indented JSON, and a long value is cut so one huge field cannot stall the screen.
 */
export function valueText(value: unknown, limit: number = VALUE_LIMIT): string {
    let text: string;
    if (value === null || value === undefined) {
        text = "";
    } else if (typeof value === "string") {
        text = value;
    } else if (typeof value === "object") {
        text = JSON.stringify(value, null, 2) ?? "";
    } else {
        text = String(value);
    }
    return text.length > limit ? `${text.slice(0, limit)}...` : text;
}

/** One line for an object: `key: value, key: value`, without the `type` key, as the web page does for contexts. */
function summarise(value: unknown): string {
    if (!isRecord(value)) {
        return valueText(value);
    }
    return Object.entries(value)
        .filter(([key]) => key !== "type")
        .map(([key, item]) => `${key}: ${typeof item === "object" && item !== null ? JSON.stringify(item) : String(item)}`)
        .join(", ");
}

export function levelTone(level: string): Tone {
    if (level === "fatal" || level === "error") {
        return "down";
    }
    return level === "warning" ? "warn" : "secondary";
}

function clockWithSeconds(ms: number): string {
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) {
        return "";
    }
    return [date.getHours(), date.getMinutes(), date.getSeconds()].map((part) => String(part).padStart(2, "0")).join(":");
}

export interface CrumbView {
    category: string;
    text: string;
    time: string;
    tone: Tone;
}

/** A breadcrumb as plain strings, with the same fallbacks as the web page. */
export function crumbView(crumb: Breadcrumb): CrumbView {
    const stamp = crumb.timestamp;
    let time = "";
    if (typeof stamp === "number") {
        time = clockWithSeconds(stamp * 1000);
    } else if (typeof stamp === "string" && stamp !== "") {
        time = clockWithSeconds(Date.parse(stamp));
    }
    return {
        category: valueText(crumb.category) || valueText(crumb.type) || "log",
        text: valueText(crumb.message) || summarise(crumb.data),
        time,
        tone: levelTone(valueText(crumb.level)),
    };
}

export interface Pair {
    name: string;
    value: string;
}

export interface PairGroup {
    title: string;
    pairs: Pair[];
}

/** User, request, tags, context and extra data, with empty values and empty groups left out. */
export function contextGroups(event: ErrorEvent): PairGroup[] {
    const contexts = Object.fromEntries(Object.entries(event.contexts).map(([name, value]) => [name, summarise(value)]));
    const sources: [string, Record<string, unknown> | null][] = [
        ["User", event.user],
        ["Request", event.request],
        ["Tags", event.tags],
        ["Context", contexts],
        ["Additional data", event.extra],
    ];
    return sources
        .map(([title, data]) => ({
            title,
            pairs: Object.entries(data ?? {})
                .map(([name, value]) => ({ name, value: valueText(value) }))
                .filter((pair) => pair.value !== ""),
        }))
        .filter((group) => group.pairs.length > 0);
}

export interface SourceLine {
    number: number;
    text: string;
    hit: boolean;
}

/** The source around a frame, numbered, with the failing line marked. Empty when the SDK sent no source. */
export function sourceLines(frame: Frame): SourceLine[] {
    if (frame.context_line === undefined) {
        return [];
    }
    const before = frame.pre_context;
    const start = (frame.lineno ?? before.length + 1) - before.length;
    return [...before, frame.context_line, ...frame.post_context].map((text, index) => ({ number: start + index, text, hit: index === before.length }));
}

export interface KeyedFrame {
    key: number;
    frame: Frame;
}

export interface FrameGroup {
    /** Key of its first frame */
    key: number;
    library: boolean;
    frames: KeyedFrame[];
}

/**
 * Groups frames (newest first) into runs, so a run of library frames can be folded away.
 * When no frame is the app's own, nothing is folded.
 */
export function foldFrames(frames: Frame[]): FrameGroup[] {
    const anyOwn = frames.some((frame) => frame.in_app !== false);
    const groups: FrameGroup[] = [];
    frames.forEach((frame, key) => {
        const library = anyOwn && frame.in_app === false;
        const last = groups.at(-1);
        if (last && last.library === library) {
            last.frames.push({ key, frame });
        } else {
            groups.push({ key, library, frames: [{ key, frame }] });
        }
    });
    return groups;
}

/** Key of the frame that opens by default: the first of the app's own code. */
export function firstOwnKey(frames: Frame[]): number {
    const index = frames.findIndex((frame) => frame.in_app !== false);
    return index === -1 ? 0 : index;
}

export interface ListFilterState {
    status: IssueStatus | "all";
    /** 0 is every project */
    projectId: number;
    /** "" is every environment */
    environment: string;
    /** 0 is any time */
    hours: number;
    search: string;
    sort: IssueSort;
}

export const DEFAULT_FILTER: ListFilterState = { status: "unresolved", projectId: 0, environment: "", hours: 0, search: "", sort: "lastSeen" };

/** What the server is asked for. Unset fields are left out, as the server treats them as no filter. */
export function listFilter(state: ListFilterState): IssueFilter {
    const filter: IssueFilter = { status: state.status, sort: state.sort, trend: "24h" };
    if (state.projectId) {
        filter.projectId = state.projectId;
    }
    if (state.environment) {
        filter.environment = state.environment;
    }
    if (state.hours) {
        filter.hours = state.hours;
    }
    const search = state.search.trim();
    if (search) {
        filter.search = search;
    }
    return filter;
}

export const STATUS_OPTIONS: { value: ListFilterState["status"]; label: string }[] = [
    { value: "unresolved", label: "Unresolved" },
    { value: "resolved", label: "Resolved" },
    { value: "ignored", label: "Ignored" },
    { value: "all", label: "All" },
];

export const HOURS_OPTIONS: { value: number; label: string }[] = [
    { value: 0, label: "Any time" },
    { value: 24, label: "Last 24 hours" },
    { value: 168, label: "Last 7 days" },
    { value: 720, label: "Last 30 days" },
];

export const SORT_OPTIONS: { value: IssueSort; label: string }[] = [
    { value: "lastSeen", label: "Last seen" },
    { value: "firstSeen", label: "First seen" },
    { value: "events", label: "Most events" },
    { value: "users", label: "Most users" },
];

/** Answers can arrive out of order, so only the newest request may change the screen. */
export function createLatestGate(): { next: () => number; isLatest: (id: number) => boolean } {
    let latest = 0;
    return {
        next: () => ++latest,
        isLatest: (id) => id === latest,
    };
}

/** Share of a tag's newest events that have this value, as a whole percent. */
export function tagShare(count: number, total: number): number {
    return total > 0 ? Math.round((count / total) * 100) : 0;
}

export function statusLabel(issue: { status: IssueStatus; regressed: boolean }): string {
    if (issue.regressed) {
        return "Regressed";
    }
    return issue.status.charAt(0).toUpperCase() + issue.status.slice(1);
}

const ACTIVITY: Record<Activity["kind"], string> = {
    first_seen: "First seen",
    regressed: "Came back",
    resolved: "Resolved",
    unresolved: "Reopened",
    ignored: "Ignored",
    note: "Note",
    autofix: "Auto-fix dispatched",
    autofix_pr: "Auto-fix PR opened",
    autofix_none: "Auto-fix found no fix",
    autofix_failed: "Auto-fix failed",
};

export function activityLabel(kind: Activity["kind"] | string): string {
    return ACTIVITY[kind as Activity["kind"]] ?? kind;
}

export const NOTE_MAX = 2000;

/** @returns A message when the note cannot be saved, else null */
export function noteProblem(text: string): string | null {
    if (text.trim() === "") {
        return "Write a note first";
    }
    return text.length > NOTE_MAX ? `A note can have at most ${NOTE_MAX} characters` : null;
}
