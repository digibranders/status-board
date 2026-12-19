const { R } = require("redbean-node");
const Monitor = require("../model/monitor");
const { requireServer } = require("./servers");
const { validateRules } = require("./matching");
const { validateIconUrl } = require("./icon");
const { appScope } = require("./scope");

/**
 * Parse JSON rules column safely.
 * @param {?string} raw JSON text
 * @returns {object[]} Parsed rules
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
 * Validate and normalize a project name.
 * @param {unknown} rawName Input name
 * @returns {string} Trimmed valid name
 * @throws {Error} When name is empty or exceeds 100 characters
 */
function normalizeProjectName(rawName) {
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!name || name.length > 100) {
        throw new Error("Project name is required, at most 100 characters");
    }
    return name;
}

/**
 * Format a server_project row for callers.
 * @param {object} row Database row
 * @returns {object} Public project object
 */
function publicProject(row) {
    return {
        id: row.id,
        serverId: row.server_id,
        name: row.name,
        rules: parseRules(row.rules),
        priority: Number(row.priority ?? 0),
        monitorId: row.monitor_id ?? null,
        errorProjectId: row.error_project_id ?? null,
        iconUrl: row.icon_url ?? null,
        createdDate: row.created_date ?? null,
    };
}

/**
 * Verify optional errorProjectId belongs to userId.
 * @param {string} userId Owner user ID
 * @param {unknown} rawId Optional error project ID
 * @returns {Promise<?number>} Validated ID or null
 * @throws {Error} When error project does not belong to user
 */
async function validateErrorProjectId(userId, rawId) {
    if (rawId === null || rawId === undefined || rawId === "") {
        return null;
    }
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) {
        throw new Error("Error project not found");
    }
    const found = await R.knex("error_project").where({ id, user_id: userId }).first("id");
    if (!found) {
        throw new Error("Error project not found");
    }
    return id;
}

/**
 * Create and store a linked monitor for a server or server project.
 * @param {string} userId Owner user ID
 * @param {string} name Monitor display name
 * @param {string} type Monitor type
 * @returns {Promise<number>} Stored monitor ID
 */
async function createLinkedMonitor(userId, name, type) {
    const bean = R.dispense("monitor");
    bean.name = name;
    bean.type = type;
    bean.interval = 60;
    bean.user_id = userId;
    bean.active = 1;
    bean.validate();
    await R.store(bean);
    return bean.id;
}

/**
 * List projects on a server ordered by priority.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @returns {Promise<object[]>} Project objects
 */
async function listProjects(userId, serverId) {
    await requireServer(userId, serverId);
    const rows = await R.knex("server_project")
        .where({ server_id: Number(serverId) })
        .orderBy("priority", "asc")
        .orderBy("id", "asc");
    return rows.map(publicProject);
}

/**
 * Create a project on a server along with its linked server-project monitor.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {object} input Project fields
 * @param {string} input.name Project name
 * @param {object[]} input.rules Matching rules
 * @param {?number} input.errorProjectId Optional linked error project ID
 * @param {object} hooks Lifecycle hooks
 * @returns {Promise<object>} Created project
 */
async function createProject(userId, serverId, input, hooks = {}) {
    const server = await requireServer(userId, serverId);
    const name = normalizeProjectName(input?.name);
    const rules = validateRules(input?.rules);
    const errorProjectId = await validateErrorProjectId(userId, input?.errorProjectId);
    const iconUrl = validateIconUrl(input?.iconUrl);

    const maxRow = await R.knex("server_project").where({ server_id: server.id }).max({ maxP: "priority" }).first();
    const priority = Number(maxRow?.maxP ?? 0) + 1;

    const monitorId = await createLinkedMonitor(userId, `${server.name}: ${name}`.slice(0, 150), "server-project");

    let id;
    try {
        [id] = await R.knex("server_project").insert({
            server_id: server.id,
            name,
            rules: JSON.stringify(rules),
            priority,
            monitor_id: monitorId,
            error_project_id: errorProjectId,
            icon_url: iconUrl,
        });
    } catch (err) {
        await R.knex("monitor").where({ id: monitorId }).del();
        throw err;
    }

    if (typeof hooks?.startMonitor === "function") {
        await hooks.startMonitor(userId, monitorId);
    }

    const row = await R.knex("server_project").where({ id }).first();
    return publicProject(row);
}

