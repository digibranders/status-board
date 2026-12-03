/**
 * Timeout in seconds to use for a check. A monitor without a usable timeout
 * (0, negative, missing or NaN) gets 80 percent of its interval.
 * @param {number|null|undefined} timeout Stored timeout in seconds
 * @param {number} interval Check interval in seconds
 * @returns {number} Timeout in seconds
 */
function effectiveTimeoutSeconds(timeout, interval) {
    return timeout > 0 ? timeout : interval * 0.8;
}

module.exports = { effectiveTimeoutSeconds };
