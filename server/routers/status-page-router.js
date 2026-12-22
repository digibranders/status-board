let express = require("express");
const apicache = require("../modules/apicache");
const { StatusboardServer } = require("../statusboard-server");
const StatusPage = require("../model/status_page");
const { allowAllOrigin, allowDevAllOrigin, sendHttpError } = require("../util-server");
const { R } = require("redbean-node");
const { badgeConstants, log } = require("../../src/util");
const { makeBadge } = require("badge-maker");
const { UptimeCalculator } = require("../uptime-calculator");

const { findPage, guard, guardData, unlock } = require("../status-pages/access");
const { confirmSubscriber, findSubscriber, subscribe, unsubscribe } = require("../status-pages/subscribers");
const { dailyUptime } = require("../status-pages/daily");
const { StatusboardRateLimiter } = require("../rate-limiter");

let router = express.Router();

// Shared by all visitors: both guard against guessing and against using this server to send unwanted email
const unlockLimiter = new StatusboardRateLimiter({ tokensPerInterval: 20, interval: "minute", fireImmediately: true });
const subscribeLimiter = new StatusboardRateLimiter({ tokensPerInterval: 10, interval: "minute", fireImmediately: true });

// The app itself has no data in it and shows the password form
const guardPage = guard((res) => res.status(401).send(server.indexHTML));

let cache = apicache.middleware;
const server = StatusboardServer.getInstance();

router.get("/status/:slug", guardPage, cache("5 minutes"), async (request, response) => {
    let slug = request.params.slug;
    slug = slug.toLowerCase();
    await StatusPage.handleStatusPageResponse(response, server.indexHTML, slug);
});

router.get("/status/:slug/rss", guardPage, cache("5 minutes"), async (request, response) => {
    let slug = request.params.slug;
    slug = slug.toLowerCase();
    await StatusPage.handleStatusPageRSSResponse(response, slug, request);
});

router.get("/status", guardPage, cache("5 minutes"), async (request, response) => {
    let slug = "default";
    await StatusPage.handleStatusPageResponse(response, server.indexHTML, slug);
});

router.get("/status-page", guardPage, cache("5 minutes"), async (request, response) => {
    let slug = "default";
    await StatusPage.handleStatusPageResponse(response, server.indexHTML, slug);
});

// Status page config, incident, monitor list
router.get("/api/status-page/:slug", guardData, cache("5 minutes"), async (request, response) => {
    allowDevAllOrigin(response);
    let slug = request.params.slug;
    slug = slug.toLowerCase();

    try {
        // Get Status Page
        let statusPage = await R.findOne("status_page", " slug = ? ", [slug]);

        if (!statusPage) {
            sendHttpError(response, "Status Page Not Found");
            return null;
        }

        let statusPageData = await StatusPage.getStatusPageData(statusPage);

        // Response
        response.json(statusPageData);
    } catch (error) {
        sendHttpError(response, error.message);
    }
});

// Status Page Polling Data
// Can fetch only if published
router.get("/api/status-page/heartbeat/:slug", guardData, cache("1 minutes"), async (request, response) => {
    allowDevAllOrigin(response);

    try {
        let heartbeatList = {};
        let uptimeList = {};

        let slug = request.params.slug;
        slug = slug.toLowerCase();
        let statusPageID = await StatusPage.slugToID(slug);

        let monitorIDList = await R.getCol(
            `
            SELECT monitor_group.monitor_id FROM monitor_group, \`group\`
            WHERE monitor_group.group_id = \`group\`.id
            AND public = 1
            AND \`group\`.status_page_id = ?
        `,
            [statusPageID]
        );

        for (let monitorID of monitorIDList) {
            let list = await R.getAll(
                `
                    SELECT * FROM heartbeat
                    WHERE monitor_id = ?
                    ORDER BY time DESC
                    LIMIT 100
            `,
                [monitorID]
            );

            list = R.convertToBeans("heartbeat", list);
            heartbeatList[monitorID] = list.reverse().map((row) => row.toPublicJSON());

            const uptimeCalculator = await UptimeCalculator.getUptimeCalculator(monitorID);
            uptimeList[`${monitorID}_24`] = uptimeCalculator.get24Hour().uptime;
        }

        response.json({
            heartbeatList,
            uptimeList,
            dailyList: await dailyUptime(monitorIDList),
        });
    } catch (error) {
        sendHttpError(response, error.message);
    }
});

