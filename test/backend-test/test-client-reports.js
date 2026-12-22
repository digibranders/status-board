const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const { downtimes, outagesCsv, promiseOf, summarizeOutages } = require("../../src/util-outage-stats.js");
const { guardLogo, mayView, nextPassword, unlock } = require("../../server/status-pages/access");
const subscribers = require("../../server/status-pages/subscribers");
const { postUpdate } = require("../../server/status-pages/updates");
const { dailyUptime } = require("../../server/status-pages/daily");
const { buildReport, runBrandReports, saveBrandReport } = require("../../server/reports/brand-reports");
const { toHtml } = require("../../server/reports/mail");
const { Settings } = require("../../server/settings");
const { StatusboardServer } = require("../../server/statusboard-server");

const testDb = new TestDB("./data/test-client-reports");
const at = (text) => Date.parse(`${text}Z`);
const outage = (monitorId, startedAt, resolvedAt, ackedAt = null) => ({
    monitorId,
    monitorName: `m${monitorId}`,
    startedAt,
    resolvedAt,
    ackedAt,
});

describe("Outage numbers", () => {
    const from = at("2026-11-01T00:00:00");
    const to = at("2026-12-01T00:00:00");

    test("outages that overlap count once, and only inside the period", () => {
        const spans = downtimes(
            [
                outage(1, "2026-11-02 10:00:00", "2026-11-02 10:10:00"),
                outage(2, "2026-11-02 10:05:00", "2026-11-02 10:20:00"),
                outage(3, "2026-10-31 23:00:00", "2026-11-01 00:05:00"),
                outage(4, "2026-10-01 00:00:00", "2026-10-02 00:00:00"),
            ],
            from,
            to
        );
        assert.deepStrictEqual(
            spans.map((span) => (span.end - span.start) / 60000),
            [5, 20]
        );
    });

    test("a promise compares downtime with what the whole period allows", () => {
        const outages = [outage(1, "2026-11-02 10:00:00", "2026-11-02 10:30:00")];
        const promise = promiseOf(outages, { from, to, now: to }, 99.9);
        assert.strictEqual(Math.round(promise.budgetMs / 6000) / 10, 43.2);
        assert.strictEqual(promise.met, true);
        assert.strictEqual(promise.uptime.toFixed(3), "99.931");
        assert.strictEqual(promiseOf(outages, { from, to, now: to }, 99.99).met, false);
    });

    test("an outage that is still open counts until now", () => {
        const now = at("2026-11-02T00:00:00");
        const promise = promiseOf([outage(1, "2026-11-01 12:00:00", null)], { from, to, now }, 99.9);
        assert.strictEqual(promise.uptime, 50);
    });

    test("averages ignore outages nobody acknowledged", () => {
        const summary = summarizeOutages(
            [
                outage(1, "2026-11-02 10:00:00", "2026-11-02 10:10:00", "2026-11-02 10:02:00"),
                outage(1, "2026-11-03 10:00:00", "2026-11-03 10:30:00"),
                outage(2, "2026-11-04 10:00:00", null),
            ],
            from,
            to
        );
        assert.strictEqual(summary.mtta, 2 * 60000);
        assert.strictEqual(summary.mttr, 20 * 60000);
        assert.strictEqual(summary.monitors[0].monitorId, 1);
        assert.strictEqual(summary.heatmap.flat().reduce((a, b) => a + b), 3);
        assert.strictEqual(summarizeOutages([], from, to).mttr, null);
    });

    test("a cell cannot run as a formula in a spreadsheet", () => {
        const csv = outagesCsv([{ ...outage(1, "2026-11-02 10:00:00", null), cause: '=HYPERLINK("x")' }]);
        assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
    });
});

