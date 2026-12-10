import type { ProjectLinks } from "@/core/errors/shared";
import type { ErrorProject, ErrorProjectInput, IssueFilter } from "@/core/errors/types";
import { buildDsn } from "@/core/errors/view";

/** The same limit the server checks */
export const NAME_MAX = 150;

/** Issues shown under a monitor */
export const RECENT_ERRORS_COUNT = 5;

/** The fields of the project form. `monitorId` is 0 for no monitor, as the web form uses it. */
export interface ProjectForm {
    name: string;
    platform: string;
    monitorId: number;
    alertMode: "new" | "off";
    notificationIds: number[];
}

export interface NameSuggestion {
    name: string;
    suggested: string;
}

/** Name the project after its platform, until the user has typed a name of their own. */
export function suggestName(current: NameSuggestion, platformName: string): NameSuggestion {
    if (current.name !== current.suggested) {
        return current;
    }
    return { name: platformName, suggested: platformName };
}

/** @returns A message when the name cannot be saved, else null */
export function nameProblem(name: string): string | null {
    const trimmed = name.trim();
    if (trimmed === "") {
        return "Enter a name";
    }
    return trimmed.length > NAME_MAX ? `A name can have at most ${NAME_MAX} characters` : null;
}

export function newProjectForm(channels: { id: number; isDefault: boolean }[]): ProjectForm {
    return {
        name: "",
        platform: "",
        monitorId: 0,
        alertMode: "new",
        notificationIds: channels.filter((channel) => channel.isDefault).map((channel) => channel.id),
    };
}

export function formFromProject(project: ErrorProject): ProjectForm {
    return {
        name: project.name,
        platform: project.platform || "other",
        monitorId: project.monitorId ?? 0,
        alertMode: project.alertMode,
        notificationIds: [...project.notificationIds],
    };
}

export function toProjectInput(form: ProjectForm): ErrorProjectInput {
    return {
        name: form.name.trim(),
        platform: form.platform || "other",
        monitorId: form.monitorId || null,
        alertMode: form.alertMode,
        notificationIds: form.notificationIds,
    };
}

/** @returns A warning when alerts are on but no channel would send them, else null */
export function channelWarning(form: Pick<ProjectForm, "alertMode" | "notificationIds">): string | null {
    return form.alertMode === "new" && form.notificationIds.length === 0 ? "No channel is selected, so no alert is sent." : null;
}

/**
 * What a setup guide needs, from the address the app is signed in to. Null when that address cannot receive events.
 * @returns The DSN, the base address and the slug, or null
 */
export function projectLinks(serverUrl: string, project: Pick<ErrorProject, "id" | "publicKey" | "slug">): ProjectLinks | null {
    try {
        return { dsn: buildDsn(serverUrl, project), baseUrl: serverUrl.trim().replace(/\/+$/, ""), slug: project.slug };
    } catch {
        return null;
    }
}

export function hasReceivedEvent(project: Pick<ErrorProject, "lastSeen">): boolean {
    return project.lastSeen !== null;
}

export function recentErrorsFilter(monitorId: number): IssueFilter {
    return { status: "unresolved", monitorId, hours: 24, sort: "lastSeen", trend: "24h" };
}

/** The monitors a project can be linked to, by name */
export function monitorChoices(monitors: Record<number, { id: number; name: string }>): { id: number; name: string }[] {
    return Object.values(monitors)
        .map(({ id, name }) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name));
}
