const MAX_STEPS = 10;
const MAX_DELAY_MINUTES = 24 * 60;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * @param {unknown} value Input
 * @param {string} name Field, for the message
 * @param {number} max Largest allowed value
 * @returns {number} Whole number from 0 to max
 * @throws {Error} When it is anything else
 */
function wholeNumber(value, name, max) {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 0 || number > max) {
        throw new Error(`${name} must be a whole number from 0 to ${max}`);
    }
    return number;
}

/**
 * Check a policy that came from the browser.
 * @param {object} input Policy
 * @returns {{name: string, steps: {afterMinutes: number, notificationIds: number[]}[], repeatMinutes: number, quietFrom: string, quietTo: string}} Clean policy
 * @throws {Error} When something is missing or out of range
 */
function normalizePolicy(input) {
    const name = String(input?.name ?? "").trim();
    if (!name || name.length > 100) {
        throw new Error("A policy needs a name of 1 to 100 characters");
    }
    if (!Array.isArray(input.steps) || input.steps.length === 0 || input.steps.length > MAX_STEPS) {
        throw new Error(`A policy needs 1 to ${MAX_STEPS} steps`);
    }
    const steps = input.steps.map((step) => {
        const ids = Array.isArray(step?.notificationIds) ? step.notificationIds.map(Number) : [];
        if (ids.length === 0 || ids.some((id) => !Number.isInteger(id) || id < 1)) {
            throw new Error("Each step needs at least one channel");
        }
        return {
            afterMinutes: wholeNumber(step.afterMinutes, "Delay", MAX_DELAY_MINUTES),
            notificationIds: [...new Set(ids)],
        };
    });
    if (steps.some((step, index) => index > 0 && step.afterMinutes <= steps[index - 1].afterMinutes)) {
        throw new Error("Each step must come later than the one before it");
    }
    const quietFrom = String(input.quietFrom ?? "");
    const quietTo = String(input.quietTo ?? "");
    if ((quietFrom || quietTo) && (!CLOCK.test(quietFrom) || !CLOCK.test(quietTo) || quietFrom === quietTo)) {
        throw new Error("Quiet hours need a start and an end time, such as 22:00 and 07:00");
    }
    return { name, steps, repeatMinutes: wholeNumber(input.repeatMinutes ?? 0, "Repeat", MAX_DELAY_MINUTES), quietFrom, quietTo };
}

/**
 * @param {{quietFrom: string, quietTo: string}} policy Policy
 * @param {string} clock Local time as HH:mm
 * @returns {number} Minutes until quiet hours end, 0 when it is not quiet
 */
function quietMinutesLeft({ quietFrom, quietTo }, clock) {
    if (!quietFrom || !quietTo) {
        return 0;
    }
    const minutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
    const day = 24 * 60;
    const length = (minutes(quietTo) - minutes(quietFrom) + day) % day;
    const passed = (minutes(clock) - minutes(quietFrom) + day) % day;
    return passed < length ? length - passed : 0;
}

/**
 * @param {{steps: {afterMinutes: number}[], repeatMinutes: number}} policy Policy
 * @param {number} done Number of steps already taken, including repeats of the last one
 * @returns {?{step: number, minutes: number}} Which step is next and how long after the start of the outage, or null
 * when nothing follows
 */
function nextStep(policy, done) {
    if (done < policy.steps.length) {
        return { step: done, minutes: policy.steps[done].afterMinutes };
    }
    if (policy.repeatMinutes < 1) {
        return null;
    }
    const last = policy.steps.length - 1;
    return { step: last, minutes: policy.steps[last].afterMinutes + (done - last) * policy.repeatMinutes };
}

module.exports = { nextStep, normalizePolicy, quietMinutesLeft };
