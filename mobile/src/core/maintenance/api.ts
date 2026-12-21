import type { Requester } from "../api/socketClient";
import type { MaintenanceSummary, SaveMaintenanceInput } from "./types";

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

/** Build a payload compatible with `server/model/maintenance.js` `jsonToBean`. */
export function buildMaintenancePayload(input: SaveMaintenanceInput): Record<string, unknown> {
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

    if (input.strategy === "single") {
        const start = input.startDate?.trim();
        const end = input.endDate?.trim();
        if (!start || !end) {
            throw new Error("Start and end date/time are required for a scheduled window");
        }
        const startMs = Date.parse(start);
        const endMs = Date.parse(end);
        if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
            throw new Error("End date/time must be valid and after start date/time");
        }
        base.dateRange = [new Date(startMs).toISOString(), new Date(endMs).toISOString()];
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
        base.dateRange = [];
    }

    return base;
}

export async function refreshMaintenanceList(request: Requester): Promise<void> {
    await request("getMaintenanceList");
}

export async function saveMaintenance(
    request: Requester,
    input: SaveMaintenanceInput,
    monitorIds: number[]
): Promise<number> {
    const payload = buildMaintenancePayload(input);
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

    return maintenanceId;
}

export async function fetchMaintenanceMonitorIds(request: Requester, maintenanceId: number): Promise<number[]> {
    const reply = await request("getMonitorMaintenance", maintenanceId);
    if (!Array.isArray(reply.monitors)) {
        return [];
    }
    return reply.monitors
        .map((m) => (m && typeof m === "object" ? Number((m as { id?: unknown }).id) : Number.NaN))
        .filter((id) => Number.isFinite(id));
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
