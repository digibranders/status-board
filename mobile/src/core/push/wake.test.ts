import type { AlertPayload } from "./payload";
import { wakeSpecFor } from "./wake";

const emergency: AlertPayload = {
    v: 2,
    type: "emergency",
    ring: true,
    sessionId: 7,
    stage: 1,
    count: 1,
    incidents: [{ key: "12@2026-12-03 09:14:02.000", monitorId: 12, name: "Payments API" }],
};

describe("wakeSpecFor()", () => {
    it("gives nothing on iOS", () => {
        expect(wakeSpecFor(emergency, "background", "ios")).toBeNull();
    });

    it("gives nothing without a payload", () => {
        expect(wakeSpecFor(null, "background", "android")).toBeNull();
    });

    it("gives nothing for a recovery", () => {
        expect(wakeSpecFor({ ...emergency, type: "recovery" }, "background", "android")).toBeNull();
    });

    it("gives nothing when the ring is off", () => {
        expect(wakeSpecFor({ ...emergency, ring: false }, "background", "android")).toBeNull();
    });

    it("gives nothing while the app is open, since it shows its own card", () => {
        expect(wakeSpecFor(emergency, "active", "android")).toBeNull();
    });

    it("gives a spec when the app is in the background or closed", () => {
        const expected = { id: "wake-7", title: "Emergency", body: "1 monitor is down", channelId: "emergency_wake", timeoutMs: 15000 };
        expect(wakeSpecFor(emergency, "background", "android")).toEqual(expected);
        expect(wakeSpecFor(emergency, "unknown", "android")).toEqual(expected);
    });

    it("says 1 monitor when the count is missing", () => {
        expect(wakeSpecFor({ ...emergency, count: undefined }, "background", "android")?.body).toBe("1 monitor is down");
    });

    it("says how many monitors are down for more than one", () => {
        expect(wakeSpecFor({ ...emergency, count: 3 }, "background", "android")?.body).toBe("3 monitors are down");
    });

    it("builds the id from the session id, or 0 when it is missing", () => {
        expect(wakeSpecFor({ ...emergency, sessionId: 31 }, "background", "android")?.id).toBe("wake-31");
        expect(wakeSpecFor({ ...emergency, sessionId: undefined }, "background", "android")?.id).toBe("wake-0");
    });
});
