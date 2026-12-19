/**
 * Encode an app ID into its negative server_metric scope.
 * Scope 0 is the host, -1 is unassigned, and -2 is reserved for folded "Other" in stacked replies.
 * @param {number} appId App row ID
 * @returns {number} Metric scope integer <= -3
 * @throws {Error} When appId is not a positive integer
 */
function appScope(appId) {
    const id = Number(appId);
    if (!Number.isInteger(id) || id <= 0) {
        throw new Error("Invalid app id");
    }
    return -(id + 2);
}

/**
 * Decode an app scope integer back to its app ID, or null if not an app scope.
 * @param {number} scope Metric scope integer
 * @returns {?number} App row ID or null
 */
function appIdFromScope(scope) {
    const num = Number(scope);
    if (!isAppScope(num)) {
        return null;
    }
    return -num - 2;
}

/**
 * Return true if the scope encodes an app inside a project (<= -3).
 * @param {number} scope Metric scope integer
 * @returns {boolean} True for app scopes
 */
function isAppScope(scope) {
    const num = Number(scope);
    return Number.isInteger(num) && num <= -3;
}

module.exports = {
    appScope,
    appIdFromScope,
    isAppScope,
};
