import type { PageConfig, PageTheme, PublicGroup, SaveGroup, UpdateStyle } from "./types";

export const PAGE_THEMES: { value: PageTheme; label: string }[] = [
    { value: "auto", label: "Auto" },
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
];

export const UPDATE_STYLES: { value: UpdateStyle; label: string }[] = [
    { value: "info", label: "Info" },
    { value: "warning", label: "Warning" },
    { value: "danger", label: "Critical" },
];

export const SERVICES_GROUP = "Services";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUG = 40;

/** "Payments status" becomes "payments-status". Characters other than ASCII letters and digits act as separators. */
export function slugFromTitle(title: string): string {
    const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, MAX_SLUG);
    return slug.replace(/-+$/, "");
}

/** Lower-case and trim an address typed by the user. */
export function normalizeSlug(value: string): string {
    return value.trim().toLowerCase();
}

export function validateNewPage(input: { title: string; slug: string }): { title?: string; slug?: string } {
    const errors: { title?: string; slug?: string } = {};
    const slug = normalizeSlug(input.slug);
    if (input.title.trim() === "") {
        errors.title = "Enter a title";
    }
    if (slug === "") {
        errors.slug = "Enter an address";
    } else if (!SLUG.test(slug)) {
        errors.slug = "Use lowercase letters, numbers and single hyphens";
    }
    return errors;
}

export function validateUpdate(input: { title: string; content: string }): { title?: string; content?: string } {
    const errors: { title?: string; content?: string } = {};
    if (input.title.trim() === "") {
        errors.title = "Enter a title";
    }
    if (input.content.trim() === "") {
        errors.content = "Enter a message";
    }
    return errors;
}

/** The ids of every monitor in the groups */
export function selectedIds(groups: PublicGroup[]): number[] {
    return groups.flatMap((g) => g.monitorList.map((m) => m.id));
}

/**
 * Groups for `saveStatusPage` after the user picked `selected` monitors. Existing groups keep their id, name and order,
 * and kept monitors keep their link settings. New monitors go into "Services". A group left empty is dropped.
 */
export function selectMonitors(groups: PublicGroup[], selected: number[]): SaveGroup[] {
    const wanted = new Set(selected);
    const existing = new Set(selectedIds(groups));
    const added = [...new Set(selected)].filter((id) => !existing.has(id));

    const result: SaveGroup[] = groups.map((group) => ({
        ...(group.id === undefined ? {} : { id: group.id }),
        name: group.name,
        monitorList: group.monitorList
            .filter((m) => wanted.has(m.id))
            .map((m) => ({
                id: m.id,
                ...(m.sendUrl === undefined ? {} : { sendUrl: m.sendUrl }),
                ...(m.url === undefined ? {} : { url: m.url }),
            })),
    }));

    if (added.length > 0) {
        const services = result.find((g) => g.name === SERVICES_GROUP);
        const entries = added.map((id) => ({ id }));
        if (services) {
            services.monitorList.push(...entries);
        } else {
            result.push({ name: SERVICES_GROUP, monitorList: entries });
        }
    }
    return result.filter((g) => g.monitorList.length > 0);
}

/** The config to save: `config` with the edited title and theme, and the two fields the server cannot take as undefined fixed. */
export function buildSaveConfig(config: PageConfig, changes: { title?: string; theme?: PageTheme }): PageConfig {
    return {
        ...config,
        title: changes.title?.trim() ?? config.title,
        theme: changes.theme ?? config.theme,
        analyticsType: config.analyticsType ?? null,
        domainNameList: Array.isArray(config.domainNameList) ? config.domainNameList : [],
    };
}

/** `config.icon` when it is a string, else "". Always a string, as saveStatusPage requires. */
export function iconFor(config: PageConfig): string {
    return typeof config.icon === "string" ? config.icon : "";
}
