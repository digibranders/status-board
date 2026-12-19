/**
 * Round a finite number to one decimal place, returning null for non-finite values.
 * @param {number} n Numeric value
 * @returns {?number} Rounded number or null
 */
function round1(n) {
    if (!Number.isFinite(n)) {
        return null;
    }
    return Math.round(n * 10) / 10;
}

/**
 * Compute a safe rounded percentage or null when numerator or denominator is invalid.
 * @param {?number} numerator Part value
 * @param {?number} denominator Whole value
 * @returns {?number} Percentage rounded to one decimal, or null
 */
function ratioPct(numerator, denominator) {
    if (numerator === null || numerator === undefined) {
        return null;
    }
    const num = Number(numerator);
    const den = Number(denominator);
    if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) {
        return null;
    }
    return round1((num / den) * 100);
}

/**
 * Compute server capacity shares and active host shares for CPU and memory.
 * @param {object} params Resource values and server totals
 * @param {?number} params.cpu CPU millicores
 * @param {?number} params.mem Memory bytes
 * @param {?number} params.cpuCount Host CPU core count
 * @param {?number} params.memTotal Host memory capacity in bytes
 * @param {?number} params.hostCpu Latest host CPU in use in millicores
 * @param {?number} params.hostMem Latest host memory in use in bytes
 * @returns {{cpuServerPct: ?number, memServerPct: ?number, cpuUsedPct: ?number, memUsedPct: ?number}} Percentage shares
 */
function serverShares({ cpu, mem, cpuCount, memTotal, hostCpu, hostMem } = {}) {
    const cpuCap = Number(cpuCount) > 0 ? Number(cpuCount) * 1000 : 0;
    return {
        cpuServerPct: ratioPct(cpu, cpuCap),
        memServerPct: ratioPct(mem, memTotal),
        cpuUsedPct: ratioPct(cpu, hostCpu),
        memUsedPct: ratioPct(mem, hostMem),
    };
}

module.exports = {
    round1,
    serverShares,
};
