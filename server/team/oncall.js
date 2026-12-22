const { log } = require("../../src/util");
const { normalizeOnCall, onCallAt } = require("../../src/util-oncall");
const { Settings } = require("../settings");
const { accessOf } = require("./access");
const { listTeam } = require("./members");

const SETTING_KEY = "onCall";

/**
 * @param {string} ownerId Owner
 * @returns {Promise<{rota: import("../../src/util-oncall").Rota, people: {id: string, name: string}[]}>} Rota, and who can be on it
 */
async function getOnCall(ownerId) {
    const people = (await listTeam(ownerId)).filter(({ role }) => role !== "viewer").map(({ id, name }) => ({ id, name }));
    const rota = normalizeOnCall(await Settings.get(SETTING_KEY));
    const here = (id) => people.some((person) => person.id === id);
    return {
        people,
        rota: {
            ...rota,
            members: rota.members.filter(here),
            covers: rota.covers.filter(({ accountId }) => here(accountId)),
        },
    };
}

/**
 * @param {string} ownerId Owner
 * @param {unknown} input Rota from the browser
 * @returns {Promise<void>}
 * @throws {Error} When someone on it cannot get alerts
 */
async function saveOnCall(ownerId, input) {
    const rota = normalizeOnCall(input);
    const { people } = await getOnCall(ownerId);
    for (const id of [...rota.members, ...rota.covers.map(({ accountId }) => accountId)]) {
        if (!people.some((person) => person.id === id)) {
            throw new Error("Only people who may react to alerts can be on call");
        }
    }
    await Settings.set(SETTING_KEY, rota, "general");
}

/**
 * Decide whose phones an alert goes to.
 * @param {string} ownerId Owner of the monitor
 * @param {number} startedAt When the problem started, milliseconds
 * @param {number} now Current time, milliseconds
 * @returns {Promise<?string>} Account on call, or null for everyone. Never throws, as an alert must always go out.
 */
async function phonesOf(ownerId, startedAt, now = Date.now()) {
    try {
        const rota = normalizeOnCall(await Settings.get(SETTING_KEY));
        if (now - startedAt >= rota.everyoneAfterMinutes * 60 * 1000) {
            return null;
        }
        // Who had the turn when it started keeps the alert, so a change of turn does not leave it with nobody
        const accountId = onCallAt(rota, startedAt);
        return accountId && (await accessOf(accountId))?.ownerId === ownerId ? accountId : null;
    } catch (e) {
        log.error("oncall", `Cannot read the rota, alerting everyone: ${e.message}`);
        return null;
    }
}

module.exports = { getOnCall, phonesOf, saveOnCall };
