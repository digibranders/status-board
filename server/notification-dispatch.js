const { log } = require("../src/util");

const DEFAULT_TIMEOUT_MS = 10 * 1000;

class DispatchTimeoutError extends Error {}

/**
 * @typedef {object} DispatchResult
 * @property {number} notificationId Id of the notification channel
 * @property {string} name Name of the notification channel
 * @property {"ok"|"error"|"timeout"} status Outcome of the send
 * @property {string} [error] Reason when the status is not ok
 * @property {number} latencyMs Time the send took, or the timeout when it hung
 */

/**
 * Send one message to every notification channel at the same time.
 * A failing or hanging channel never delays or blocks the others, and nothing here throws, so the monitor loop that
 * calls it cannot be held up by a slow SMTP server or webhook.
 * @param {{id: number, name: string}[]} notificationList Notification rows
 * @param {(notification: object) => Promise<unknown>} sendOne Sends to one channel and rejects on failure
 * @param {object} options Options
 * @param {number} options.timeoutMs Give up on a single channel after this long
 * @param {(result: DispatchResult) => Promise<void>} options.record Called once per result, for the delivery log
 * @returns {Promise<DispatchResult[]>} One result per channel, in the same order as the input
 */
async function dispatchAll(notificationList, sendOne, { timeoutMs = DEFAULT_TIMEOUT_MS, record } = {}) {
    return Promise.all(
        notificationList.map(async (notification) => {
            const started = Date.now();
            let outcome;
            let timer;

            try {
                await Promise.race([
                    sendOne(notification),
                    new Promise((_, reject) => {
                        timer = setTimeout(() => reject(new DispatchTimeoutError()), timeoutMs);
                    }),
                ]);
                outcome = { status: "ok" };
            } catch (e) {
                outcome =
                    e instanceof DispatchTimeoutError
                        ? { status: "timeout", error: `Timed out after ${timeoutMs} ms` }
                        : { status: "error", error: e instanceof Error ? e.message : String(e) };
            } finally {
                clearTimeout(timer);
            }

            const result = {
                notificationId: notification.id,
                name: notification.name,
                ...outcome,
                latencyMs: Date.now() - started,
            };

            if (record) {
                try {
                    await record(result);
                } catch (e) {
                    log.error("notification", `Cannot record delivery for ${notification.name}: ${e.message}`);
                }
            }

            return result;
        })
    );
}

module.exports = {
    DEFAULT_TIMEOUT_MS,
    dispatchAll,
};