/**
 * Create or update a server project.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {object} input Project fields (with optional id for update)
 * @param {object} hooks Lifecycle hooks
 * @returns {Promise<object>} Saved project
 * @throws {Error} When project or server is not found
 */
async function saveProject(userId, serverId, input, hooks = {}) {
    if (!input?.id) {
        return createProject(userId, serverId, input, hooks);
    }
    const server = await requireServer(userId, serverId);
    const projId = Number(input.id) || 0;
    const existing = await R.knex("server_project").where({ id: projId, server_id: server.id }).first();
    if (!existing) {
        throw new Error("Project not found");
    }

    const name = normalizeProjectName(input.name);
    const appCountRow = await R.knex("server_app").where({ project_id: existing.id }).count({ total: "*" }).first();
    const rules = validateRules(input.rules, { allowEmpty: Number(appCountRow?.total || 0) > 0 });
    const errorProjectId = await validateErrorProjectId(userId, input.errorProjectId);
    const iconUrl = input.iconUrl === undefined
        ? (existing.icon_url ?? null)
        : validateIconUrl(input.iconUrl);

    await R.knex("server_project")
        .where({ id: existing.id, server_id: server.id })
        .update({
            name,
            rules: JSON.stringify(rules),
            error_project_id: errorProjectId,
            icon_url: iconUrl,
        });

    if (existing.monitor_id) {
        await R.knex("monitor")
            .where({ id: existing.monitor_id, user_id: userId })
            .update({ name: `${server.name}: ${name}`.slice(0, 150) });
    }

    const updated = await R.knex("server_project").where({ id: existing.id }).first();
    return publicProject(updated);
}

/**
 * Delete a project and its linked monitor.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {number} projectId Project ID
 * @returns {Promise<void>}
 * @throws {Error} When server or project is not found
 */
async function deleteProject(userId, serverId, projectId) {
    const server = await requireServer(userId, serverId);
    const proj = await R.knex("server_project")
        .where({ id: Number(projectId) || 0, server_id: server.id })
        .first();
    if (!proj) {
        throw new Error("Project not found");
    }
    await R.knex.transaction(async (trx) => {
        const appRows = await trx("server_app")
            .where({ project_id: proj.id, server_id: server.id })
            .select("id");
        const scopes = [proj.id, ...appRows.map((a) => appScope(a.id))];
        await trx("server_metric")
            .where({ server_id: server.id })
            .whereIn("scope", scopes)
            .del();
        await trx("server_project").where({ id: proj.id, server_id: server.id }).del();
    });
    if (proj.monitor_id) {
        await Monitor.deleteMonitor(proj.monitor_id, userId);
    }
}

/**
 * Reorder projects on a server according to an ordered array of project IDs.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {number[]} ids Project IDs in desired priority order
 * @returns {Promise<void>}
 * @throws {Error} When ids is not an array
 */
async function reorderProjects(userId, serverId, ids) {
    const server = await requireServer(userId, serverId);
    if (!Array.isArray(ids)) {
        throw new Error("Project IDs must be an array");
    }
    await R.knex.transaction(async (trx) => {
        const rows = await trx("server_project").where({ server_id: server.id }).select("id");
        const validIds = new Set(rows.map((r) => r.id));
        let priority = 1;
        const seen = new Set();
        for (const rawId of ids) {
            const id = Number(rawId);
            if (validIds.has(id) && !seen.has(id)) {
                seen.add(id);
                await trx("server_project").where({ id, server_id: server.id }).update({ priority });
                priority++;
            }
        }
        for (const id of validIds) {
            if (!seen.has(id)) {
                await trx("server_project").where({ id, server_id: server.id }).update({ priority });
                priority++;
            }
        }
    });
}

/**
 * Mark a workload in the server registry as retired so its absence no longer triggers down status.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {string} key Workload key in `${kind}:${name}` form
 * @returns {Promise<void>}
 * @throws {Error} When key format is invalid
 */
async function retireWorkload(userId, serverId, key) {
    const server = await requireServer(userId, serverId);
    const str = typeof key === "string" ? key : "";
    const idx = str.indexOf(":");
    if (idx <= 0 || idx === str.length - 1) {
        throw new Error("Invalid workload key");
    }
    const kind = str.slice(0, idx);
    const name = str.slice(idx + 1);
    await R.knex("server_workload").where({ server_id: server.id, kind, name }).update({ retired: true });
}

module.exports = {
    listProjects,
    createProject,
    saveProject,
    deleteProject,
    reorderProjects,
    retireWorkload,
};
