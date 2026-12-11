import { ACTION_ACKNOWLEDGE, ACTION_SNOOZE, SNOOZE_MINUTES, errorRoute, incidentRoute, planAction } from "./actions";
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

describe("errorRoute()", () => {
    it("is the error screen of the issue", () => {
        expect(errorRoute(41)).toBe("/error/41");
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

    describe("an error alert", () => {
        const errorNotice: AlertPayload = { v: 2, type: "notice", ring: false, incidentKey: "", monitorId: 0, issueId: 41 };

        it("opens the issue on a tap and on any button", () => {
            expect(planAction(TAP, errorNotice)).toEqual({ kind: "open", route: "/error/41" });
            expect(planAction(ACTION_ACKNOWLEDGE, errorNotice)).toEqual({ kind: "open", route: "/error/41" });
        });

        it.each([0, -3, 1.5, Number.NaN, "41", null])("opens the incident list when issueId is %p", (issueId) => {
            const payload = { ...errorNotice, issueId } as unknown as AlertPayload;

            expect(planAction(TAP, payload)).toEqual({ kind: "open", route: "/incidents" });
        });

        it("opens the issue even when an old server also sent an incident key", () => {
            expect(planAction(TAP, { ...errorNotice, incidentKey: KEY })).toEqual({ kind: "open", route: "/error/41" });
        });

        it("ignores issueId on other alert types", () => {
            expect(planAction(TAP, { ...errorNotice, type: "alert", incidentKey: KEY })).toEqual({ kind: "open", route: incidentRoute(KEY) });
            expect(planAction(TAP, { ...emergency, issueId: 41 })).toEqual({ kind: "open", route: incidentRoute(KEY) });
        });
    });
});

describe("planAction() for an app update notice", () => {
    const updateNotice: AlertPayload = { v: 2, type: "notice", ring: false, kind: "update", version: "1.4.0" };

    it("opens Settings, where the update row and the install button are", () => {
        expect(planAction(TAP, updateNotice)).toEqual({ kind: "open", route: "/settings" });
    });

    it("opens Settings even when the notice also carries an incident key", () => {
        expect(planAction(TAP, { ...updateNotice, incidentKey: KEY })).toEqual({ kind: "open", route: "/settings" });
    });
});
