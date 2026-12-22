const { R } = require("redbean-node");
const Monitor = require("../model/monitor");
const { generateToken, hashToken } = require("./token");

/**
 * Parse a JSON text column safely.
 * @param {?string} raw JSON string
 * @param {any} fallback Fallback value when empty or invalid
 * @returns {any} Parsed value
 */
function parseJson(raw, fallback) {
    if (!raw) {
        return fallback;
    }
    try {
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

/**
 * Validate and normalize a server name.
 * @param {unknown} rawName Input name
 * @returns {string} Trimmed valid name
 * @throws {Error} When name is empty or exceeds 100 characters
 */
function normalizeName(rawName) {
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!name || name.length > 100) {
        throw new Error("Server name is required, at most 100 characters");
    }
    return name;
}

/**
 * Load a server row owned by userId or throw.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @returns {Promise<object>} Server database row
 * @throws {Error} When server is not found
 */
async function requireServer(userId, serverId) {
    const id = Number(serverId) || 0;
    const row = await R.knex("server").where({ id, user_id: userId }).first();
    if (!row) {
        throw new Error("Server not found");
    }
    return row;
}

/**
 * Convert a server database row to a safe public object without token_hash.
 * @param {object} row Server database row
 * @returns {object} Public server summary
 */
function publicServer(row) {
    return {
        id: row.id,
        name: row.name,
        monitorId: row.monitor_id ?? null,
        agentVersion: row.agent_version || "",
        facts: parseJson(row.facts, null),
        software: parseJson(row.software, []),
        snapshot: parseJson(row.snapshot, []),
        lastSeen: row.last_seen ?? null,
        lastSeq: Number(row.last_seq ?? 0),
        createdDate: row.created_date ?? null,
    };
}

/**
 * Create a new server and return its public representation and one-time raw token.
 * @param {string} userId Owner user ID
 * @param {{name: string, runner?: boolean}} input Server creation options
 * @param {object} hooks Lifecycle hooks
 * @param {(userId: string, monitorId: number) => Promise<void>} hooks.startMonitor Start hook
 * @returns {Promise<{server: object, token: string}>} Created server and raw token
 */
async function createServer(userId, input, hooks = {}) {
    const name = normalizeName(input?.name);
    const token = generateToken();

    const bean = R.dispense("monitor");
    bean.name = name;
    bean.type = "server-agent";
    bean.interval = 60;
    bean.user_id = userId;
    bean.active = 1;
    bean.validate();
    await R.store(bean);

    let id;
    try {
        [id] = await R.knex("server").insert({
            user_id: userId,
            name,
            token_hash: hashToken(token),
            monitor_id: bean.id,
            ...(input?.runner === true ? { runner_name: "", runner_labels: "self-hosted,linux,x64" } : {}),
        });
    } catch (err) {
        await R.knex("monitor").where({ id: bean.id }).del();
        throw err;
    }
    if (typeof hooks?.startMonitor === "function") {
        await hooks.startMonitor(userId, bean.id);
    }

    const row = await requireServer(userId, id);
    return {
        server: publicServer(row),
        token,
    };
}

/**
 * List all servers belonging to a user, ordered by name.
 * @param {string} userId Owner user ID
 * @returns {Promise<object[]>} Public server objects
 */
async function listServers(userId) {
    const rows = await R.knex("server").where({ user_id: userId }).orderBy("name");
    return rows.map(publicServer);
}

/**
 * Get a single server owned by userId.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @returns {Promise<object>} Public server object
 */
async function getServer(userId, serverId) {
    return publicServer(await requireServer(userId, serverId));
}

/**
 * Rename a server owned by userId.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {string} name New server name
 * @returns {Promise<object>} Updated public server object
 */
async function renameServer(userId, serverId, name) {
    const row = await requireServer(userId, serverId);
    const clean = normalizeName(name);
    await R.knex("server").where({ id: row.id, user_id: userId }).update({ name: clean });
    if (row.monitor_id) {
        await R.knex("monitor").where({ id: row.monitor_id, user_id: userId }).update({ name: clean });
    }
    return publicServer(await requireServer(userId, row.id));
}

/**
 * Rotate a server's ingest token, invalidating the previous token.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @returns {Promise<string>} New one-time raw token
 */
async function rotateToken(userId, serverId) {
    const row = await requireServer(userId, serverId);
    const token = generateToken();
    await R.knex("server").where({ id: row.id, user_id: userId }).update({
        token_hash: hashToken(token),
    });
    return token;
}

/**
 * Delete a server owned by userId and its linked monitors.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @returns {Promise<void>}
 */
async function deleteServer(userId, serverId) {
    const row = await requireServer(userId, serverId);
    const projectRows = await R.knex("server_project").where({ server_id: row.id }).select("monitor_id");
    await R.knex("server").where({ id: row.id, user_id: userId }).del();
    for (const proj of projectRows) {
        if (proj.monitor_id) {
            await Monitor.deleteMonitor(proj.monitor_id, userId);
        }
    }
    if (row.monitor_id) {
        await Monitor.deleteMonitor(row.monitor_id, userId);
    }
}

/**
 * Look up a server by raw bearer token via SHA-256 hash.
 * @param {unknown} token Raw token from Authorization header
 * @returns {Promise<?object>} Raw server row or null
 */
async function findByToken(token) {
    if (typeof token !== "string" || token.length === 0) {
        return null;
    }
    const row = await R.knex("server").where({ token_hash: hashToken(token) }).first();
    return row ?? null;
}

module.exports = {
    requireServer,
    publicServer,
    createServer,
    listServers,
    getServer,
    renameServer,
    rotateToken,
    deleteServer,
    findByToken,
};
