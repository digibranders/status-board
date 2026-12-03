import { readinessRows, type ReadinessFacts } from "./readiness";

const allGood: ReadinessFacts = { notifications: true, fullScreen: "enabled", dndOverride: true, batteryRestricted: false };

const DASHES = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);

const rowFor = (facts: ReadinessFacts, key: string) => readinessRows(facts).find((row) => row.key === key);

describe("readinessRows", () => {
    it("returns the four rows in a fixed order with their labels", () => {
        const rows = readinessRows(allGood);
        expect(rows.map((row) => row.key)).toEqual(["notifications", "fullScreen", "dnd", "battery"]);
        expect(rows.map((row) => row.label)).toEqual(["Notifications", "Wake the screen", "Break through Do Not Disturb", "Battery"]);
    });

    it("marks every row ok with no action when the phone is fully set up", () => {
        for (const row of readinessRows(allGood)) {
            expect(row.ok).toBe(true);
            expect(row.action).toBeNull();
            expect(row.detail.length).toBeGreaterThan(0);
        }
    });

    it("flags blocked notifications and opens the notification settings", () => {
        const rows = readinessRows({ ...allGood, notifications: false });
        expect(rows.filter((row) => !row.ok).map((row) => row.key)).toEqual(["notifications"]);
        expect(rowFor({ ...allGood, notifications: false }, "notifications")?.action).toBe("notifications");
    });

    it("flags a disabled full-screen permission and explains the lock screen effect", () => {
        const facts: ReadinessFacts = { ...allGood, fullScreen: "disabled" };
        const row = rowFor(facts, "fullScreen");
        expect(row?.ok).toBe(false);
        expect(row?.action).toBe("fullScreen");
        expect(row?.detail).toBe("Not allowed. Emergencies cannot wake a locked screen");
        expect(readinessRows(facts).filter((r) => !r.ok)).toHaveLength(1);
    });

    it("counts an unsupported full-screen permission as ok", () => {
        const row = rowFor({ ...allGood, fullScreen: "unsupported" }, "fullScreen");
        expect(row?.ok).toBe(true);
        expect(row?.action).toBeNull();
    });

    it("flags a missing Do Not Disturb override", () => {
        const row = rowFor({ ...allGood, dndOverride: false }, "dnd");
        expect(row?.ok).toBe(false);
        expect(row?.action).toBe("dnd");
        expect(row?.detail).toBe("Off. Emergencies are silenced by Do Not Disturb");
    });

    it("flags battery optimization", () => {
        const row = rowFor({ ...allGood, batteryRestricted: true }, "battery");
        expect(row?.ok).toBe(false);
        expect(row?.action).toBe("battery");
        expect(row?.detail).toBe("Optimized. Android may delay alerts when the phone sleeps");
    });

    it("flags every row when nothing is set up", () => {
        const rows = readinessRows({ notifications: false, fullScreen: "disabled", dndOverride: false, batteryRestricted: true });
        expect(rows.every((row) => !row.ok && row.action === row.key)).toBe(true);
    });

    it("uses no dashes in any text", () => {
        const rows = readinessRows({ notifications: false, fullScreen: "disabled", dndOverride: false, batteryRestricted: true });
        for (const row of [...rows, ...readinessRows(allGood)]) {
            expect(`${row.label} ${row.detail}`).not.toMatch(DASHES);
        }
    });
});
