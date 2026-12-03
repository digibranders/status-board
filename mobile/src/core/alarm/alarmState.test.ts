import { describeAlarm, emptyAlarmState, quietIncidents, quietLabel, ringingIncidents, type AlarmIncident, type AlarmState } from "./alarmState";

const NOW = Date.UTC(2026, 11, 3, 9, 18, 2);

function incident(overrides: Partial<AlarmIncident> = {}): AlarmIncident {
    return {
        incidentKey: "12@2026-12-03 09:14:02.000",
        monitorId: 12,
        monitorName: "Payments API",
        cause: "Connection refused",
        openedAt: "2026-12-03 09:14:02",
        ackedAt: null,
        snoozedUntil: null,
        ringing: true,
        ...overrides,
    };
}

function state(incidents: AlarmIncident[], nextRingAt: string | null = "2026-12-03 09:18:54"): AlarmState {
    return { session: { id: 7, stage: 1, startedAt: "2026-12-03 09:14:02", nextRingAt }, incidents };
}

describe("emptyAlarmState()", () => {
    it("has no session and no incidents", () => {
        expect(emptyAlarmState()).toEqual({ session: null, incidents: [] });
    });
});

describe("ringingIncidents() and quietIncidents()", () => {
    const ringing = incident();
    const acked = incident({ incidentKey: "13@x", ringing: false, ackedAt: "2026-12-03 09:15:00" });

    it("splits the incidents by whether they ring", () => {
        const s = state([ringing, acked]);

        expect(ringingIncidents(s)).toEqual([ringing]);
        expect(quietIncidents(s)).toEqual([acked]);
    });

    it("has nothing ringing without a session", () => {
        expect(ringingIncidents({ session: null, incidents: [ringing] })).toEqual([]);
    });
});

describe("describeAlarm()", () => {
    it("describes one incident with its cause and the times", () => {
        expect(describeAlarm(state([incident()]), NOW)).toEqual({
            title: "Payments API is down",
            detail: "Connection refused",
            downSeconds: 240,
            nextRingSeconds: 52,
            count: 1,
        });
    });

    it("says Not responding when the cause is empty", () => {
        expect(describeAlarm(state([incident({ cause: null })]), NOW)?.detail).toBe("Not responding");
        expect(describeAlarm(state([incident({ cause: "" })]), NOW)?.detail).toBe("Not responding");
    });

    it("summarises several incidents", () => {
        const many = [
            incident({ monitorName: "Payments API" }),
            incident({ incidentKey: "13@x", monitorName: "Login", openedAt: "2026-12-03 09:15:02" }),
            incident({ incidentKey: "14@x", monitorName: "Search", openedAt: "2026-12-03 09:16:02" }),
        ];

        expect(describeAlarm(state(many), NOW)).toMatchObject({
            title: "3 critical monitors down",
            detail: "Payments API, Login, Search",
            downSeconds: 240,
            count: 3,
        });
    });

    it("is null without a session or without ringing incidents", () => {
        expect(describeAlarm({ session: null, incidents: [incident()] }, NOW)).toBeNull();
        expect(describeAlarm(state([incident({ ringing: false })]), NOW)).toBeNull();
    });

    it("never gives a negative time", () => {
        const result = describeAlarm(state([incident({ openedAt: "2026-12-03 09:30:00" })], "2026-12-03 09:00:00"), NOW);

        expect(result?.downSeconds).toBe(0);
        expect(result?.nextRingSeconds).toBe(0);
    });

    it("has no next ring time when the session has none", () => {
        expect(describeAlarm(state([incident()], null), NOW)?.nextRingSeconds).toBeNull();
    });
});

describe("quietLabel()", () => {
    it("names an acknowledged incident", () => {
        expect(quietLabel(incident({ ackedAt: "2026-12-03 09:15:00", ringing: false }), NOW)).toBe("Acknowledged");
    });

    it("names a snoozed incident", () => {
        expect(quietLabel(incident({ snoozedUntil: "2026-12-03 10:00:00", ringing: false }), NOW)).toBe("Snoozed");
    });

    it("names an incident that stopped ringing without either", () => {
        expect(quietLabel(incident({ snoozedUntil: "2026-12-03 09:00:00", ringing: false }), NOW)).toBe("Not acknowledged");
        expect(quietLabel(incident({ ringing: false }), NOW)).toBe("Not acknowledged");
    });
});
