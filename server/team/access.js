const { R } = require("redbean-node");
const { Settings } = require("../settings");
const { buildBrands, normalizeBrandConfig } = require("../../src/util-brands");
const { buildAllProjects } = require("../../src/util-projects");

const ROLES = ["admin", "member", "viewer", "notify"];
const SCOPE_SECONDS = 60;

/**
 * @typedef {object} Scope What a person limited to some brands may see
 * @property {Set<number>} monitorIds Monitors
 * @property {Set<number>} errorProjectIds Error projects
 * @property {Record<string, string>} assignments Brand of each item, for the Projects screens
 */

/**
 * @typedef {object} Access
 * @property {string} accountId Who it is
 * @property {string} ownerId Whose monitors they work on
 * @property {"admin"|"member"|"viewer"|"notify"} role What they may do
 * @property {?string[]} brands Brands they are limited to, null for everything
 * @property {?Scope} scope What those brands contain, null for everything
 */

/** @type {Map<string, {at: number, scope: Scope}>} */
const scopes = new Map();

/**
 * Group everything into brands, as the Projects page does.
 * @param {string} ownerId Owner
 * @returns {Promise<{brands: object[], monitors: object[]}>} Brands and all monitors
 */
async function loadBrands(ownerId) {
    const [monitors, servers, serverProjects, errorProjects, pages, config] = await Promise.all([
        R.knex("monitor").where({ user_id: ownerId }).select("id", "name", "url", "type", "parent", "active"),
        R.knex("server").where({ user_id: ownerId }).select("id", "name"),
        R.knex("server_project as p")
            .join("server as s", "s.id", "p.server_id")
            .where("s.user_id", ownerId)
            .select("p.id", "p.name", "p.server_id", "p.monitor_id"),
        R.knex("error_project").where({ user_id: ownerId }).select("id", "name"),
        R.knex("status_page").select("id", "slug", "title"),
        Settings.get("projectBrands"),
    ]);
    const { projects } = buildAllProjects({
        fleetServers: servers.map((server) => ({
            ...server,
            projects: serverProjects
                .filter((project) => project.server_id === server.id)
                .map((project) => ({ id: project.id, name: project.name, monitorId: project.monitor_id })),
        })),
        errorProjects,
        monitorList: Object.fromEntries(monitors.map((monitor) => [monitor.id, monitor])),
        statusPageList: Object.fromEntries(pages.map((page) => [page.id, page])),
    });
    return { brands: buildBrands(projects, normalizeBrandConfig(config)).brands, monitors };
}

/**
 * @param {string} ownerId Owner
 * @returns {Promise<string[]>} Names of the brands someone can be limited to
 */
async function listBrandNames(ownerId) {
    return (await loadBrands(ownerId)).brands.map(({ name }) => name).sort();
}

/**
 * @param {string} ownerId Owner
 * @param {string[]} names Brand names
 * @returns {Promise<Scope>} What the brands contain, kept for a minute
 */
async function loadScope(ownerId, names) {
    const key = JSON.stringify([ownerId, names]);
    const known = scopes.get(key);
    if (known && Date.now() - known.at < SCOPE_SECONDS * 1000) {
        return known.scope;
    }
    const { brands, monitors } = await loadBrands(ownerId);
    const scope = { monitorIds: new Set(), errorProjectIds: new Set(), assignments: {} };
    for (const brand of brands.filter(({ name }) => names.includes(name))) {
        for (const item of brand.items) {
            scope.assignments[item.key] = brand.name;
            if (item.kind === "errors") {
                scope.errorProjectIds.add(item.id);
            } else if (item.kind === "uptime") {
                scope.monitorIds.add(item.id);
            } else if (item.kind === "server" && item.monitorId) {
                scope.monitorIds.add(item.monitorId);
            }
        }
    }
    // Monitors inside a group belong to the brand of the group
    for (let added = true; added; ) {
        added = false;
        for (const { id, parent } of monitors) {
            if (parent && scope.monitorIds.has(parent) && !scope.monitorIds.has(id)) {
                scope.monitorIds.add(id);
                added = true;
            }
        }
    }
    scopes.set(key, { at: Date.now(), scope });
    return scope;
}

/**
 * Decide what a signed-in account may do.
 * @param {{id: string, role: ?string}} user better-auth user
 * @returns {Promise<?Access>} Access, null for an account that was removed from the team
 */
async function resolveAccess(user) {
    const row = await R.knex("team_member").where({ user_id: user.id }).first();
    if (!row) {
        // Accounts of the team are made with this role, so one without a row has lost its place
        return user.role === "user"
            ? null
            : { accountId: user.id, ownerId: user.id, role: "admin", brands: null, scope: null };
    }
    const brands = row.role === "admin" || !row.brands ? null : JSON.parse(row.brands);
    return {
        accountId: user.id,
        ownerId: row.owner_id,
        role: ROLES.includes(row.role) ? row.role : "notify",
        brands,
        scope: brands && (await loadScope(row.owner_id, brands)),
    };
}

/**
 * @param {string} accountId Account
 * @returns {Promise<?Access>} Access, null for an account that was removed
 */
async function accessOf(accountId) {
    const user = await R.knex("better_auth_user").where({ id: accountId }).first("id", "role");
    return resolveAccess(user ?? { id: accountId, role: null });
}

/**
 * The account behind an API or MCP request. Those can change everything, so only admins get in.
 * @param {string} accountId Account of the session, key or token
 * @returns {Promise<?string>} Owner to work as, or null
 */
async function adminOwnerOf(accountId) {
    const access = await accessOf(accountId);
    return access?.role === "admin" ? access.ownerId : null;
}

/**
 * @param {?Scope} scope Scope of a person
 * @param {number|string} monitorId Monitor
 * @returns {boolean} Whether they may see it
 */
function seesMonitor(scope, monitorId) {
    return !scope || scope.monitorIds.has(Number(monitorId));
}

/**
 * Forget what brands contain, after someone changed them.
 * @returns {void}
 */
function forgetScopes() {
    scopes.clear();
}

module.exports = {
    ROLES,
    accessOf,
    adminOwnerOf,
    forgetScopes,
    listBrandNames,
    loadScope,
    resolveAccess,
    seesMonitor,
};
