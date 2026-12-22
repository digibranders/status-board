/**
 * Calendar days in a named time zone, shared by the server and the pages. Offsets are minutes east of UTC.
 */

const DAY_SECONDS = 86400;
const MAX_ZONE_LENGTH = 64;

/**
 * @param {*} timeZone IANA name such as "Asia/Kolkata"; may come from a browser
 * @returns {?(ts: number) => number} Offset in minutes at a unix time, or null when the name is not a time zone
 */
export function zoneOffset(timeZone) {
    if (typeof timeZone !== "string" || timeZone === "" || timeZone.length > MAX_ZONE_LENGTH) {
        return null;
    }
    let format;
    try {
        format = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" });
    } catch {
        return null;
    }
    // Clocks change on a quarter hour, and callers ask for thousands of times close together
    const known = new Map();
    return (ts) => {
        const quarter = Math.floor(ts / 900);
        if (!known.has(quarter)) {
            const name = format.formatToParts(quarter * 900000).find((part) => part.type === "timeZoneName").value;
            // "GMT" on its own means no offset
            const [ , sign, hours, minutes ] = /([+-])(\d\d):(\d\d)/.exec(name) ?? [ "", "+", "0", "0" ];
            known.set(quarter, (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes)));
        }
        return known.get(quarter);
    };
}

/**
 * @param {number} ts Unix seconds
 * @param {(ts: number) => number} offset Offset in minutes at a unix time
 * @returns {number} Number of the local calendar day that holds ts
 */
export function localDay(ts, offset) {
    return Math.floor((ts + offset(ts) * 60) / DAY_SECONDS);
}

/**
 * @param {number} day Day number from localDay
 * @param {(ts: number) => number} offset Offset in minutes at a unix time
 * @returns {number} Unix seconds of the first moment of that day
 */
export function localDayStart(day, offset) {
    const wall = day * DAY_SECONDS;
    // A clock change can sit near this midnight, so try the offsets of both sides and keep the first one that lands in the day
    const starts = [ wall - DAY_SECONDS, wall + DAY_SECONDS ].map((ts) => wall - offset(ts) * 60);
    return Math.min(...starts.filter((ts) => localDay(ts, offset) === day));
}
