/**
 * Copy the alert options of a monitor from the browser onto its row.
 * @param {object} bean Monitor row
 * @param {object} monitor Monitor as the browser sent it. Options it leaves out keep their value.
 * @returns {void}
 */
function setAlertFields(bean, monitor) {
    if (monitor.escalationPolicyId !== undefined) {
        bean.escalation_policy_id = Number(monitor.escalationPolicyId) || null;
    }
    if (monitor.recoveryThreshold !== undefined) {
        bean.recovery_threshold = Number(monitor.recoveryThreshold) || 1;
    }
    if (monitor.slowThreshold !== undefined) {
        bean.slow_threshold = Number(monitor.slowThreshold) || 0;
    }
    if (monitor.runbook !== undefined) {
        bean.runbook = String(monitor.runbook ?? "");
    }
}

module.exports = { setAlertFields };
