import type { Activity, Breadcrumb, ErrorEvent, Frame, IgnoreUntil, Issue, IssueFilter, IssueSort, IssueStatus, Priority, SavedView } from "@/core/errors/types";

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
    assigneeId: string;
    release: string;
    view: IssueView;
}

export const DEFAULT_FILTER: ListFilterState = { status: "unresolved", projectId: 0, environment: "", hours: 0, search: "", sort: "lastSeen", assigneeId: "", release: "", view: "all" };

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
    if (state.assigneeId) {
        filter.assigneeId = state.assigneeId;
    }
    if (state.release) {
        filter.release = state.release;
    }
    if (state.view === "high") {
        filter.priority = "high";
    }
    if (state.view === "escalating") {
        filter.escalating = true;
    }
    const search = state.search.trim();
    if (search) {
        filter.search = search;
    }
    return filter;
}

/** The issues of the chosen view. The server filters what it can, the stage is decided here, as on the web. */
export function issuesOfView(issues: Issue[], view: IssueView): Issue[] {
    const stage = view === "triage" ? "triage" : view === "ready" ? "pr" : null;
    return stage ? issues.filter((issue) => issue.stage === stage) : issues;
}

/** Fields that the web page keeps in its address and saves in a view, with the word it uses for "no filter" */
const WEB_DEFAULTS = { environment: "all", assigneeId: "anyone" } as const;

/** The filters as the web page saves them: text only, without the defaults. */
export function viewQuery(state: ListFilterState): SavedView["query"] {
    return Object.fromEntries(
        Object.entries(state)
            .filter(([key, value]) => value !== DEFAULT_FILTER[key as keyof ListFilterState])
            .map(([key, value]) => [key, String(value)])
    );
}

/** The filters of a saved view. Values this app does not know, for example from a newer server, fall back to the default. */
export function filterOfView(query: SavedView["query"]): ListFilterState {
    const known = <T extends string>(value: string | undefined, options: { value: T }[], fallback: T): T =>
        options.find((option) => option.value === value)?.value ?? fallback;
    const text = (key: "environment" | "assigneeId") => (query[key] === WEB_DEFAULTS[key] ? "" : (query[key] ?? ""));
    return {
        status: known(query.status, STATUS_OPTIONS, DEFAULT_FILTER.status),
        projectId: Number(query.projectId) || 0,
        environment: text("environment"),
        hours: Number(query.hours) || 0,
        search: query.search ?? "",
        sort: known(query.sort, SORT_OPTIONS, DEFAULT_FILTER.sort),
        assigneeId: text("assigneeId"),
        release: query.release ?? "",
        view: known(query.view, VIEW_OPTIONS, "all"),
    };
}

export function sameFilter(a: ListFilterState, b: ListFilterState): boolean {
    return (Object.keys(DEFAULT_FILTER) as (keyof ListFilterState)[]).every((key) => a[key] === b[key]);
}

export type IssueView = "all" | "triage" | "high" | "escalating" | "ready";

export const VIEW_OPTIONS: { value: IssueView; label: string }[] = [
    { value: "all", label: "All" },
    { value: "triage", label: "Needs triage" },
    { value: "high", label: "High priority" },
    { value: "escalating", label: "Escalating" },
    { value: "ready", label: "Fix ready" },
];

export const PRIORITY_OPTIONS: { value: Priority; label: string }[] = [
    { value: "high", label: "High" },
    { value: "medium", label: "Medium" },
    { value: "low", label: "Low" },
];

export type IgnoreChoice = "escalating" | "day" | "week" | "events" | "forever";

export const IGNORE_OPTIONS: { value: IgnoreChoice; label: string }[] = [
    { value: "escalating", label: "Until it escalates" },
    { value: "day", label: "For 1 day" },
    { value: "week", label: "For 1 week" },
    { value: "events", label: "Until 100 more events" },
    { value: "forever", label: "Until I reopen it" },
];

export const IGNORE_UNTIL: Record<IgnoreChoice, IgnoreUntil | undefined> = {
    escalating: { escalating: true },
    day: { hours: 24 },
    week: { hours: 7 * 24 },
    events: { events: 100 },
    forever: undefined,
};

/** When an ignored or resolved issue comes back, or "" when nothing was set. `at` turns a server time into local text. */
export function returnText(
    issue: Pick<Issue, "count" | "ignoreUntil" | "ignoreAtCount" | "ignoreUntilEscalating" | "resolvedInNext">,
    at: (time: string) => string
): string {
    if (issue.ignoreUntil) {
        return `Ignored until ${at(issue.ignoreUntil)}`;
    }
    if (issue.ignoreAtCount) {
        const left = Math.max(1, issue.ignoreAtCount - issue.count);
        return `Ignored for ${left} more ${left === 1 ? "event" : "events"}`;
    }
    if (issue.ignoreUntilEscalating) {
        return "Ignored until it escalates";
    }
    return issue.resolvedInNext ? "Fixed in the next release" : "";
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
    escalating: "Started escalating",
    woken: "Came back after being ignored",
    priority: "Priority changed",
    assigned: "Assigned",
    merged: "Merged",
    split: "Split off",
    autofix: "Auto-fix started",
    autofix_pr: "Auto-fix opened a pull request",
    autofix_none: "Auto-fix found no code fix",
    autofix_failed: "Auto-fix failed",
};

export function activityLabel(kind: Activity["kind"] | string): string {
    return ACTIVITY[kind as Activity["kind"]] ?? kind;
}

const WITH_NOTE: string[] = ["note", "merged", "split", "autofix_pr", "autofix_none", "autofix_failed"];

/** What an entry of the history says below its label, or "" */
export function activityText({ kind, note }: Pick<Activity, "kind" | "note">): string {
    if (kind === "priority") {
        return PRIORITY_OPTIONS.find(({ value }) => value === note)?.label ?? note;
    }
    if (kind === "assigned") {
        return note || "Nobody";
    }
    return WITH_NOTE.includes(kind) ? note : "";
}

export const NOTE_MAX = 2000;

/** @returns A message when the note cannot be saved, else null */
export function noteProblem(text: string): string | null {
    if (text.trim() === "") {
        return "Write a note first";
    }
    return text.length > NOTE_MAX ? `A note can have at most ${NOTE_MAX} characters` : null;
}
