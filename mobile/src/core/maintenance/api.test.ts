import {
    buildMaintenancePayload,
    deleteMaintenance,
    fetchMaintenanceMonitorIds,
    fetchMaintenancePageIds,
    parseMaintenanceList,
    pauseMaintenance,
    resumeMaintenance,
    saveMaintenance,
    wallClock,
} from "./api";
import type { MaintenanceSummary } from "./types";
import type { Requester, ServerReply } from "../api/socketClient";

describe("maintenance api", () => {
    it("sorts active maintenance first, then scheduled, inactive, ended", () => {
        const list = parseMaintenanceList({
            "1": { id: 1, title: "Old", status: "ended" },
            "2": { id: 2, title: "Paused", status: "inactive" },
            "3": { id: 3, title: "Upgrade", status: "under-maintenance" },
            "4": { id: 4, title: "Nightly", status: "scheduled" },
        });
        expect(list.map((m) => m.id)).toEqual([3, 4, 2, 1]);
    });

    it("builds valid payloads for manual, single, and cron strategies", () => {
        const manual = buildMaintenancePayload({
            title: " Emergency deploy ",
            description: "Rolling restart",
            strategy: "manual",
            active: true,
        });
        expect(manual.title).toBe("Emergency deploy");
        expect(manual.strategy).toBe("manual");
        expect(manual.dateRange).toEqual([]);

        const single = buildMaintenancePayload({
            title: "DB Upgrade",
            description: "",
            strategy: "single",
            active: true,
            startDate: "2026-12-22 01:00",
            endDate: "2026-12-22 03:00",
            timezoneOption: "Asia/Kolkata",
        });
        // The server reads these as wall-clock time in the zone of the window
        expect(single.dateRange).toEqual(["2026-12-22 01:00", "2026-12-22 03:00"]);
        expect(single.timezoneOption).toBe("Asia/Kolkata");

        const cron = buildMaintenancePayload({
            title: "Sunday reboot",
            description: "",
            strategy: "cron",
            active: true,
            cron: "0 3 * * 0",
            durationMinutes: 45,
        });
        expect(cron.cron).toBe("0 3 * * 0");
        expect(cron.durationMinutes).toBe(45);
    });

    it("rejects invalid inputs", () => {
        expect(() =>
            buildMaintenancePayload({ title: " ", description: "", strategy: "manual", active: true })
        ).toThrow("Title is required");

        expect(() =>
            buildMaintenancePayload({
                title: "Bad range",
                description: "",
                strategy: "single",
                active: true,
                startDate: "2026-12-22 03:00",
                endDate: "2026-12-22 01:00",
            })
        ).toThrow("after start");

        expect(() =>
            buildMaintenancePayload({
                title: "No cron",
                description: "",
                strategy: "cron",
                active: true,
                cron: "",
                durationMinutes: 30,
            })
        ).toThrow("Cron expression is required");
    });

    it("keeps the schedule of a repeating window when only its title changes", () => {
        const weekly = {
            id: 4,
            title: "Backups",
            description: "",
            strategy: "recurring-weekday",
            intervalDay: 1,
            active: true,
            dateRange: ["2026-01-01 00:00", null],
            timeRange: [{ hours: 2, minutes: 0 }, { hours: 3, minutes: 30 }],
            weekdays: [1, 3],
            daysOfMonth: [],
            timezoneOption: "Europe/Paris",
            cron: "0 2 * * 1,3",
            durationMinutes: 90,
        } as unknown as MaintenanceSummary;
        const payload = buildMaintenancePayload(
            { id: 4, title: "Nightly backups", description: "", strategy: "recurring-weekday", active: true, timezoneOption: "Europe/Paris" },
            weekly
        );
        expect(payload).toMatchObject({
            title: "Nightly backups",
            strategy: "recurring-weekday",
            timeRange: weekly.timeRange,
            weekdays: [1, 3],
            dateRange: weekly.dateRange,
            timezoneOption: "Europe/Paris",
        });
        expect(() => buildMaintenancePayload({ title: "New", description: "", strategy: "recurring-weekday", active: true })).toThrow("web app");
    });

    it("keeps the first and last day of a cron window", () => {
        const cron = { id: 5, strategy: "cron", dateRange: ["2026-01-01 00:00", "2027-01-01 00:00"] } as unknown as MaintenanceSummary;
        expect(
            buildMaintenancePayload({ id: 5, title: "Reboot", description: "", strategy: "cron", active: true, cron: "0 3 * * 0", durationMinutes: 30 }, cron).dateRange
        ).toEqual(cron.dateRange);
    });

    it("turns stored times into wall-clock text", () => {
        expect(wallClock("2026-12-22T01:00:00.000Z")).toBe("2026-12-22 01:00");
        expect(wallClock("2026-12-22 01:00:00")).toBe("2026-12-22 01:00");
        expect(wallClock(null)).toBe("");
    });

    it("reads and sets the status pages of a window", async () => {
        const request = jest.fn().mockResolvedValue({ ok: true, statusPages: [{ id: 3, title: "Public" }] }) as unknown as Requester;
        expect(await fetchMaintenancePageIds(request, 7)).toEqual([3]);
        await saveMaintenance(request, { id: 7, title: "Patch", description: "", strategy: "manual", active: true }, [10], { pageIds: [3] });
        expect(request).toHaveBeenLastCalledWith("addMaintenanceStatusPage", 7, [{ id: 3 }]);
    });

    it("saves new/edited maintenance and updates affected monitors", async () => {
        const calls: [string, ...unknown[]][] = [];
        const request = (async (event: string, ...args: unknown[]) => {
            calls.push([event, ...args]);
            if (event === "addMaintenance") {
                return { ok: true, maintenanceID: 7 } as ServerReply;
            }
            if (event === "getMonitorMaintenance") {
                return { ok: true, monitors: [{ id: 10 }, { id: 12 }] } as ServerReply;
            }
            return { ok: true } as ServerReply;
        }) as unknown as Requester;

        const id = await saveMaintenance(
            request,
            { title: "Patch", description: "Kernel", strategy: "manual", active: true },
            [10, 12]
        );
        expect(id).toBe(7);
        expect(calls[0]?.[0]).toBe("addMaintenance");
        expect(calls[1]).toEqual(["addMonitorMaintenance", 7, [{ id: 10 }, { id: 12 }]]);

        expect(await fetchMaintenanceMonitorIds(request, 7)).toEqual([10, 12]);
        await pauseMaintenance(request, 7);
        await resumeMaintenance(request, 7);
        await deleteMaintenance(request, 7);
        expect(calls.map((c) => c[0])).toEqual([
            "addMaintenance",
            "addMonitorMaintenance",
            "getMonitorMaintenance",
            "pauseMaintenance",
            "resumeMaintenance",
            "deleteMaintenance",
        ]);
    });
});
