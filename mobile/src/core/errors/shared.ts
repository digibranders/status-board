/*
 * The only file that imports the helpers shared with the web app (../../../../src, outside the mobile root).
 * Metro finds them through `watchFolders` in mobile/metro.config.js. The rest of the app imports from here.
 */
import { agentPrompt as rawAgentPrompt, PLATFORMS as RAW_PLATFORMS, platformOf as rawPlatformOf, setupFor as rawSetupFor } from "../../../../src/util-error-platforms";
import { fixPrompt as rawFixPrompt, issueMarkdown as rawIssueMarkdown } from "../../../../src/util-error-report";
import type { ErrorEvent, Issue } from "./types";

export interface Platform {
    id: string;
    name: string;
    short: string;
    family: "browser" | "mobile" | "server";
    /** Whether the platform uploads source maps */
    maps: boolean;
}

/** What a project is reached by, used to fill in the setup code */
export interface ProjectLinks {
    dsn: string;
    baseUrl: string;
    slug: string;
}

export interface SetupFile {
    name: string;
    code: string;
}

export interface Setup {
    install: string;
    files: SetupFile[];
    verify: string;
}

type IssueSummary = Omit<Issue, "trend">;

export const PLATFORMS: readonly Platform[] = RAW_PLATFORMS as readonly Platform[];

/** The platform with this id, or "Other Sentry SDK" when unknown */
export function platformOf(id: string): Platform {
    return rawPlatformOf(id) as Platform;
}

export function setupFor(id: string, links: ProjectLinks): Setup {
    return rawSetupFor(id, links) as Setup;
}

/** A prompt that has an AI coding agent do the whole setup. It carries no secret. */
export function agentPrompt(id: string, links: ProjectLinks): string {
    return rawAgentPrompt(id, links);
}

/** One error as text, for a ticket or an agent */
export function issueMarkdown(issue: IssueSummary, event: ErrorEvent | null): string {
    // The JSDoc says `object`, but the function reads the event with `?.` and accepts null
    return rawIssueMarkdown(issue, event as object);
}

/** A prompt that asks an agent to fix the error */
export function fixPrompt(issue: IssueSummary, event: ErrorEvent | null): string {
    return rawFixPrompt(issue, event as object);
}
