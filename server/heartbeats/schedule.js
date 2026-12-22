const { Cron } = require("croner");

// A job may report a little before its minute when the clocks differ
const CLOCK_SKEW_MS = 60 * 1000;

/**
 * When a job is late.
 * @param {{schedule: string, timezone: string, grace: number}} options Options of the monitor
 * @param {number} intervalSeconds Interval, used when there is no schedule
 * @param {number} last Last report, or when the monitor started if there was none
 * @returns {number} Time in milliseconds
 */
function deadlineOf({ schedule, timezone, grace = 0 }, intervalSeconds, last) {
    const graceMs = grace * 1000;
    if (!schedule) {
        return last + intervalSeconds * 1000 + graceMs;
    }
    const after = new Date(last + Math.min(CLOCK_SKEW_MS, graceMs));
    const next = new Cron(schedule, { timezone, paused: true }).nextRun(after);
    return (next ? next.getTime() : Infinity) + graceMs;
}

module.exports = { deadlineOf };
