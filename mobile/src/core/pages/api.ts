import type { StatusPageSummary } from "../api/connection";
import type { Requester, ServerReply } from "../api/socketClient";
import { messageOf } from "../errors";
import { buildSaveConfig, iconFor, selectMonitors, validateUpdate } from "./edit";
import type { PageConfig, PageTheme, PageUpdate, PublicGroup, UpdateStyle } from "./types";

export interface CreatePageInput {
    title: string;
    slug: string;
    theme: PageTheme;
    monitorIds: number[];
}

interface UpdateInput {
    title: string;
    content: string;
    style: UpdateStyle;
}

function summaryOf(config: PageConfig): StatusPageSummary {
    return {
        id: Number(config.id),
        slug: config.slug,
        title: config.title,
        description: config.description as string | null | undefined,
        icon: config.icon,
        published: config.published as boolean | undefined,
    };
}

/** getStatusPage: the full config for saving */
export async function loadPageConfig(request: Requester, slug: string): Promise<PageConfig> {
    const reply = await request("getStatusPage", slug);
    if (!reply.config || typeof reply.config !== "object") {
        throw new Error("The server did not return the page");
    }
    return reply.config as PageConfig;
}

/**
 * addStatusPage, then getStatusPage, then (when monitors were chosen or the theme is not the default) saveStatusPage
 * with the merged config and one "Services" group. If the page was created but the save fails, it does not throw:
 * it returns the page and a `warning` the screen shows.
 * @throws Error from `addStatusPage` or `getStatusPage` (nothing was created, or the page exists but cannot be read)
 */
export async function createStatusPage(request: Requester, input: CreatePageInput): Promise<{ page: StatusPageSummary; warning: string | null }> {
    const title = input.title.trim();
    await request("addStatusPage", title, input.slug);
    const config = buildSaveConfig(await loadPageConfig(request, input.slug), { title, theme: input.theme });

    let warning: string | null = null;
    if (input.monitorIds.length > 0 || input.theme !== "auto") {
        try {
            await request("saveStatusPage", input.slug, config, iconFor(config), selectMonitors([], input.monitorIds));
        } catch (error) {
            warning = messageOf(error);
        }
    }
    return { page: summaryOf(config), warning };
}

/** Fresh config plus the given groups, saved. `groups` come from the public route. @returns the saved summary */
export async function saveStatusPageEdits(
    request: Requester,
    slug: string,
    groups: PublicGroup[],
    edits: { title: string; theme: PageTheme; selected: number[] }
): Promise<StatusPageSummary> {
    const config = buildSaveConfig(await loadPageConfig(request, slug), { title: edits.title, theme: edits.theme });
    await request("saveStatusPage", slug, config, iconFor(config), selectMonitors(groups, edits.selected));
    return summaryOf(config);
}

export async function deleteStatusPage(request: Requester, slug: string): Promise<void> {
    await request("deleteStatusPage", slug);
}

function cleanUpdate(input: UpdateInput): UpdateInput {
    const clean = { ...input, title: input.title.trim(), content: input.content.trim() };
    const errors = validateUpdate(clean);
    const message = errors.title ?? errors.content;
    if (message) {
        throw new Error(message);
    }
    return clean;
}

function updateOf(reply: ServerReply): PageUpdate {
    if (!reply.incident) {
        throw new Error("The server did not return the update");
    }
    return reply.incident as PageUpdate;
}

export async function postPageUpdate(request: Requester, slug: string, input: UpdateInput): Promise<PageUpdate> {
    const { title, content, style } = cleanUpdate(input);
    return updateOf(await request("postIncident", slug, { title, content, style }));
}

export async function editPageUpdate(request: Requester, slug: string, id: number, input: UpdateInput): Promise<PageUpdate> {
    const { title, content, style } = cleanUpdate(input);
    return updateOf(await request("editIncident", slug, id, { title, content, style, pin: true }));
}

export async function resolvePageUpdate(request: Requester, slug: string, id: number): Promise<PageUpdate> {
    return updateOf(await request("resolveIncident", slug, id));
}

export async function unpinPageUpdates(request: Requester, slug: string): Promise<void> {
    await request("unpinIncident", slug);
}
