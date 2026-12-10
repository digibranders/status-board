const { log } = require("../../src/util");
const { normalizeEvent, isNoise } = require("./normalize");
const { symbolicate } = require("./symbolicate");
const { recordEvent } = require("./store");
const { createAlerter, logAlertFailure } = require("./alerts");

const MAX_QUEUED = 200;
// One noisy app must not fill the queue of the others
const MAX_QUEUED_PER_PROJECT = 100;

/**
 * Work through received events one at a time, so a burst never competes with the uptime checks for the database and
 * two copies of a new error cannot open two issues.
 * @param {object} options Options
 * @param {{alert: Function}} options.alerter Sends alerts for new and returning issues
 * @param {(userId: string, projectId: number) => void} options.onChange Called after an issue changed
 * @returns {{accept: (project: object, raw: object) => boolean, drain: () => Promise<void>}} Queue. accept answers
 * false when the queue is full.
 */
function createIngest({ alerter = createAlerter(), onChange = () => undefined } = {}) {
    let tail = Promise.resolve();
    let queued = 0;
    const perProject = new Map();

    /**
     * @param {object} project Project row
     * @param {object} event Normalised event
     * @returns {Promise<void>}
     */
    async function process(project, event) {
        try {
            await symbolicate(project.id, event);
        } catch (e) {
            // A bad source map must not cost the event itself
            log.warn("errors", `Cannot apply source maps: ${e.message}`);
        }
        if (isNoise(event)) {
            return;
        }
        const issue = await recordEvent(project.id, event);
        if (!issue) {
            return;
        }
        onChange(project.user_id, project.id);
        // Not awaited: a slow mail server must not hold up the queue
        alerter.alert(project, issue, event).catch(logAlertFailure);
    }

    return {
        accept(project, raw) {
            const waiting = perProject.get(project.id) ?? 0;
            if (queued >= MAX_QUEUED || waiting >= MAX_QUEUED_PER_PROJECT) {
                return false;
            }
            // Normalised before queueing, so what waits in memory is already bounded
            const event = normalizeEvent(raw);
            queued++;
            perProject.set(project.id, waiting + 1);
            tail = tail
                .then(() => process(project, event))
                .catch((e) => log.error("errors", `Cannot store event: ${e.message}`))
                .finally(() => {
                    queued--;
                    perProject.set(project.id, perProject.get(project.id) - 1);
                });
            return true;
        },
        drain: () => tail,
    };
}

module.exports = {
    createIngest,
};
