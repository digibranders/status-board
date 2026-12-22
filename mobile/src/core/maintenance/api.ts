import type { Requester } from "../api/socketClient";
import type { MaintenanceStrategy, MaintenanceSummary, SaveMaintenanceInput } from "./types";

/** Convert raw server `maintenanceList` map into sorted array (active/scheduled first, then by title). */
export function parseMaintenanceList(raw: Record<string, unknown> | null | undefined): MaintenanceSummary[] {
    if (!raw || typeof raw !== "object") {
        return [];
    }
    const items = Object.values(raw).filter((item): item is MaintenanceSummary => Boolean(item && typeof item === "object"));
    const rank: Record<string, number> = {
        "under-maintenance": 0,
        scheduled: 1,
        inactive: 2,
        ended: 3,
        unknown: 4,
    };
    return [...items].sort((a, b) => {
        const ra = rank[a.status] ?? 4;
        const rb = rank[b.status] ?? 4;
        if (ra !== rb) {
            return ra - rb;
        }
        return (a.title ?? "").localeCompare(b.title ?? "", undefined, { sensitivity: "base" });
    });
}

const WALL_CLOCK = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/;

/** Date and time as `YYYY-MM-DD HH:mm`. The server reads it in the zone of the window, whatever its suffix says. */
export function wallClock(value: string | null | undefined): string {
    const match = WALL_CLOCK.exec(value?.trim() ?? "");
    return match ? `${match[1]} ${match[2]}` : "";
}

/** Wall-clock text of a moment on this phone, to go with the time zone of this phone. */
export function phoneClock(ms: number): string {
    const date = new Date(ms);
    const two = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

export function isRecurring(strategy: MaintenanceStrategy): boolean {
    return strategy.startsWith("recurring-");
}

/**
 * Build a payload compatible with `server/model/maintenance.js` `jsonToBean`, which overwrites every field.
 * `stored` is the window being edited, so what the phone cannot change is sent back as it was.
 */
export function buildMaintenancePayload(input: SaveMaintenanceInput, stored: MaintenanceSummary | null = null): Record<string, unknown> {
    const title = input.title.trim();
    if (!title) {
        throw new Error("Title is required");
    }

    const base: Record<string, unknown> = {
        ...(input.id !== undefined ? { id: input.id } : {}),
        title,
        description: input.description.trim(),
        strategy: input.strategy,
        active: input.active,
        intervalDay: 1,
        timeRange: [],
        weekdays: [],
        daysOfMonth: [],
        timezoneOption: input.timezoneOption || "SAME_AS_SERVER",
        durationMinutes: 60,
        dateRange: [],
        cron: "",
    };

    if (isRecurring(input.strategy)) {
        if (stored?.strategy !== input.strategy) {
            throw new Error("Set up repeating windows in the web app");
        }
        const { intervalDay, timeRange, weekdays, daysOfMonth, dateRange, timezoneOption, durationMinutes, cron } = stored;
        return { ...base, intervalDay, timeRange, weekdays, daysOfMonth, dateRange, timezoneOption, durationMinutes, cron };
    }
    if (input.strategy === "single") {
        const start = wallClock(input.startDate);
        const end = wallClock(input.endDate);
        if (!start || !end) {
            throw new Error("Enter the start and end as YYYY-MM-DD HH:mm");
        }
        // Both are in the same zone, so reading them as UTC is enough to compare them
        const startMs = Date.parse(`${start.replace(" ", "T")}Z`);
        const endMs = Date.parse(`${end.replace(" ", "T")}Z`);
        if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
            throw new Error("End date/time must be valid and after start date/time");
        }
        base.dateRange = [start, end];
    } else if (input.strategy === "cron") {
        const cron = input.cron?.trim();
        if (!cron) {
            throw new Error("Cron expression is required");
        }
        const duration = Number(input.durationMinutes);
        if (!Number.isFinite(duration) || duration <= 0) {
            throw new Error("Duration must be greater than 0 minutes");
        }
        base.cron = cron;
        base.durationMinutes = Math.round(duration);
        base.dateRange = stored?.strategy === "cron" ? stored.dateRange : [];
    }

    return base;
}

export async function refreshMaintenanceList(request: Requester): Promise<void> {
    await request("getMaintenanceList");
}

export async function saveMaintenance(
    request: Requester,
    input: SaveMaintenanceInput,
    monitorIds: number[],
    { stored = null, pageIds }: { stored?: MaintenanceSummary | null; pageIds?: number[] } = {}
): Promise<number> {
    const payload = buildMaintenancePayload(input, stored);
    const reply =
        input.id !== undefined
            ? await request("editMaintenance", payload)
            : await request("addMaintenance", payload);

    const maintenanceId = Number(reply.maintenanceID ?? input.id);
    if (!Number.isFinite(maintenanceId)) {
        throw new Error("The server did not return the maintenance id");
    }

    await request(
        "addMonitorMaintenance",
        maintenanceId,
        monitorIds.map((id) => ({ id }))
    );
    if (pageIds) {
        await request(
            "addMaintenanceStatusPage",
            maintenanceId,
            pageIds.map((id) => ({ id }))
        );
    }

    return maintenanceId;
}

function idsOf(list: unknown): number[] {
    return (Array.isArray(list) ? list : []).map((item: { id?: unknown } | null) => Number(item?.id ?? Number.NaN)).filter(Number.isFinite);
}

export async function fetchMaintenanceMonitorIds(request: Requester, maintenanceId: number): Promise<number[]> {
    return idsOf((await request("getMonitorMaintenance", maintenanceId)).monitors);
}

/** The status pages that announce the window */
export async function fetchMaintenancePageIds(request: Requester, maintenanceId: number): Promise<number[]> {
    return idsOf((await request("getMaintenanceStatusPage", maintenanceId)).statusPages);
}

export async function pauseMaintenance(request: Requester, maintenanceId: number): Promise<void> {
    await request("pauseMaintenance", maintenanceId);
}

export async function resumeMaintenance(request: Requester, maintenanceId: number): Promise<void> {
    await request("resumeMaintenance", maintenanceId);
}

export async function deleteMaintenance(request: Requester, maintenanceId: number): Promise<void> {
    await request("deleteMaintenance", maintenanceId);
}
