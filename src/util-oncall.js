/*
 * Who is on call. People take turns of a fixed number of days, and a cover replaces whoever has the turn.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PEOPLE = 50;
const MAX_COVERS = 100;

/**
 * @typedef {object} Rota
 * @property {string[]} members Account ids in the order of their turns, empty when the rota is off
 * @property {string} startsAt When the first turn starts, ISO text
 * @property {number} shiftDays Length of a turn
 * @property {number} everyoneAfterMinutes Alert all phones when nobody reacted for this long. Alarms stop after 30.
 * @property {{accountId: string, from: string, to: string}[]} covers Replacements, ISO text
 */

/**
 * @param {unknown} value Input
 * @param {number} min Smallest allowed value
 * @param {number} max Largest allowed value
 * @param {number} otherwise Value for anything else
 * @returns {number} Whole number
 */
function wholeNumber(value, min, max, otherwise) {
    const number = Number(value);
    return Number.isInteger(number) && number >= min && number <= max ? number : otherwise;
}

/**
 * Accept anything read from storage or a socket and return a safe rota.
 * @param {unknown} raw Stored value
 * @returns {Rota} Clean rota
 */
export function normalizeOnCall(raw) {
    const isTime = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));
    const isId = (value) => typeof value === "string" && value !== "";
    const members = Array.isArray(raw?.members) ? [...new Set(raw.members.filter(isId))].slice(0, MAX_PEOPLE) : [];
    return {
        members: isTime(raw?.startsAt) ? members : [],
        startsAt: isTime(raw?.startsAt) ? new Date(raw.startsAt).toISOString() : "",
        shiftDays: wholeNumber(raw?.shiftDays, 1, 90, 7),
        everyoneAfterMinutes: wholeNumber(raw?.everyoneAfterMinutes, 1, 25, 5),
        covers: (Array.isArray(raw?.covers) ? raw.covers : [])
            .filter((cover) => isId(cover?.accountId) && isTime(cover.from) && isTime(cover.to))
            .filter((cover) => Date.parse(cover.from) < Date.parse(cover.to))
            .slice(-MAX_COVERS)
            .map(({ accountId, from, to }) => ({
                accountId,
                from: new Date(from).toISOString(),
                to: new Date(to).toISOString(),
            })),
    };
}

/**
 * @param {Rota} rota Rota
 * @param {number} at Time in milliseconds
 * @param {number} count How many turns
 * @returns {{accountId: string, from: number, to: number}[]} The turn at that time and the ones after it, without covers
 */
export function shiftsFrom(rota, at, count) {
    if (rota.members.length === 0) {
        return [];
    }
    // shortcut: a day is 24 hours, so the hour of the change moves with summer time; use dayjs days when that matters
    const length = rota.shiftDays * DAY_MS;
    const start = Date.parse(rota.startsAt);
    const first = Math.max(0, Math.floor((at - start) / length));
    return Array.from({ length: count }, (_, index) => ({
        accountId: rota.members[(first + index) % rota.members.length],
        from: start + (first + index) * length,
        to: start + (first + index + 1) * length,
    }));
}

/**
 * @param {Rota} rota Rota
 * @param {number} at Time in milliseconds
 * @returns {?string} Account that is on call, null when nobody is
 */
export function onCallAt(rota, at) {
    const inside = ({ from, to }) => new Date(from).getTime() <= at && at < new Date(to).getTime();
    // The cover that was added last wins
    const cover = rota.members.length > 0 && rota.covers.findLast(inside);
    return (cover || shiftsFrom(rota, at, 1).find(inside))?.accountId ?? null;
}