// Status page's manifest.json
router.get("/api/status-page/:slug/manifest.json", guardData, cache("1440 minutes"), async (request, response) => {
    allowDevAllOrigin(response);
    let slug = request.params.slug;
    slug = slug.toLowerCase();

    try {
        // Get Status Page
        let statusPage = await R.findOne("status_page", " slug = ? ", [slug]);

        if (!statusPage) {
            sendHttpError(response, "Not Found");
            return;
        }

        // Response
        response.json({
            name: statusPage.title,
            start_url: "/status/" + statusPage.slug,
            display: "standalone",
            icons: [
                {
                    src: statusPage.icon,
                    sizes: "128x128",
                    type: "image/png",
                },
            ],
        });
    } catch (error) {
        sendHttpError(response, error.message);
    }
});

router.get("/api/status-page/:slug/incident-history", guardData, cache("5 minutes"), async (request, response) => {
    allowDevAllOrigin(response);

    try {
        let slug = request.params.slug;
        slug = slug.toLowerCase();
        let statusPageID = await StatusPage.slugToID(slug);

        if (!statusPageID) {
            sendHttpError(response, "Status Page Not Found");
            return;
        }

        const cursor = request.query.cursor || null;
        const result = await StatusPage.getIncidentHistory(statusPageID, cursor, true);
        response.json({
            ok: true,
            ...result,
        });
    } catch (error) {
        sendHttpError(response, error.message);
    }
});

// overall status-page status badge
router.get("/api/status-page/:slug/badge", guardData, cache("5 minutes"), async (request, response) => {
    allowDevAllOrigin(response);
    let slug = request.params.slug;
    slug = slug.toLowerCase();
    const statusPageID = await StatusPage.slugToID(slug);
    const {
        label,
        upColor = badgeConstants.defaultUpColor,
        downColor = badgeConstants.defaultDownColor,
        partialColor = "#F6BE00",
        maintenanceColor = "#808080",
        style = badgeConstants.defaultStyle,
    } = request.query;

    try {
        let monitorIDList = await R.getCol(
            `
            SELECT monitor_group.monitor_id FROM monitor_group, \`group\`
            WHERE monitor_group.group_id = \`group\`.id
            AND public = 1
            AND \`group\`.status_page_id = ?
        `,
            [statusPageID]
        );

        let hasUp = false;
        let hasDown = false;
        let hasMaintenance = false;

        for (let monitorID of monitorIDList) {
            // retrieve the latest heartbeat
            let beat = await R.getAll(
                `
                    SELECT * FROM heartbeat
                    WHERE monitor_id = ?
                    ORDER BY time DESC
                    LIMIT 1
            `,
                [monitorID]
            );

            // to be sure, when corresponding monitor not found
            if (beat.length === 0) {
                continue;
            }
            // handle status of beat
            if (beat[0].status === 3) {
                hasMaintenance = true;
            } else if (beat[0].status === 2) {
                // ignored
            } else if (beat[0].status === 1) {
                hasUp = true;
            } else {
                hasDown = true;
            }
        }

        const badgeValues = { style };

        if (!hasUp && !hasDown && !hasMaintenance) {
            // return a "N/A" badge in naColor (grey), if monitor is not public / not available / non exsitant

            badgeValues.message = "N/A";
            badgeValues.color = badgeConstants.naColor;
        } else {
            if (hasMaintenance) {
                badgeValues.label = label ? label : "";
                badgeValues.color = maintenanceColor;
                badgeValues.message = "Maintenance";
            } else if (hasUp && !hasDown) {
                badgeValues.label = label ? label : "";
                badgeValues.color = upColor;
                badgeValues.message = "Up";
            } else if (hasUp && hasDown) {
                badgeValues.label = label ? label : "";
                badgeValues.color = partialColor;
                badgeValues.message = "Degraded";
            } else {
                badgeValues.label = label ? label : "";
                badgeValues.color = downColor;
                badgeValues.message = "Down";
            }
        }

        // build the svg based on given values
        const svg = makeBadge(badgeValues);

        response.type("image/svg+xml");
        response.send(svg);
    } catch (error) {
        sendHttpError(response, error.message);
    }
});

