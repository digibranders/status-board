import type { ErrorEvent, ErrorProject, ExceptionValue, Frame, Issue } from "./types";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface IssueMarks {
    /** First seen under 7 days ago */
    isNew: boolean;
    regressed: boolean;
    unhandled: boolean;
}

export interface Highlight {
    label: string;
    value: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Event data is untrusted: only text and numbers become text, everything else is left out. */
function textOf(value: unknown): string {
    return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

/** "Chrome 131.0" from a browser or system context, or "" when the context is not an object. */
function named(context: unknown): string {
    return isRecord(context) ? `${textOf(context.name)} ${textOf(context.version)}`.trim() : "";
}

/**
 * @param text A time as the server stores it: UTC, `YYYY-MM-DD HH:mm:ss`, optionally with milliseconds
 * @returns Milliseconds since the epoch, or NaN when the text is not a time
 */
export function parseServerTime(text: string): number {
    return Date.parse(`${text.replace(" ", "T")}Z`);
}

export function issueMarks(issue: Pick<Issue, "firstSeen" | "regressed" | "handled">, now: number): IssueMarks {
    return {
        isNew: now - parseServerTime(issue.firstSeen) < WEEK_MS,
        regressed: issue.regressed,
        unhandled: !issue.handled,
    };
}

/** SDKs send the throwing call last. This returns the newest exception and the newest call first, as a copy. */
export function newestFirst(exceptions: ExceptionValue[]): ExceptionValue[] {
    return [...exceptions].reverse().map((exception) => ({ ...exception, frames: [...exception.frames].reverse() }));
}

/** True for a frame the SDK says is not the app's own code. The same rule as the web stack trace. */
export function isLibraryFrame(frame: Frame): boolean {
    return frame.in_app === false;
}

/** A 40 character commit hash is cut to 8, any other release name is shown whole. */
export function shortRelease(release: string): string {
    return /^[0-9a-f]{40}$/.test(release) ? release.slice(0, 8) : release;
}

/** The facts at the top of an issue, from the same sources as the web issue page. Empty ones are left out. */
export function highlights(event: ErrorEvent): Highlight[] {
    const { contexts } = event;
    const device = isRecord(contexts.device) ? contexts.device : null;
    const system = contexts.client_os ?? contexts.os ?? contexts.runtime;
    const user = event.user;
    const rows: [string, string][] = [
        ["Environment", textOf(event.environment)],
        ["Release", shortRelease(textOf(event.release))],
        ["URL", textOf(event.request?.url)],
        ["Transaction", textOf(event.transaction)],
        ["User", textOf(user?.email) || textOf(user?.id) || textOf(user?.username)],
        ["Browser", named(contexts.browser)],
        ["System", named(system)],
        ["Device", textOf(device?.type)],
        ["Server", textOf(event.serverName)],
        ["SDK", textOf(event.sdk)],
    ];
    return rows.filter(([, value]) => value !== "").map(([label, value]) => ({ label, value }));
}

/**
 * The address an SDK sends events to: `protocol//publicKey@host[/path]/id`, the same as the web app builds it.
 * @throws Error when `serverUrl` is not an http or https address
 */
export function buildDsn(serverUrl: string, project: Pick<ErrorProject, "id" | "publicKey">): string {
    const match = /^(https?:)\/\/([^/?#\s@]+)(\/[^?#]*)?/i.exec(serverUrl.trim());
    if (!match?.[1] || !match[2]) {
        throw new Error("The server address is not valid");
    }
    const path = (match[3] ?? "").replace(/\/+$/, "");
    return `${match[1].toLowerCase()}//${project.publicKey}@${match[2]}${path}/${project.id}`;
}