describe("Client pages", () => {
    let pageId;
    let monitorId;

    before(async () => {
        await testDb.create();
        StatusboardServer.getInstance();
        await Settings.set("primaryBaseURL", "https://status.example.com/");
        const now = new Date().toISOString();
        for (const id of ["user-a", "user-b"]) {
            await R.knex("better_auth_user").insert({
                id,
                name: id,
                email: `${id}@noreply.statusboard.internal`,
                emailVerified: false,
                createdAt: now,
                updatedAt: now,
            });
        }
        [monitorId] = await R.knex("monitor").insert({ name: "Shop", user_id: "user-a", type: "http" });
        [pageId] = await R.knex("status_page").insert({ slug: "shop", title: "Shop", icon: "", theme: "auto" });
    });

    after(async () => {
        Settings.stopCacheCleaner();
        await testDb.destroy();
    });

    beforeEach(async () => {
        await R.knex("status_page_subscriber").delete();
        await R.knex("outage").delete();
        await R.knex("stat_daily").delete();
        await R.knex("brand_report").delete();
        await R.knex("status_page").where({ id: pageId }).update({ password: null, allow_subscribe: true });
    });

    const page = () => R.knex("status_page").where({ id: pageId }).first();

    test("a password opens the page and a new one closes it again", async () => {
        const setPassword = async (password) =>
            R.knex("status_page")
                .where({ id: pageId })
                .update({ password: await nextPassword(null, { hasPassword: true, password }) });
        await setPassword("first-secret");
        assert.strictEqual(await mayView(await page(), undefined), false);
        assert.strictEqual(await mayView(await page(), `statusboard_page_${pageId}=guess`), false);
        assert.strictEqual(await unlock("shop", "wrong"), null);
        assert.strictEqual(await unlock("shop", undefined), null);
        const cookie = await unlock("shop", "first-secret");
        const header = `other=1; ${cookie.name}=${cookie.value}`;
        assert.strictEqual(await mayView(await page(), header), true);
        await setPassword("second-secret");
        assert.strictEqual(await mayView(await page(), header), false);
    });

    test("the logo of a closed page is closed too", async () => {
        await R.knex("status_page").where({ id: pageId }).update({ password: "hash" });
        const ask = (path) =>
            new Promise((resolve) => {
                guardLogo({ path, headers: {} }, { sendStatus: resolve }, () => resolve("open"));
            });
        assert.strictEqual(await ask(`/logo${pageId}.png`), 401);
        assert.strictEqual(await ask(`/%6Cogo${pageId}.png`), 401);
        assert.strictEqual(await ask("/other.png"), "open");
    });

    test("saving the form keeps, replaces or removes the password", async () => {
        assert.strictEqual(await nextPassword("old", {}), "old");
        assert.strictEqual(await nextPassword("old", { hasPassword: true, password: "" }), "old");
        assert.strictEqual(await nextPassword("old", { hasPassword: false }), null);
        await assert.rejects(nextPassword(null, { hasPassword: true }), /Enter a password/);
        await assert.rejects(nextPassword(null, { hasPassword: true, password: "abc" }), /at least 6/);
    });

    test("only people who confirmed get updates, once, until they leave", async () => {
        const sent = [];
        const send = async (mail) => sent.push(mail);
        await assert.rejects(subscribers.subscribe(await page(), "a@b.c, d@e.f", send), /valid email/);
        await subscribers.subscribe(await page(), " Client@Example.com ", send);
        await subscribers.subscribe(await page(), "client@example.com", send);
        assert.strictEqual(sent.length, 1, "asking again within the hour sends nothing");
        assert.strictEqual(await subscribers.notifySubscribers(pageId, "Down", "text", send), 0);

        const token = /confirm\/(\w+)/.exec(sent[0].text)[1];
        await subscribers.confirmSubscriber(token);
        assert.strictEqual(await subscribers.notifySubscribers(pageId, "Down", "text", send), 1);
        assert.strictEqual(sent[1].unsubscribeUrl, `https://status.example.com/status-subscription/unsubscribe/${token}`);

        await subscribers.unsubscribe(token);
        assert.strictEqual(await subscribers.notifySubscribers(pageId, "Down", "text", send), 0);
    });

    test("text in an email cannot add markup", () => {
        assert.strictEqual(
            toHtml("<b>x</b> https://a.b/c"),
            '&#60;b&#62;x&#60;/b&#62; <a href="https://a.b/c">https://a.b/c</a>'
        );
    });

    test("an incident grows as a thread and the last update closes it", async () => {
        const [id] = await R.knex("incident").insert({ title: "Slow", content: "Looking", status_page_id: pageId });
        await postUpdate(pageId, id, { state: "identified", body: "Found it" });
        const done = await postUpdate(pageId, id, { state: "resolved", body: "Fixed" });
        assert.deepStrictEqual(
            done.updates.map((update) => update.state),
            ["identified", "resolved"]
        );
        assert.strictEqual(done.active, false);
        await assert.rejects(postUpdate(pageId, id, { state: "nonsense", body: "x" }), /state must be/);
        await assert.rejects(postUpdate(pageId + 1, id, { state: "identified", body: "x" }), /not found/);
    });

    test("daily bars leave days without checks empty", async () => {
        const now = at("2026-12-20T12:00:00");
        const today = at("2026-12-20T00:00:00") / 1000;
        await R.knex("stat_daily").insert([
            { monitor_id: monitorId, timestamp: today, ping: 1, up: 3, down: 1 },
            { monitor_id: monitorId, timestamp: today - 200 * 86400, ping: 1, up: 1, down: 0 },
        ]);
        const days = (await dailyUptime([monitorId], now))[monitorId];
        assert.strictEqual(days.length, 90);
        assert.strictEqual(days[89], 0.75);
        assert.strictEqual(days.filter((day) => day !== null).length, 1);
    });

    /**
     * @param {object} extra Other fields of the form
     * @returns {Promise<object>} Saved row
     */
    async function brandReport(extra = {}) {
        await saveBrandReport("user-a", {
            brand: "Shop",
            monitorIds: [monitorId],
            errorProjectIds: [],
            target: 99.9,
            warnPercent: 50,
            emails: ["client@example.com"],
            sendMonthly: true,
            ...extra,
        });
        return R.knex("brand_report").first();
    }

    test("a report cannot cover someone else's monitors", async () => {
        await assert.rejects(
            saveBrandReport("user-b", { brand: "Shop", monitorIds: [monitorId], target: 99.9, warnPercent: 50 }),
            /no monitors/
        );
        await assert.rejects(brandReport({ target: 100 }), /target must be/);
    });

    test("a report hides addresses and covers the month in the local time zone", async () => {
        await R.knex("stat_daily").insert({
            monitor_id: monitorId,
            timestamp: at("2026-10-01T00:00:00") / 1000,
            ping: 1,
            up: 1,
            down: 0,
        });
        // 1 November 00:10 in India, still October in UTC
        await R.knex("outage").insert({
            outage_key: "k1",
            monitor_id: monitorId,
            started_at: "2026-10-31 18:40:00",
            resolved_at: "2026-10-31 18:50:00",
            cause: "connect ECONNREFUSED 10.0.0.4:443",
        });
        const report = await buildReport(await brandReport(), "2026-11", "Asia/Kolkata", at("2026-12-20T00:00:00"));
        assert.strictEqual(report.outages.length, 1);
        assert.strictEqual(report.outages[0].cause, "connect ECONNREFUSED the server");
        assert.strictEqual(report.promise.met, true);
        assert.strictEqual(report.finished, true);
        await assert.rejects(buildReport(await brandReport(), "2027-01", "UTC", at("2026-12-20T00:00:00")), /no report/);
    });

    test("the owner is warned once a month and the report goes out once", async () => {
        const mails = [];
        const warnings = [];
        let broken = true;
        const deps = (time) => ({
            now: at(time),
            warn: async (userId, message) => warnings.push(message),
            send: async (mail) => {
                if (broken) {
                    throw new Error("401");
                }
                mails.push(mail);
            },
        });
        await R.knex("stat_daily").insert({
            monitor_id: monitorId,
            timestamp: at("2026-10-01T00:00:00") / 1000,
            ping: 1,
            up: 1,
            down: 0,
        });
        await R.knex("outage").insert({
            outage_key: "k2",
            monitor_id: monitorId,
            started_at: "2026-11-05 10:00:00",
            resolved_at: "2026-11-05 10:30:00",
            cause: "timeout",
        });
        const row = await brandReport();
        await R.knex("brand_report").where({ id: row.id }).update({ last_sent_month: "2026-10" });

        await runBrandReports("UTC", deps("2026-11-06T09:00:00"));
        await runBrandReports("UTC", deps("2026-11-06T10:00:00"));
        assert.strictEqual(warnings.length, 1);
        assert.match(warnings[0], /30 of 43 minutes/);

        await runBrandReports("UTC", deps("2026-12-01T07:00:00"));
        assert.strictEqual(mails.length, 0, "too early");
        await runBrandReports("UTC", deps("2026-12-01T08:00:00"));
        broken = false;
        await runBrandReports("UTC", deps("2026-12-01T09:00:00"));
        await runBrandReports("UTC", deps("2026-12-01T10:00:00"));
        assert.strictEqual(mails.length, 1, "tried again after a failure, then never twice");
        assert.match(mails[0].text, /report\/\w+\?month=2026-11/);
    });
});