// What the script in public/status-embed.js shows on a client's own site
router.get("/api/status-page/:slug/banner", guardData, cache("1 minutes"), async (request, response) => {
    allowAllOrigin(response);
    try {
        const page = await findPage(request.params.slug);
        if (!page) {
            sendHttpError(response, "Status Page Not Found");
            return;
        }
        const incident = await R.knex("incident")
            .where({ status_page_id: page.id, pin: true, active: true })
            .orderBy("created_date", "desc")
            .first();
        response.json({ incident: incident ? { title: incident.title, style: incident.style } : null });
    } catch (error) {
        sendHttpError(response, error.message);
    }
});

router.post("/api/status-page/:slug/unlock", async (request, response) => {
    try {
        if (!(await unlockLimiter.pass())) {
            response.status(429).json({ ok: false, msg: "Too many attempts, try again in a minute" });
            return;
        }
        const cookie = await unlock(request.params.slug, request.body?.password);
        if (!cookie) {
            response.status(401).json({ ok: false, msg: "This password is not right" });
            return;
        }
        response.cookie(cookie.name, cookie.value, {
            httpOnly: true,
            sameSite: "lax",
            secure: request.secure || request.headers["x-forwarded-proto"] === "https",
            maxAge: cookie.maxAge,
        });
        response.json({ ok: true });
    } catch (error) {
        sendHttpError(response, error.message);
    }
});

router.post("/api/status-page/:slug/subscribe", guardData, async (request, response) => {
    try {
        if (!(await subscribeLimiter.pass())) {
            response.status(429).json({ ok: false, msg: "Too many requests, try again in a minute" });
            return;
        }
        const page = await findPage(request.params.slug);
        if (!page?.allow_subscribe) {
            sendHttpError(response, "Status Page Not Found");
            return;
        }
        await subscribe(page, request.body?.email);
        response.json({ ok: true });
    } catch (error) {
        log.error("status-page", `Cannot subscribe: ${error.message}`);
        const invalid = error.message.startsWith("Enter a valid");
        response
            .status(invalid ? 400 : 503)
            .json({ ok: false, msg: invalid ? error.message : "Updates by email do not work right now" });
    }
});

const SUBSCRIPTION = {
    confirm: { act: confirmSubscriber, button: "Confirm", done: "You will get an email for every update." },
    unsubscribe: { act: unsubscribe, button: "Unsubscribe", done: "You will get no more emails." },
};

/**
 * @param {string} title Heading
 * @param {string} body HTML below it
 * @returns {string} A page that works without the app
 */
function plainPage(title, body) {
    const safe = title.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${safe}</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem}
button{font:inherit;padding:.5rem 1rem;cursor:pointer}</style></head><body><h1>${safe}</h1>${body}</body></html>`;
}

// A button instead of acting on the link itself, because mail filters open every link in an email
router.get("/status-subscription/:action(confirm|unsubscribe)/:token", async (request, response) => {
    const subscriber = await findSubscriber(request.params.token);
    if (!subscriber) {
        response.status(404).send(plainPage("This link no longer works", "<p>The address is not subscribed.</p>"));
        return;
    }
    const { button } = SUBSCRIPTION[request.params.action];
    response.send(
        plainPage(`Updates from ${subscriber.title}`, `<form method="post"><button type="submit">${button}</button></form>`)
    );
});

router.post("/status-subscription/:action(confirm|unsubscribe)/:token", async (request, response) => {
    const { act, done } = SUBSCRIPTION[request.params.action];
    await act(request.params.token);
    response.send(plainPage("Done", `<p>${done}</p>`));
});

module.exports = router;
