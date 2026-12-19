"use strict";
/**
 * Idempotently apply extra/seed/server-projects.json to connected servers in the Status Board database.
 * Matches servers by name, projects by name, and apps by name. Creates missing items, fills missing icons/URLs, and never deletes.
 *
 *   node --import=tsx extra/seed/apply-server-projects.js [--data-dir=./data] [--user=<id>] [--icons=extra/seed/icons.json] [--dry-run]
 */
const fs = require("node:fs");
const path = require("node:path");
const { R } = require("redbean-node");
const servers = require("../../server/servers/servers");
const projects = require("../../server/servers/projects");
const apps = require("../../server/servers/apps");

const DEFAULT_LAYOUT_PATH = path.join(__dirname, "server-projects.json");
const DEFAULT_ICONS_PATH = path.join(__dirname, "icons.json");

/**
 * Resolve an icon URL for a project name from an optional icons list or map (case-insensitive).
 * Supports `[{ project, slug, iconUrl }]`, `{ [project]: url }`, or `{ projects: { [project]: url } }`.
 * @param {object|object[]} icons Icons JSON array or map
 * @param {string} projectName Project name
 * @returns {?string} Icon URL or null
 */
function resolveIconUrl(icons, projectName) {
    if (!icons || typeof icons !== "object" || typeof projectName !== "string") {
        return null;
    }
    const lower = projectName.trim().toLowerCase();
    if (!lower) {
        return null;
    }
    if (Array.isArray(icons)) {
        for (const entry of icons) {
            if (
                entry
                && typeof entry === "object"
                && typeof entry.project === "string"
                && entry.project.trim().toLowerCase() === lower
                && typeof entry.iconUrl === "string"
                && entry.iconUrl.trim()
            ) {
                return entry.iconUrl.trim();
            }
        }
        return null;
    }
    const source = icons.projects && typeof icons.projects === "object" ? icons.projects : icons;
    for (const [k, v] of Object.entries(source)) {
        if (k.trim().toLowerCase() === lower && typeof v === "string" && v.trim()) {
            return v.trim();
        }
    }
    return null;
}

/**
 * Load a JSON file if it exists, otherwise return fallback.
 * @param {string} filePath JSON file path
 * @param {any} fallback Fallback value when file is missing
 * @returns {any} Parsed JSON or fallback
 * @throws {Error} When an existing file cannot be read or parsed
 */
