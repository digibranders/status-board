import type { Requester } from "./api/socketClient";

const DAY_MS = 24 * 60 * 60 * 1000;

interface Turn {
    accountId: string;
    from: string;
    to: string;
}

/** The rota as the server cleans it, see `src/util-oncall.js` of the web app. */
export interface Rota {
    members: string[];
    startsAt: string;
    shiftDays: number;
    covers: Turn[];
}

export interface OnCall {
    rota: Rota;
    people: { id: string; name: string }[];
}

/** Account that is on call, with the same rule as the web app: the cover added last wins, then whoever has the turn. */
export function onCallAt(rota: Rota, at: number): string | null {
    const start = Date.parse(rota.startsAt);
    if (rota.members.length === 0 || Number.isNaN(start)) {
        return null;
    }
    const cover = rota.covers.filter(({ from, to }) => Date.parse(from) <= at && at < Date.parse(to)).at(-1);
    if (cover) {
        return cover.accountId;
    }
    const turn = Math.floor((at - start) / (rota.shiftDays * DAY_MS));
    return turn < 0 ? null : (rota.members[turn % rota.members.length] ?? null);
}

/** One line on who gets the alerts now. */
export function onCallText({ rota, people }: OnCall, at: number): string {
    if (rota.members.length === 0) {
        return "Phone alerts go to all phones at once.";
    }
    const id = onCallAt(rota, at);
    const name = people.find((person) => person.id === id)?.name;
    return name ? `${name} is on call.` : "Nobody is on call.";
}

export async function getOnCall(request: Requester): Promise<OnCall> {
    const { rota, people } = await request("getOnCall");
    return { rota, people } as OnCall;
}
