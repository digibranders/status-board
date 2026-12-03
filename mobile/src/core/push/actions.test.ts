import { ACTION_ACKNOWLEDGE, ACTION_SNOOZE, SNOOZE_MINUTES, incidentRoute, planAction } from "./actions";
import type { AlertPayload } from "./payload";

const KEY = "12@2026-12-03 09:14:02.000";
const TAP = "expo.modules.notifications.actions.DEFAULT";

const emergency: AlertPayload = {
    v: 2,
    type: "emergency",
    ring: true,
    sessionId: 7,
    stage: 1,
    incidents: [{ key: KEY, monitorId: 12, name: "Payments API" }],
};

describe("incidentRoute()", () => {
    it("encodes spaces, at signs and colons", () => {
        expect(incidentRoute(KEY)).toBe("/incident/12%402026-12-03%2009%3A14%3A02.000");
    });
});

describe("planAction()", () => {
    it("does nothing without a payload or for a test", () => {
        expect(planAction(TAP, null)).toEqual({ kind: "none" });
        expect(planAction(TAP, { v: 2, type: "test", ring: false })).toEqual({ kind: "none" });
    });

    it("acknowledges an emergency session from the acknowledge button", () => {
        expect(planAction(ACTION_ACKNOWLEDGE, emergency)).toEqual({ kind: "acknowledge-session", sessionId: 7, route: incidentRoute(KEY) });
    });

    it("snoozes an emergency session from the snooze button", () => {
        expect(planAction(ACTION_SNOOZE, emergency)).toEqual({
            kind: "snooze-session",
            sessionId: 7,
            minutes: SNOOZE_MINUTES,
            route: incidentRoute(KEY),
        });
    });

    it("opens the first incident on a plain tap", () => {
        expect(planAction(TAP, emergency)).toEqual({ kind: "open", route: incidentRoute(KEY) });
    });

    it("opens the incident list for an emergency with no incidents", () => {
        expect(planAction(TAP, { ...emergency, incidents: [] })).toEqual({ kind: "open", route: "/incidents" });
        expect(planAction(TAP, { ...emergency, incidents: undefined })).toEqual({ kind: "open", route: "/incidents" });
    });

    it("opens instead of acting when an emergency has no session id", () => {
        const { sessionId: _sessionId, ...noSession } = emergency;

        expect(planAction(ACTION_ACKNOWLEDGE, noSession)).toEqual({ kind: "open", route: incidentRoute(KEY) });
        expect(planAction(ACTION_SNOOZE, noSession)).toEqual({ kind: "open", route: incidentRoute(KEY) });
    });

    it.each(["alert", "recovery", "notice"] as const)("opens the incident of a %s", (type) => {
        expect(planAction(TAP, { v: 2, type, ring: false, incidentKey: KEY })).toEqual({ kind: "open", route: incidentRoute(KEY) });
        expect(planAction(ACTION_ACKNOWLEDGE, { v: 2, type, ring: false, incidentKey: KEY })).toEqual({ kind: "open", route: incidentRoute(KEY) });
    });

    it("opens the incident list when the key is missing or empty", () => {
        expect(planAction(TAP, { v: 2, type: "alert", ring: false })).toEqual({ kind: "open", route: "/incidents" });
        expect(planAction(TAP, { v: 2, type: "alert", ring: false, incidentKey: "" })).toEqual({ kind: "open", route: "/incidents" });
    });
});
