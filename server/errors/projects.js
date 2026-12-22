const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const { R } = require("redbean-node");
const { artifactDir, chunkDir } = require("./paths");
const { series } = require("./stats");
const { PLATFORM_IDS } = require("../../src/util-error-platforms");

const ALERT_MODES = ["new", "off"];
const REPO_SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

/**
 * @param {?string} value owner/repo, or a pasted github.com URL
 * @returns {string} owner/repo, or "" when empty
 * @throws {Error} When the value is not a GitHub repository
 */
function normaliseRepo(value) {
    const text = String(value ?? "").trim();
    if (!text) {
        return "";
    }
    const path = text.replace(/^https:\/\/github\.com\//i, "").replace(/\/+$/, "").replace(/\.git$/i, "");
    const parts = path.split("/");
    if (parts.length !== 2 || !parts.every((part) => REPO_SEGMENT.test(part) && part !== "." && part !== "..")) {
        throw new Error("GitHub repository must be owner/repo");
    }
    return path;
}

/**
 * @param {string} token Upload token
 * @returns {string} Hash that is stored in place of the token
 */
function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * @param {string} name Project name
 * @returns {Promise<string>} A free slug, used by the Sentry build tools to name the project
 */
async function freeSlug(name) {
    const base =
        name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 80) || "project";
    let slug = base;
    for (let n = 2; await R.knex("error_project").where({ slug }).first("id"); n++) {
        slug = `${base}-${n}`;
    }
    return slug;
}

/**
 * @param {string} userId Owner
 * @param {number} projectId Project
 * @returns {Promise<object>} Project row
 * @throws {Error} When it does not exist or belongs to someone else
 */
async function requireProject(userId, projectId) {
    const row = await R.knex("error_project")
        .where({ id: Number(projectId) || 0, user_id: userId })
        .first();
    if (!row) {
        throw new Error("Project not found");
    }
    return row;
}

/**
 * @param {object} row Project row
 * @returns {object} Project as the web app shows it. The token hash never leaves the server.
 */
function publicProject(row) {
    return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        publicKey: row.public_key,
        hasToken: Boolean(row.token_hash),
        monitorId: row.monitor_id,
        notificationIds: JSON.parse(row.notification_ids || "[]"),
        unresolved: Number(row.unresolved ?? 0),
        platform: row.platform,
        alertMode: row.alert_mode,
        githubRepo: row.github_repo || "",
        events: Number(row.events ?? 0),
        lastSeen: row.last_seen ?? null,
    };
}

/**
 * Check the editable fields, and that the monitor and channels named belong to the user.
 * @param {string} userId Owner
 * @param {object} input Fields from the client
 * @returns {Promise<object>} Columns to store
 */
async function columnsFrom(userId, input) {
    const name = String(input?.name ?? "").trim();
    if (!name || name.length > 150) {
        throw new Error("Name is required, at most 150 characters");
    }

    const monitorId = input.monitorId ? Number(input.monitorId) : null;
    if (monitorId && !(await R.knex("monitor").where({ id: monitorId, user_id: userId }).first("id"))) {
        throw new Error("Monitor not found");
    }

    const wanted = Array.isArray(input.notificationIds) ? input.notificationIds.map(Number) : [];
    const owned = await R.knex("notification").where({ user_id: userId }).whereIn("id", wanted).select("id");

    return {
        name,
        // Only when sent: a client that does not know the field (the mobile app) must not blank it
        ...(input.githubRepo !== undefined && { github_repo: normaliseRepo(input.githubRepo) }),
        platform: PLATFORM_IDS.includes(input.platform) ? input.platform : "",
        alert_mode: ALERT_MODES.includes(input.alertMode) ? input.alertMode : "new",
        monitor_id: monitorId,
        notification_ids: JSON.stringify(owned.map((row) => row.id)),
    };
}

/**
 * @param {string} userId Owner
 * @param {?number[]} projectIds Only these projects, null for all
 * @returns {Promise<object[]>} Projects by name, with their counts and a chart of the last 24 hours
 */
