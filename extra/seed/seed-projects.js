"use strict";
/**
 * Seeds HTTP monitors and public status pages into a Status Board SQLite database.
 *
 * Idempotent: a monitor is matched by name (and updated), a status page by slug (and left alone when it exists).
 * Run it while the server is stopped. Monitors start the next time the server starts.
 *
 *   node seed-projects.js --db=/app/data/status-board.db [--dry-run] [--user=<better_auth_user id>]
 *
 * Needs the `knex` and `better-sqlite3` packages (the Status Board image has them: use NODE_PATH=/app/node_modules).
 */
const knex = require("knex");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const argValue = (name) => (args.find((a) => a.startsWith(`--${name}=`)) || "").slice(name.length + 3);
const DB_FILE = argValue("db") || "/app/data/status-board.db";

const FAST_INTERVAL_SECONDS = 120; // APIs and critical apps
const SLOW_INTERVAL_SECONDS = 300; // everything else
const RETRY_INTERVAL_SECONDS = 60;
const RETRIES = 1; // two failed checks in a row before a monitor counts as down
const TIMEOUT_SECONDS = 48; // set explicitly so a hung site cannot stall a check

/**
 * One entry per monitor: product, name, url, severity, kind (website, app, api, admin, cms) and `pub`, whether the
 * monitor is listed on public status pages. `codes` overrides the accepted status codes.
 */
const MONITORS = [
    ["Status Board", "Production", "https://statusboard.fynix.digital/api/entry-page", "critical", "app", true],

    ["Checknext", "Website", "https://checknext.io/", "critical", "website", true],
    ["Checknext", "App", "https://app.checknext.io/login", "critical", "app", true],
    ["Checknext", "API readiness", "https://app.checknext.io/api/readyz", "critical", "api", true],

    ["CleanStart", "Website", "https://www.cleanstart.com/", "critical", "website", true],
    ["CleanStart", "CMS health", "https://cms.cleanstart.com/api/health", "normal", "cms", false],
    ["CleanStart", "Events site", "https://events.cleanstart.com/", "normal", "website", true],
    ["CleanStart", "Community API", "https://community-api.cleanstart.com/", "normal", "api", true, ["200-299", "404"]],
    ["CleanStart", "Partner portal", "https://partners.cleanstart.com/api/health", "critical", "api", true],
    ["CleanStart", "Image registry site", "https://images.cleanstart.com/", "normal", "website", true],
    ["CleanStart", "Portal demo", "https://portal-demo.cleanstart.com/", "low", "app", false],

    ["Brandbasket", "Website", "https://www.brandbasket.in/", "critical", "website", true],
    ["Brandbasket", "Platform app", "https://app.brandbasket.in/login", "critical", "app", true],
    ["Brandbasket", "Platform console", "https://console.brandbasket.in/login", "normal", "admin", false],
    ["Brandbasket", "CMS", "https://cms.brandbasket.in/login", "normal", "cms", false],
    ["Brandbasket", "Customer site Gulf Crest", "https://gulfcrest.brandbasket.in/", "normal", "website", false],

    ["OyeChats", "Website", "https://www.oyechats.com/", "critical", "website", true],
    ["OyeChats", "App", "https://app.oyechats.com/", "critical", "app", true],
    ["OyeChats", "API liveness", "https://api.oyechats.com/health/live", "critical", "api", true],
    ["OyeChats", "API health", "https://api.oyechats.com/health", "normal", "api", true],
    ["OyeChats", "Admin", "https://admin.oyechats.com/", "normal", "admin", false],
    ["OyeChats", "Status page", "https://status.oyechats.com/", "normal", "website", false],

    ["Fynix", "Website", "https://www.fynix.digital/", "critical", "website", true],
    ["Fynix", "Platform app", "https://app.fynix.digital/login", "critical", "app", true],
    ["Fynix", "Platform console", "https://console.fynix.digital/login", "normal", "admin", false],
    ["Fynix", "CMS health", "https://cms.fynix.digital/api/health", "normal", "cms", false],
    ["Fynix", "Leads", "https://leads.fynix.digital/welcome", "normal", "app", false],
    ["Fynix", "Sales", "https://sales.fynix.digital/login", "normal", "app", false],
    ["Fynix", "Ironsand site", "https://ironsand.fynix.digital/", "normal", "website", false],

    ["Firstfold", "Website", "https://www.firstfold.io/", "critical", "website", true],
    ["Firstfold", "App", "https://app.firstfold.io/login", "critical", "app", true],
    ["Firstfold", "Admin", "https://admin.firstfold.io/login", "normal", "admin", false],
    ["Firstfold", "Video", "https://video.firstfold.io/", "normal", "app", false],

    ["Alsonotify", "Landing", "https://www.alsonotify.com/", "normal", "website", true],
    ["Alsonotify", "App", "https://app.alsonotify.com/", "critical", "app", true],
    ["Alsonotify", "API health", "https://api.alsonotify.com/health", "critical", "api", true],

    ["Currycook", "App", "https://currycook.com/", "critical", "app", true],
    ["Currycook", "API health", "https://api.currycook.com/api/health", "critical", "api", true],

    ["Eventus", "Security website", "https://eventussecurity.com/", "critical", "website", true],
    ["Eventus", "Partner portal", "https://eventus-partner-portal.vercel.app/", "critical", "app", true],

    ["Digibranders", "Website", "https://www.digibranders.com/", "critical", "website", true],
    ["Digibranders", "Social dashboard", "https://social.digibranders.com/", "normal", "app", false],
    ["Photonmatters", "Website", "https://www.photonmatters.com/", "normal", "website", true],
    ["GKR Hospitality", "Website", "https://www.gkrhospitality.com/", "normal", "website", true],
    ["Alfeco Foundation", "Website", "https://alfecofoundation.vercel.app/", "normal", "website", true],
].map(([product, label, url, severity, kind, pub, codes]) => ({
    product,
    label,
    name: product === label ? product : `${product} - ${label}`,
    url,
    severity,
    kind,
    pub,
    codes: codes || ["200-299"],
    interval: kind === "api" || (kind === "app" && severity === "critical") ? FAST_INTERVAL_SECONDS : SLOW_INTERVAL_SECONDS,
}));

