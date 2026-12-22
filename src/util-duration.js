/**
 * @param {?number} ms Milliseconds
 * @returns {string} Two largest units, such as "2 h 5 min". Empty when unknown.
 */
export function shortDuration(ms) {
    if (ms === null || ms === undefined) {
        return "";
    }
    const seconds = Math.round(ms / 1000);
    const units = [
        [Math.floor(seconds / 86400), "d"],
        [Math.floor(seconds / 3600) % 24, "h"],
        [Math.floor(seconds / 60) % 60, "min"],
        [seconds % 60, "s"],
    ];
    const first = units.findIndex(([value]) => value > 0);
    if (first === -1) {
        return "0 s";
    }
    return units
        .slice(first, first + 2)
        .filter(([value]) => value > 0)
        .map(([value, unit]) => `${value} ${unit}`)
        .join(" ");
}

/**
 * @param {?number} percent Uptime
 * @returns {string} Three decimals, rounded down so a month with an outage never reads 100 %
 */
export function uptimeText(percent) {
    return percent === null || percent === undefined ? "" : `${Math.floor(percent * 1000) / 1000}%`;
}