async function listProjects(userId, projectIds = null) {
    const rows = await R.knex("error_project as p")
        .where("p.user_id", userId)
        .modify((query) => projectIds && query.whereIn("p.id", projectIds))
        .orderBy("p.name")
        .select(
            "p.*",
            R.knex.raw(
                "(SELECT COUNT(*) FROM error_issue i WHERE i.project_id = p.id AND i.status = 'unresolved') AS unresolved"
            ),
            R.knex.raw("(SELECT SUM(i.event_count) FROM error_issue i WHERE i.project_id = p.id) AS events"),
            R.knex.raw("(SELECT MAX(i.last_seen) FROM error_issue i WHERE i.project_id = p.id) AS last_seen")
        );
    const trends = await series(
        rows.map((row) => row.id),
        "project",
        24,
        1
    );
    return rows.map((row) => ({ ...publicProject(row), trend: trends.get(row.id) }));
}

/**
 * @param {string} userId Owner
 * @param {number} projectId Project
 * @returns {Promise<object>} One project as the list shows it
 */
async function getProject(userId, projectId) {
    const row = await requireProject(userId, projectId);
    const all = await listProjects(userId);
    return all.find((project) => project.id === row.id);
}

/**
 * @param {string} userId Owner
 * @param {object} input name, monitorId and notificationIds. Without notificationIds the default channels are used.
 * @returns {Promise<object>} New project
 */
async function createProject(userId, input) {
    let { notificationIds } = input ?? {};
    if (notificationIds === undefined) {
        const rows = await R.knex("notification").where({ user_id: userId, is_default: true }).select("id");
        notificationIds = rows.map((row) => row.id);
    }
    const columns = await columnsFrom(userId, { ...input, notificationIds });
    const [id] = await R.knex("error_project").insert({
        ...columns,
        user_id: userId,
        slug: await freeSlug(columns.name),
        public_key: crypto.randomBytes(16).toString("hex"),
    });
    return publicProject(await requireProject(userId, id));
}

/**
 * @param {string} userId Owner
 * @param {number} projectId Project
 * @param {object} input name, monitorId, notificationIds and githubRepo
 * @returns {Promise<object>} Updated project
 */
async function updateProject(userId, projectId, input) {
    const row = await requireProject(userId, projectId);
    await R.knex("error_project")
        .where({ id: row.id })
        .update(await columnsFrom(userId, input));
    return publicProject(await requireProject(userId, row.id));
}

/**
 * Make a new upload token, replacing the old one. Only its hash is stored, so it is shown this once.
 * @param {string} userId Owner
 * @param {number} projectId Project
 * @returns {Promise<string>} Token
 */
async function createUploadToken(userId, projectId) {
    const row = await requireProject(userId, projectId);
    const token = `sbt_${crypto.randomBytes(32).toString("hex")}`;
    await R.knex("error_project")
        .where({ id: row.id })
        .update({ token_hash: hashToken(token) });
    return token;
}

/**
 * Give a project a new DSN key. The old one stops working at once, for a DSN that is being misused.
 * @param {string} userId Owner
 * @param {number} projectId Project
 * @returns {Promise<void>}
 */
async function resetKey(userId, projectId) {
    const row = await requireProject(userId, projectId);
    await R.knex("error_project")
        .where({ id: row.id })
        .update({ public_key: crypto.randomBytes(16).toString("hex") });
}

/**
 * Delete a project with its issues, events and uploaded source maps.
 * @param {string} userId Owner
 * @param {number} projectId Project
 * @returns {Promise<void>}
 */
async function deleteProject(userId, projectId) {
    const row = await requireProject(userId, projectId);
    await R.knex("error_project").where({ id: row.id }).delete();
    await fs.rm(artifactDir(row.id), { recursive: true, force: true });
    await fs.rm(chunkDir(row.id), { recursive: true, force: true });
}

/**
 * @param {string} token Bearer token sent by the Sentry build tools
 * @returns {Promise<?object>} The project it belongs to
 */
async function findByToken(token) {
    return (
        (await R.knex("error_project")
            .where({ token_hash: hashToken(token) })
            .first()) ?? null
    );
}

module.exports = {
    normaliseRepo,
    requireProject,
    listProjects,
    getProject,
    createProject,
    updateProject,
    createUploadToken,
    resetKey,
    deleteProject,
    findByToken,
};
