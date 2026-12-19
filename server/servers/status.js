const MAX_REASON_LEN = 200;

/**
 * Strip the `kind:` prefix for display inside a status reason.
 * @param {string} key Workload key
 * @returns {string} Short display name
 */
function displayName(key) {
    const idx = key.indexOf(":");
    return idx >= 0 ? key.slice(idx + 1) : key;
}

/**
 * Truncate a reason string to 200 characters.
 * @param {string} reason Raw reason
 * @returns {string} Bounded reason
 */
function truncateReason(reason) {
    return reason.slice(0, MAX_REASON_LEN);
}

/**
 * Derive a project's current status and reason from matched workloads and registry state.
 * @param {object} input Status inputs
 * @param {{key: string, state: string}[]} input.matched Matched workloads in the latest sample
 * @param {string[]} input.registered Non-retired registered workload keys assigned to the project
 * @param {number} input.restartsLast10m Restart count observed over the last 10 minutes
 * @param {boolean} input.newOom Whether an OOM kill occurred recently
 * @param {boolean} input.serverSilent Whether the server agent is silent
 * @param {boolean} input.hasMatchedEver Whether any workload ever matched this project
 * @returns {{status: "up"|"degraded"|"down"|"unknown", reason: string}} Derived status
 */
function deriveProjectStatus({ matched, registered, restartsLast10m, newOom, serverSilent, hasMatchedEver }) {
    if (serverSilent) {
        return { status: "unknown", reason: "Agent is silent" };
    }
    if (!hasMatchedEver) {
        return { status: "unknown", reason: "No workload has matched yet" };
    }

    const matchedMap = new Map();
    for (const item of matched || []) {
        matchedMap.set(item.key, item.state);
    }

    const missing = [];
    for (const key of registered || []) {
        if (!matchedMap.has(key)) {
            missing.push(displayName(key));
        }
    }

    const notRunning = [];
    for (const item of matched || []) {
        if (item.state !== "running") {
            notRunning.push(`${displayName(item.key)} (${item.state})`);
        }
    }

    if (missing.length > 0 || notRunning.length > 0) {
        const parts = [];
        if (missing.length > 0) {
            parts.push(`Missing: ${missing.join(", ")}`);
        }
        if (notRunning.length > 0) {
            parts.push(`Not running: ${notRunning.join(", ")}`);
        }
        return { status: "down", reason: truncateReason(parts.join("; ")) };
    }

    if (restartsLast10m > 3 || newOom) {
        const parts = [];
        if (restartsLast10m > 3) {
            parts.push(`Restart loop (${restartsLast10m} restarts in 10 minutes)`);
        }
        if (newOom) {
            parts.push("OOM kill detected");
        }
        return { status: "degraded", reason: truncateReason(parts.join("; ")) };
    }

    return { status: "up", reason: "All workloads running" };
}

module.exports = {
    deriveProjectStatus,
};