/** Status pages: a product page lists that product's public monitors by kind, the overview lists every product. */
const PRODUCT_PAGES = [
    ["checknext", "Checknext", "Checknext"],
    ["cleanstart", "CleanStart", "CleanStart"],
    ["brandbasket", "Brandbasket", "Brandbasket"],
    ["oyechats", "OyeChats", "OyeChats"],
    ["fynix", "Fynix", "Fynix"],
    ["firstfold", "Firstfold", "Firstfold"],
    ["alsonotify", "Alsonotify", "Alsonotify"],
    ["currycook", "Currycook", "Currycook"],
    ["eventus", "Eventus", "Eventus"],
    ["photonmatters", "Photonmatters", "Photonmatters"],
    ["gkrhospitality", "GKR Hospitality", "GKR Hospitality"],
    ["alfecofoundation", "Alfeco Foundation", "Alfeco Foundation"],
    ["statusboard", "Status Board", "Status Board"],
];
const KIND_GROUPS = [
    ["website", "Websites"],
    ["app", "Apps"],
    ["api", "APIs"],
];

/**
 * Build the status pages from the monitor list.
 * @returns {{slug: string, title: string, description: string, groups: {name: string, monitors: object[]}[]}[]} One entry per page, with its groups and the monitors in each group
 */
function buildPages() {
    const pages = [];
    for (const [slug, title, product] of PRODUCT_PAGES) {
        const mine = MONITORS.filter((m) => m.product === product && m.pub);
        const groups = KIND_GROUPS.map(([kind, name]) => ({ name, monitors: mine.filter((m) => m.kind === kind) })).filter(
            (g) => g.monitors.length > 0,
        );
        pages.push({ slug, title: `${title} status`, description: `Live status of ${title} services.`, groups });
    }
    const products = [...new Set(MONITORS.filter((m) => m.pub).map((m) => m.product))];
    pages.push({
        slug: "digibranders",
        title: "Digibranders status",
        description: "Live status of every Digibranders product.",
        groups: products.map((product) => ({ name: product, monitors: MONITORS.filter((m) => m.product === product && m.pub) })),
    });
    return pages;
}

