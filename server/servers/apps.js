const { R } = require("redbean-node");
const { requireServer } = require("./servers");
const { validateRules } = require("./matching");
const { appScope } = require("./scope");

const MAX_NAME_LEN = 100;
const MAX_URL_LEN = 200;

/**
 * Parse JSON rules column safely.
 * @param {?string} raw JSON string
 * @returns {object[]} Parsed rule list
 */
function parseRules(raw) {
    if (!raw) {
        return [];
    }
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

/**
 * Validate and normalize an app name.
 * @param {unknown} rawName Raw name input
 * @returns {string} Trimmed valid name
 * @throws {Error} When name is missing or exceeds 100 characters
 */
function normalizeAppName(rawName) {
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!name || name.length > MAX_NAME_LEN) {
        throw new Error("App name is required, at most 100 characters");
    }
    return name;
}

/**
 * Validate and normalize an optional display-only HTTPS app URL.
 * @param {unknown} rawUrl Raw URL input
 * @returns {?string} Validated URL string or null
 * @throws {Error} When URL is malformed, exceeds 200 characters, uses non-HTTPS, or carries credentials
 */
function validateAppUrl(rawUrl) {
    if (rawUrl === null || rawUrl === undefined) {
        return null;
    }
    if (typeof rawUrl !== "string") {
        throw new Error("Invalid app URL");
    }
    const trimmed = rawUrl.trim();
    if (!trimmed) {
        return null;
    }
    if (trimmed.length > MAX_URL_LEN) {
        throw new Error("App URL must be at most 200 characters");
    }
    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        throw new Error("Invalid app URL");
    }
    if (parsed.protocol !== "https:") {
        throw new Error("App URL must use https");
    }
    if (parsed.username || parsed.password) {
        throw new Error("App URL must not include credentials");
    }
    return trimmed;
}

/**
 * Ensure the given project exists under the verified server.
 * @param {number} serverId Server ID
 * @param {number} projectId Project ID
 * @returns {Promise<object>} Project database row
 * @throws {Error} When project does not exist on that server
 */
async function requireProject(serverId, projectId) {
    const id = Number(projectId) || 0;
    const proj = await R.knex("server_project").where({ id, server_id: serverId }).first();
    if (!proj) {
        throw new Error("Project not found");
    }
    return proj;
}

/**
 * Format a server_app database row for callers.
 * @param {object} row Database row
 * @returns {object} Public app object
 */
function publicApp(row) {
    return {
        id: row.id,
        serverId: row.server_id,
        projectId: row.project_id,
        name: row.name,
        url: row.url ?? null,
        rules: parseRules(row.rules),
        priority: row.priority,
        createdDate: row.created_date,
    };
}

/**
 * List all apps for a project on a user's server.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {number} projectId Project ID
 * @returns {Promise<object[]>} Ordered app list
 */
async function listApps(userId, serverId, projectId) {
    const server = await requireServer(userId, serverId);
    const proj = await requireProject(server.id, projectId);
    const rows = await R.knex("server_app")
        .where({ server_id: server.id, project_id: proj.id })
        .orderBy("priority", "asc")
        .orderBy("id", "asc");
    return rows.map(publicApp);
}

/**
 * Create or update an app inside a server project.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {number} projectId Project ID
 * @param {object} input App fields (id optional for create)
 * @returns {Promise<object>} Saved app
 */
async function saveApp(userId, serverId, projectId, input) {
    const server = await requireServer(userId, serverId);
    const proj = await requireProject(server.id, projectId);
    const name = normalizeAppName(input?.name);
    const rules = validateRules(input?.rules);

    if (input?.id) {
        const appId = Number(input.id) || 0;
        const existing = await R.knex("server_app")
            .where({ id: appId, server_id: server.id, project_id: proj.id })
            .first();
        if (!existing) {
            throw new Error("App not found");
        }
        const url = input.url === undefined ? (existing.url ?? null) : validateAppUrl(input.url);
        await R.knex("server_app")
            .where({ id: existing.id, project_id: proj.id })
            .update({
                name,
                url,
                rules: JSON.stringify(rules),
            });
        const updated = await R.knex("server_app").where({ id: existing.id }).first();
        return publicApp(updated);
    }

    const url = validateAppUrl(input?.url);
    const maxRow = await R.knex("server_app")
        .where({ project_id: proj.id })
        .max("priority as maxP")
        .first();
    const priority = (Number(maxRow?.maxP) || 0) + 1;

    const inserted = await R.knex("server_app").insert({
        server_id: server.id,
        project_id: proj.id,
        name,
        url,
        rules: JSON.stringify(rules),
        priority,
    });
    const id = Array.isArray(inserted) ? inserted[0] : inserted;
    const row = await R.knex("server_app").where({ id }).first();
    return publicApp(row);
}

/**
 * Delete an app and purge its historical server_metric rows in the same transaction.
 * Rejects deleting the last app if the project's own rules are empty.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {number} projectId Project ID
 * @param {number} appId App ID
 * @returns {Promise<void>}
 */
async function deleteApp(userId, serverId, projectId, appId) {
    const server = await requireServer(userId, serverId);
    const proj = await requireProject(server.id, projectId);
    const id = Number(appId) || 0;
    const existing = await R.knex("server_app")
        .where({ id, server_id: server.id, project_id: proj.id })
        .first();
    if (!existing) {
        throw new Error("App not found");
    }

    const projRules = parseRules(proj.rules);
    if (projRules.length === 0) {
        const countRow = await R.knex("server_app").where({ project_id: proj.id }).count({ total: "*" }).first();
        if (Number(countRow?.total || 0) <= 1) {
            throw new Error("Add rules to the project first");
        }
    }

    await R.knex.transaction(async (trx) => {
        await trx("server_metric")
            .where({ server_id: server.id, scope: appScope(existing.id) })
            .del();
        await trx("server_app")
            .where({ id: existing.id, project_id: proj.id })
            .del();
    });
}

/**
 * Reorder apps inside a project according to an ordered array of app IDs.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {number} projectId Project ID
 * @param {number[]} ids App IDs in desired priority order
 * @returns {Promise<void>}
 */
async function reorderApps(userId, serverId, projectId, ids) {
    const server = await requireServer(userId, serverId);
    const proj = await requireProject(server.id, projectId);
    if (!Array.isArray(ids)) {
        throw new Error("App IDs must be an array");
    }
    await R.knex.transaction(async (trx) => {
        const rows = await trx("server_app").where({ project_id: proj.id, server_id: server.id }).select("id");
        const validIds = new Set(rows.map((r) => r.id));
        let priority = 1;
        const seen = new Set();
        for (const rawId of ids) {
            const id = Number(rawId);
            if (validIds.has(id) && !seen.has(id)) {
                seen.add(id);
                await trx("server_app").where({ id, project_id: proj.id }).update({ priority });
                priority++;
            }
        }
        for (const id of validIds) {
            if (!seen.has(id)) {
                await trx("server_app").where({ id, project_id: proj.id }).update({ priority });
                priority++;
            }
        }
    });
}

module.exports = {
    listApps,
    saveApp,
    deleteApp,
    reorderApps,
    parseRules,
    validateAppUrl,
};
