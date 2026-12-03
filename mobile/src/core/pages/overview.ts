import type { MonitorHealth } from "../store/monitorState";
import { DOWN, MAINTENANCE, PENDING, UP } from "../../shared/status";
import type { PageUpdate, PublicBeat, PublicGroup } from "./types";

export type BannerKind = "none" | "operational" | "partial" | "major" | "maintenance";
export interface Banner {
    kind: BannerKind;
    label: string;
}

const BANNERS: Record<BannerKind, string> = {
    none: "No monitors yet",
    operational: "All systems operational",
    partial: "Partial outage",
    major: "Major outage",
    maintenance: "Under maintenance",
};

const capitalise = (value: string): string => (value === "" ? value : value.charAt(0).toUpperCase() + value.slice(1));

/** Health of one monitor from its checks, oldest first: "unknown" without checks, else by the last status. */
export function healthOf(beats: Pick<PublicBeat, "status">[] | undefined): MonitorHealth {
    const last = beats?.[beats.length - 1];
    if (!last) {
        return "unknown";
    }
    switch (last.status) {
        case DOWN:
            return "down";
        case UP:
            return "up";
        case PENDING:
            return "pending";
        case MAINTENANCE:
            return "maintenance";
        default:
            return "unknown";
    }
}

/** Mirrors `StatusPage.overallStatus` on the server. Monitors without any check are ignored. */
export function overallBanner(groups: PublicGroup[], heartbeatList: Record<string, PublicBeat[]>): Banner {
    const ids = new Set(groups.flatMap((g) => g.monitorList.map((m) => m.id)));
    const healths = [...ids].map((id) => healthOf(heartbeatList[String(id)])).filter((h) => h !== "unknown");

    let kind: BannerKind;
    if (healths.length === 0) {
        kind = "none";
    } else if (healths.includes("maintenance")) {
        kind = "maintenance";
    } else if (healths.every((h) => h === "up")) {
        kind = "operational";
    } else if (healths.every((h) => h !== "up")) {
        kind = "major";
    } else {
        kind = "partial";
    }
    return { kind, label: BANNERS[kind] };
}

/** Number of monitors shown on the page, counting a monitor once per group it is in. */
export function monitorCount(groups: PublicGroup[]): number {
    return groups.reduce((total, g) => total + g.monitorList.length, 0);
}

/** 24 h uptime as a fraction, or undefined when the server sent none */
export function uptime24(uptimeList: Record<string, number>, monitorId: number): number | undefined {
    return uptimeList[`${monitorId}_24`];
}

/** The update shown at the top: the first one that is pinned and active, else null */
export function pinnedUpdate(updates: PageUpdate[]): PageUpdate | null {
    return updates.find((u) => u.pin && u.active) ?? null;
}

export function themeLabel(theme: string): string {
    return capitalise(theme);
}

export function updateStyleLabel(style: string): string {
    return style === "danger" ? "Critical" : capitalise(style);
}
