import { parseServerTime } from "@/ui/format";

export interface AlarmSession {
    id: number;
    stage: number;
    startedAt: string;
    nextRingAt: string | null;
}

export interface AlarmIncident {
    incidentKey: string;
    monitorId: number;
    monitorName: string;
    cause: string | null;
    openedAt: string;
    ackedAt: string | null;
    snoozedUntil: string | null;
    ringing: boolean;
}

export interface AlarmState {
    session: AlarmSession | null;
    incidents: AlarmIncident[];
}

export interface AlarmCardText {
    title: string;
    detail: string;
    /** Since the oldest ringing incident opened, never negative */
    downSeconds: number;
    /** Until the session rings again, never negative. Null when there is no next ring. */
    nextRingSeconds: number | null;
    count: number;
}

export function emptyAlarmState(): AlarmState {
    return { session: null, incidents: [] };
}

/** Incidents that are ringing now. Empty when there is no session. */
export function ringingIncidents(state: AlarmState): AlarmIncident[] {
    return state.session ? state.incidents.filter((incident) => incident.ringing) : [];
}

/** Open incidents that are not ringing: acknowledged, snoozed, or ringing stopped. */
export function quietIncidents(state: AlarmState): AlarmIncident[] {
    return state.incidents.filter((incident) => !incident.ringing);
}

function secondsBetween(fromMs: number | null, toMs: number): number {
    return fromMs === null ? 0 : Math.max(0, Math.floor((toMs - fromMs) / 1000));
}

/** Text for the emergency card, or null when nothing is ringing. `nowMs` is the current time in milliseconds. */
export function describeAlarm(state: AlarmState, nowMs: number): AlarmCardText | null {
    const ringing = ringingIncidents(state);
    const first = ringing[0];
    if (!state.session || !first) {
        return null;
    }
    const oldestOpened = Math.min(...ringing.map((incident) => parseServerTime(incident.openedAt) ?? nowMs));
    const nextRing = parseServerTime(state.session.nextRingAt);

    return {
        title: ringing.length === 1 ? `${first.monitorName} is down` : `${ringing.length} critical monitors down`,
        detail: ringing.length === 1 ? first.cause || "Not responding" : ringing.map((incident) => incident.monitorName).join(", "),
        downSeconds: secondsBetween(oldestOpened, nowMs),
        nextRingSeconds: nextRing === null ? null : secondsBetween(nowMs, nextRing),
        count: ringing.length,
    };
}

/** "Acknowledged", "Snoozed" (snoozedUntil is after nowMs and not acknowledged) or "Not acknowledged". */
export function quietLabel(incident: AlarmIncident, nowMs: number): string {
    if (incident.ackedAt) {
        return "Acknowledged";
    }
    const snoozedUntil = parseServerTime(incident.snoozedUntil);
    return snoozedUntil !== null && snoozedUntil > nowMs ? "Snoozed" : "Not acknowledged";
}
