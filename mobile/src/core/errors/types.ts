export type IssueStatus = "unresolved" | "resolved" | "ignored";
export type IssueAction = IssueStatus | "delete";
export type IssueSort = "lastSeen" | "firstSeen" | "events" | "users";
export interface IssueFilter {
    status: IssueStatus | "all";
    projectId?: number;
    monitorId?: number;
    environment?: string;
    search?: string;
    hours?: number;
    sort: IssueSort;
    trend: "24h" | "14d";
}
export interface Issue {
    id: number;
    projectId: number;
    projectName: string;
    projectPlatform: string;
    title: string;
    type: string;
    value: string;
    handled: boolean;
    culprit: string;
    level: string;
    platform: string;
    environment: string;
    status: IssueStatus;
    regressed: boolean;
    count: number;
    users: number;
    firstSeen: string;
    lastSeen: string;
    firstRelease: string;
    lastRelease: string;
    trend: number[];
}
export interface Frame {
    filename: string;
    abs_path: string;
    module: string;
    function: string;
    lineno?: number;
    colno?: number;
    in_app?: boolean;
    context_line?: string;
    pre_context: string[];
    post_context: string[];
    vars?: Record<string, unknown>;
}
export interface ExceptionValue {
    type: string;
    value: string;
    module: string;
    handled: boolean;
    frames: Frame[];
}
/**
 * Breadcrumbs are copied from the SDK without checking their field types (server/errors/normalize.js `listOf`), so
 * every field is `unknown` and must be turned into text before it is shown. The plan declared them as strings.
 */
export interface Breadcrumb {
    category?: unknown;
    type?: unknown;
    level?: unknown;
    message?: unknown;
    data?: unknown;
    timestamp?: unknown;
}
export interface ErrorEvent {
    eventId: string;
    level: string;
    platform: string;
    environment: string;
    release: string;
    serverName: string;
    transaction: string;
    logger: string;
    message: string;
    exceptions: ExceptionValue[];
    breadcrumbs: Breadcrumb[];
    request: Record<string, unknown> | null;
    user: Record<string, unknown> | null;
    tags: Record<string, string>;
    contexts: Record<string, unknown>;
    extra: Record<string, unknown>;
    sdk: string;
    receivedAt: string;
}
export interface TagSummary {
    key: string;
    total: number;
    values: { value: string; count: number }[];
}
export interface Activity {
    id: number;
    kind: "first_seen" | "regressed" | "resolved" | "unresolved" | "ignored" | "note" | "autofix" | "autofix_pr" | "autofix_none" | "autofix_failed";
    note: string;
    time: string;
}
/** `getIssue` returns the issue without the `trend` that only the list adds. */
export interface IssueDetail {
    issue: Omit<Issue, "trend">;
    event: ErrorEvent | null;
    firstId: number | null;
    olderId: number | null;
    newerId: number | null;
    latestId: number | null;
    daily: number[];
    tags: TagSummary[];
    activity: Activity[];
}
export interface ErrorProject {
    id: number;
    name: string;
    slug: string;
    publicKey: string;
    hasToken: boolean;
    monitorId: number | null;
    notificationIds: number[];
    platform: string;
    alertMode: "new" | "off";
    unresolved: number;
    events: number;
    lastSeen: string | null;
    trend: number[];
}
export interface ErrorProjectInput {
    name: string;
    platform: string;
    monitorId: number | null;
    alertMode: "new" | "off";
    notificationIds: number[];
}