function readJsonIfExists(filePath, fallback) {
    try {
        return JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch (err) {
        if (err && err.code === "ENOENT") {
            return fallback;
        }
        throw err;
    }
}

/**
 * Idempotently apply projects and apps from the layout onto existing servers for a user.
 * Creates missing items, fills missing project icons and app URLs without overwriting existing values, and never deletes.
 * @param {object} options Apply options
 * @param {string} options.userId Target owner user ID
 * @param {object} options.layout Parsed server-projects.json layout
 * @param {object|object[]} options.icons Optional project icons array or map
 * @param {boolean} options.dryRun When true, report planned actions without writing
 * @returns {Promise<{serversMatched: number, serversSkipped: string[], projectsCreated: number, projectsUpdated: number, appsCreated: number, appsUpdated: number}>} Apply summary
 */
async function applyServerProjects({ userId, layout, icons = {}, dryRun = false }) {
    const existingServers = await servers.listServers(userId);
    const serverByName = new Map(existingServers.map((s) => [s.name, s]));
    const summary = {
        serversMatched: 0,
        serversSkipped: [],
        projectsCreated: 0,
        projectsUpdated: 0,
        appsCreated: 0,
        appsUpdated: 0,
    };

    for (const serverSpec of layout?.servers || []) {
        const srv = serverByName.get(serverSpec.name);
        if (!srv) {
            summary.serversSkipped.push(serverSpec.name);
            continue;
        }
        summary.serversMatched++;

        const existingProjects = await projects.listProjects(userId, srv.id);
        const projByName = new Map(existingProjects.map((p) => [p.name, p]));

        for (const projSpec of serverSpec.projects || []) {
            let proj = projByName.get(projSpec.name);
            const resolvedIcon = resolveIconUrl(icons, projSpec.name);
            if (!proj) {
                summary.projectsCreated++;
                if (!dryRun) {
                    proj = await projects.saveProject(userId, srv.id, {
                        name: projSpec.name,
                        rules: projSpec.rules,
                        iconUrl: resolvedIcon,
                    });
                    projByName.set(projSpec.name, proj);
                }
            } else if (!proj.iconUrl && resolvedIcon) {
                summary.projectsUpdated++;
                if (!dryRun) {
                    proj = await projects.saveProject(userId, srv.id, {
                        id: proj.id,
                        name: proj.name,
                        rules: proj.rules,
                        errorProjectId: proj.errorProjectId,
                        iconUrl: resolvedIcon,
                    });
                    projByName.set(projSpec.name, proj);
                }
            }

            if (!projSpec.apps || projSpec.apps.length === 0) {
                continue;
            }

            const existingApps = proj ? await apps.listApps(userId, srv.id, proj.id) : [];
            const appByName = new Map(existingApps.map((a) => [a.name, a]));
            for (const appSpec of projSpec.apps) {
                const existingApp = appByName.get(appSpec.name);
                if (!existingApp) {
                    summary.appsCreated++;
                    if (!dryRun && proj) {
                        const savedApp = await apps.saveApp(userId, srv.id, proj.id, {
                            name: appSpec.name,
                            url: appSpec.url ?? null,
                            rules: appSpec.rules,
                        });
                        appByName.set(appSpec.name, savedApp);
                    }
                } else if (!existingApp.url && appSpec.url) {
                    summary.appsUpdated++;
                    if (!dryRun && proj) {
                        const savedApp = await apps.saveApp(userId, srv.id, proj.id, {
                            id: existingApp.id,
                            name: existingApp.name,
                            url: appSpec.url,
                            rules: existingApp.rules,
                        });
                        appByName.set(appSpec.name, savedApp);
                    }
                }
            }
        }
    }

    return summary;
}

/**
 * CLI entrypoint.
 * @returns {Promise<void>}
 */
async function main() {
    const args = process.argv.slice(2);
    const dryRun = args.includes("--dry-run");
    const argValue = (name) => (args.find((a) => a.startsWith(`--${name}=`)) || "").slice(name.length + 3);
    const layoutPath = argValue("layout") || DEFAULT_LAYOUT_PATH;
    const dataDir = argValue("data-dir");
    if (dataDir) {
        process.env.DATA_DIR = dataDir;
    }

    require("../../server/better-auth");
    const Database = require("../../server/database");
    Database.initDataDir({});
    await Database.connect();
    await Database.patch();

    try {
        let userId = argValue("user");
        if (!userId) {
            const firstUser = await R.knex("better_auth_user").orderBy("createdAt", "asc").first("id");
            if (!firstUser) {
                throw new Error("No user found in database; pass --user=<id>");
            }
            userId = firstUser.id;
        }
        const layout = JSON.parse(fs.readFileSync(layoutPath, "utf8"));
        const iconsPath = argValue("icons") || DEFAULT_ICONS_PATH;
        const icons = readJsonIfExists(iconsPath, []);
        const summary = await applyServerProjects({ userId, layout, icons, dryRun });
        console.log(JSON.stringify({ ok: true, dryRun, ...summary }, null, 2));
    } finally {
        await Database.close();
    }
}

if (require.main === module) {
    // Exit explicitly: open handles left by the server modules keep the process alive after the database is closed
    main().then(
        () => process.exit(0),
        (err) => {
            console.error(err);
            process.exit(1);
        }
    );
}

module.exports = {
    applyServerProjects,
    resolveIconUrl,
};
