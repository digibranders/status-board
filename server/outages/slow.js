const WINDOW = 5;
const SLOW_NEEDED = 3;

/**
 * Remembers the last few response times of one monitor and says when it became slow or fast again. It takes three slow
 * checks of five to become slow and at most one of five to recover, so it does not flip on every spike.
 */
class SlowTracker {
    /** @param {boolean} slow Whether an outage for slowness is already open */
    constructor(slow = false) {
        this.slow = slow;
        this.times = [];
    }

    /**
     * @param {number} ms Response time of a good check
     * @param {number} threshold Limit in milliseconds, 0 switches it off
     * @returns {?("slow"|"fast")} The change, or null
     */
    add(ms, threshold) {
        this.times = [...this.times, ms].slice(-WINDOW);
        const over = threshold > 0 ? this.times.filter((time) => time > threshold).length : 0;
        if (!this.slow && over >= SLOW_NEEDED) {
            this.slow = true;
            return "slow";
        }
        if (this.slow && (threshold <= 0 || (this.times.length === WINDOW && over <= 1))) {
            this.slow = false;
            return "fast";
        }
        return null;
    }
}

module.exports = { SlowTracker };
