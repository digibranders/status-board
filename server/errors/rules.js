const { R } = require("redbean-node");

const TRIGGERS = ["new", "regressed", "escalating"];
const ACTIONS = ["notify", "ignore"];
const LEVELS = ["fatal", "error", "warning", "info", "debug"];
const MAX_RULES = 20;

/**
 * @param {object} input Rule from the browser
 * @returns {object} Clean rule
 * @throws {Error} When a part is missing or unknown
 */
function normalizeRule(input) {
    const name = String(input?.name ?? "").trim();
    if (!name || name.length > 100) {
        throw new Error("A rule needs a name of 1 to 100 characters");
    }
    const triggers = (Array.isArray(input.triggers) ? input.triggers : []).filter((item) => TRIGGERS.includes(item));
    if (triggers.length === 0) {
        throw new Error("Choose when the rule applies");
    }
    if (!ACTIONS.includes(input.action)) {
        throw new Error("Choose what the rule does");
    }
    const notificationIds = (Array.isArray(input.notificationIds) ? input.notificationIds : [])
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0);
    if (input.action === "notify" && notificationIds.length === 0) {
        throw new Error("Choose at least one channel");
    }
    return {
        name,
        triggers,
        levels: (Array.isArray(input.levels) ? input.levels : []).filter((item) => LEVELS.includes(item)),
        environment: String(input.environment ?? "").trim().slice(0, 100),
        text: String(input.text ?? "").trim().slice(0, 200),
        action: input.action,
        notificationIds: input.action === "notify" ? notificationIds : [],
    };
}

/**
 * @param {object} rule Clean rule
 * @param {{change: string, title: string, culprit: string}} issue Issue
 * @param {object} event Normalised event
 * @returns {boolean} True when every condition of the rule holds
 */
function matches(rule, issue, event) {
    // An ignored issue that comes back counts as returning
    const change = issue.change === "woken" ? "regressed" : issue.change;
    return (
        rule.triggers.includes(change) &&
        (rule.levels.length === 0 || rule.levels.includes(event.level)) &&
        (!rule.environment || rule.environment.toLowerCase() === event.environment.toLowerCase()) &&
        (!rule.text || `${issue.title} ${issue.culprit}`.toLowerCase().includes(rule.text.toLowerCase()))
    );
}

/**
 * @param {object} row error_rule row
 * @returns {object} Rule
 */
const parseRule = (row) => ({ id: row.id, ...JSON.parse(row.definition), name: row.name });

/**
 * What the rules of a project say about an issue that changed. An ignore rule beats every other.
 * @param {number} projectId Project
 * @param {object} issue Issue with its change
 * @param {object} event Normalised event
 * @returns {Promise<{ignore: boolean, channels: ?number[]}>} Null channels means no rule applies
 */
async function applyRules(projectId, issue, event) {
    const rules = (await R.knex("error_rule").where({ project_id: projectId }).orderBy("id")).map(parseRule);
    const hits = rules.filter((rule) => matches(rule, issue, event));
    if (hits.some((rule) => rule.action === "ignore")) {
        return { ignore: true, channels: null };
    }
    return { ignore: false, channels: hits.length > 0 ? [...new Set(hits.flatMap((rule) => rule.notificationIds))] : null };
}

/**
 * @param {string} userId Owner
 * @param {number} projectId Project
 * @returns {Promise<void>}
 * @throws {Error} When the project is not the user's
 */
async function requireOwner(userId, projectId) {
    const where = { id: Number(projectId) || 0, user_id: userId };
    if (!(await R.knex("error_project").where(where).first("id"))) {
        throw new Error("Project not found");
    }
}

/**
 * @param {string} userId Owner
 * @param {number} projectId Project
 * @returns {Promise<object[]>} Rules in the order they were made
 */
async function listRules(userId, projectId) {
    await requireOwner(userId, projectId);
    return (await R.knex("error_rule").where({ project_id: projectId }).orderBy("id")).map(parseRule);
}

/**
 * @param {string} userId Owner
 * @param {number} projectId Project
 * @param {object} input Rule, with an id to change an existing one
 * @returns {Promise<void>}
 */
async function saveRule(userId, projectId, input) {
    await requireOwner(userId, projectId);
    const { name, ...rest } = normalizeRule(input);
    const owned = await R.knex("notification").where({ user_id: userId }).whereIn("id", rest.notificationIds).select("id");
    if (owned.length !== new Set(rest.notificationIds).size) {
        throw new Error("A chosen channel does not exist");
    }
    const row = { name, definition: JSON.stringify(rest) };
    if (input.id) {
        const changed = await R.knex("error_rule").where({ id: Number(input.id) || 0, project_id: projectId }).update(row);
        if (!changed) {
            throw new Error("Rule not found");
        }
        return;
    }
    const [{ total }] = await R.knex("error_rule").where({ project_id: projectId }).count({ total: "*" });
    if (Number(total) >= MAX_RULES) {
        throw new Error(`A project can have ${MAX_RULES} rules`);
    }
    await R.knex("error_rule").insert({ ...row, project_id: projectId });
}

/**
 * @param {string} userId Owner
 * @param {number} projectId Project
 * @param {number} ruleId Rule
 * @returns {Promise<void>}
 */
async function deleteRule(userId, projectId, ruleId) {
    await requireOwner(userId, projectId);
    await R.knex("error_rule").where({ id: Number(ruleId) || 0, project_id: projectId }).delete();
}

module.exports = { applyRules, deleteRule, listRules, matches, normalizeRule, saveRule };
