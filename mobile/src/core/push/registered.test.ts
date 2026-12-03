import { REFRESH_INTERVAL_MS, isThisPhoneRegistered, lastEmergencyFor, shouldRefreshRegistration, toEmergencyChannelStatus } from "./registered";

describe("isThisPhoneRegistered", () => {
    it("is false when only other phones of the account are registered", () => {
        expect(isThisPhoneRegistered([{ id: 7 }, { id: 9 }], "12")).toBe(false);
    });

    it("is true when the server lists the id this phone saved at registration", () => {
        expect(isThisPhoneRegistered([{ id: 7 }, { id: 12 }], "12")).toBe(true);
    });

    it("is false when this phone never registered or the saved id is not a number", () => {
        expect(isThisPhoneRegistered([{ id: 7 }], null)).toBe(false);
        expect(isThisPhoneRegistered([{ id: 7 }], "abc")).toBe(false);
    });
});

describe("lastEmergencyFor", () => {
    const devices = [
        { id: 7, last_emergency_received_at: "2026-12-02 03:10:00" },
        { id: 12, last_emergency_received_at: "2026-12-03 10:40:12" },
        { id: 15, last_emergency_received_at: null },
        { id: 20 },
    ];

    it("returns the time of the saved phone when the list holds it", () => {
        expect(lastEmergencyFor(devices, "12")).toBe("2026-12-03 10:40:12");
    });

    it("ignores the time of another phone", () => {
        expect(lastEmergencyFor(devices, "7")).not.toBe("2026-12-03 10:40:12");
    });

    it("is null for a null or non-numeric saved id", () => {
        expect(lastEmergencyFor(devices, null)).toBeNull();
        expect(lastEmergencyFor(devices, "abc")).toBeNull();
    });

    it("is null when the field is null or missing", () => {
        expect(lastEmergencyFor(devices, "15")).toBeNull();
        expect(lastEmergencyFor(devices, "20")).toBeNull();
    });

    it("is null when the id is not in the list", () => {
        expect(lastEmergencyFor(devices, "99")).toBeNull();
    });
});

describe("toEmergencyChannelStatus", () => {
    it("says the channel is missing when it was never created", () => {
        expect(toEmergencyChannelStatus(null)).toEqual({ exists: false, bypassDnd: false });
    });

    it("reports whether the channel breaks through Do Not Disturb", () => {
        expect(toEmergencyChannelStatus({ bypassDnd: true })).toEqual({ exists: true, bypassDnd: true });
        expect(toEmergencyChannelStatus({ bypassDnd: false })).toEqual({ exists: true, bypassDnd: false });
    });
});

describe("shouldRefreshRegistration", () => {
    const now = 1_000_000_000;

    it("refreshes when it never happened in this app run", () => {
        expect(shouldRefreshRegistration(null, now)).toBe(true);
    });

    it("waits when the last refresh was 9 minutes ago", () => {
        expect(shouldRefreshRegistration(now - 9 * 60 * 1000, now)).toBe(false);
    });

    it("refreshes when the last refresh was exactly the interval ago", () => {
        expect(shouldRefreshRegistration(now - REFRESH_INTERVAL_MS, now)).toBe(true);
    });

    it("refreshes when the last refresh was longer ago", () => {
        expect(shouldRefreshRegistration(now - 3 * REFRESH_INTERVAL_MS, now)).toBe(true);
    });
});