/**
 * Insert or update the monitors, then add the status pages that do not exist yet, in one transaction.
 * @returns {Promise<void>} Resolves after the summary is printed
 */
async function main() {
    const db = knex({ client: "better-sqlite3", connection: { filename: DB_FILE }, useNullAsDefault: true });
    const summary = { monitorsAdded: 0, monitorsUpdated: 0, pagesAdded: 0, pagesSkipped: [], groups: 0, links: 0 };
    try {
        const users = await db("better_auth_user").select("id", "username");
        let userId = argValue("user");
        if (!userId) {
            if (users.length !== 1) {
                throw new Error(`Expected exactly one user, found ${users.length}. Pass --user=<id>.`);
            }
            userId = users[0].id;
        } else if (!users.some((u) => u.id === userId)) {
            throw new Error(`No user with id ${userId}`);
        }

        await db.transaction(async (trx) => {
            const ids = new Map();
            for (const m of MONITORS) {
                const fields = {
                    name: m.name,
                    type: "http",
                    url: m.url,
                    method: "GET",
                    interval: m.interval,
                    retry_interval: RETRY_INTERVAL_SECONDS,
                    resend_interval: 0,
                    maxretries: RETRIES,
                    timeout: TIMEOUT_SECONDS,
                    severity: m.severity,
                    maxredirects: 10,
                    accepted_statuscodes_json: JSON.stringify(m.codes),
                    expiry_notification: 1,
                    domain_expiry_notification: 0,
                    ignore_tls: 0,
                    upside_down: 0,
                    active: 1,
                    kafka_producer_brokers: "[]",
                    kafka_producer_sasl_options: JSON.stringify({ mechanism: "None" }),
                    rabbitmq_nodes: "[]",
                    conditions: "[]",
                };
                const existing = await trx("monitor").where({ user_id: userId, name: m.name }).first("id");
                if (existing) {
                    await trx("monitor").where({ id: existing.id }).update(fields);
                    ids.set(m.name, existing.id);
                    summary.monitorsUpdated += 1;
                } else {
                    const [id] = await trx("monitor").insert({ ...fields, user_id: userId });
                    ids.set(m.name, typeof id === "object" ? id.id : id);
                    summary.monitorsAdded += 1;
                }
            }

            for (const page of buildPages()) {
                if (await trx("status_page").where({ slug: page.slug }).first("id")) {
                    summary.pagesSkipped.push(page.slug);
                    continue;
                }
                const [rawPageId] = await trx("status_page").insert({
                    slug: page.slug,
                    title: page.title,
                    description: page.description,
                    icon: "",
                    theme: "auto",
                    published: 1,
                    search_engine_index: 0,
                    auto_refresh_interval: 300,
                });
                const pageId = typeof rawPageId === "object" ? rawPageId.id : rawPageId;
                summary.pagesAdded += 1;
                let groupWeight = 1;
                for (const group of page.groups) {
                    const [rawGroupId] = await trx("group").insert({
                        name: group.name,
                        public: 1,
                        active: 1,
                        weight: groupWeight++,
                        status_page_id: pageId,
                    });
                    const groupId = typeof rawGroupId === "object" ? rawGroupId.id : rawGroupId;
                    summary.groups += 1;
                    let weight = 1;
                    for (const m of group.monitors) {
                        await trx("monitor_group").insert({ monitor_id: ids.get(m.name), group_id: groupId, weight: weight++, send_url: 0 });
                        summary.links += 1;
                    }
                }
            }

            if (DRY_RUN) {
                throw Object.assign(new Error("dry run"), { dryRun: true });
            }
        });
    } catch (error) {
        if (!error.dryRun) {
            throw error;
        }
    } finally {
        await db.destroy();
    }
    console.log(`${DRY_RUN ? "[dry run, nothing written] " : ""}${JSON.stringify(summary)}`);
}

main().catch((error) => {
    console.error(`seed failed: ${error.message}`);
    process.exit(1);
});
