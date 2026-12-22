const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const express = require("express");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports,
// and the server is loaded before the monitor model, as server.js does
require("../../server/better-auth");
const { StatusboardServer } = require("../../server/statusboard-server");
const TestDB = require("../mock-testdb");
const { DOWN, UP } = require("../../src/util");
const { deadlineOf } = require("../../server/heartbeats/schedule");
const { recordCheckIn, recordReport } = require("../../server/heartbeats/record");
const { listRuns } = require("../../server/heartbeats/runs");
const { cleanOptions } = require("../../server/monitors/options");
const manage = require("../../server/monitors/manage");
const { proposeChecks } = require("../../server/monitors/propose");
const { tryMonitor } = require("../../server/monitors/trial");
const { readFeed, problemOf } = require("../../server/monitor-types/vendor");
const { runSteps } = require("../../server/monitor-types/real-browser-monitor-type");
const { listRegions, measureRegions } = require("../../server/jobs/measure-regions");
const { createV1ApiRouter } = require("../../server/routers/v1-api-router");
const { createErrorIngestRouter } = require("../../server/routers/error-ingest-router");
const { normalizeEvent } = require("../../server/errors/normalize");
const { recordEvent } = require("../../server/errors/store");
const { getOutage, listOutages } = require("../../server/outages/queries");
const { getOutageEngine } = require("../../server/outages");
const passwordHash = require("../../server/password-hash");

const testDb = new TestDB("./data/test-check-upgrades");
const io = { to: () => ({ emit() {} }), sockets: { adapter: { rooms: new Map() } } };
const T = (text) => new Date(text).getTime();

let site;
let base;

/**
 * @param {string} id User id
 * @returns {Promise<void>}
 */
async function insertUser(id) {
    const now = new Date().toISOString();
    await R.knex("better_auth_user").insert({
        id,
        name: id,
        email: `${id}@noreply.statusboard.internal`,
        emailVerified: false,
        createdAt: now,
        updatedAt: now,
    });
}

/**
 * @param {object} fields Fields to change
 * @returns {object} Monitor as the form holds it
 */
function form(fields = {}) {
    return {
        type: "http",
        name: "Trial",
        url: `${base}/data`,
        method: "GET",
        interval: 60,
        retryInterval: 60,
        maxretries: 0,
        timeout: 5,
        maxredirects: 10,
        accepted_statuscodes: ["200-299"],
        kafkaProducerBrokers: [],
        kafkaProducerSaslOptions: { mechanism: "None" },
        rabbitmqNodes: [],
        conditions: [],
        ...fields,
    };
}

const condition = (variable, operator, value, argument) => ({
    type: "expression",
    variable,
    operator,
    value,
    andOr: "and",
    ...(argument ? { argument } : {}),
});

describe("Newer checks", () => {
    before(async () => {
        await testDb.create();
        await insertUser("user-a");
        await insertUser("user-b");
        StatusboardServer.getInstance().io = io;
        const app = express();
        app.get("/data", (request, response) => {
            response.set("X-Trace-Seen", request.headers["sentry-trace"] ?? "").json({ queue: { size: 3 }, state: "ok" });
        });
        app.use(express.json());
        app.use(createV1ApiRouter());
        site = http.createServer(app);
        await new Promise((resolve) => site.listen(0, "127.0.0.1", resolve));
        base = `http://127.0.0.1:${site.address().port}`;
    });

    after(async () => {
        for (const monitor of Object.values(StatusboardServer.getInstance().monitorList)) {
            await monitor.stop();
        }
        site.close();
        await testDb.destroy();
    });

    test("a job on a schedule is late only after its run and the grace time", () => {
        const nightly = { schedule: "0 2 * * *", timezone: "Asia/Kolkata", grace: 600 };
        const lastRun = T("2026-12-20T20:35:00Z");
        assert.strictEqual(deadlineOf(nightly, 60, lastRun), T("2026-12-21T20:40:00Z"));
        // Reported a few seconds before its minute: that counts as this run, not as the one before
        assert.strictEqual(deadlineOf(nightly, 60, T("2026-12-20T20:29:58Z")), T("2026-12-21T20:40:00Z"));
        assert.strictEqual(deadlineOf({ grace: 30 }, 60, 1000), 1000 + 90 * 1000);
    });

    test("options are checked and only those of the type are kept", () => {
        assert.throws(() => cleanOptions("push", { schedule: "not a schedule" }), /Invalid schedule/);
        assert.throws(() => cleanOptions("push", { schedule: "0 0 30 2 *" }), /never runs/);
        assert.throws(() => cleanOptions("push", { grace: -1 }), /grace/);
        assert.throws(() => cleanOptions("push", { checkInSlug: "nightly" }), /error project/);
        assert.throws(() => cleanOptions("real-browser", { steps: [{ action: "run", target: "x" }] }), /step 1/);
        assert.throws(
            () => cleanOptions("real-browser", { steps: [{ action: "open", target: "file:///etc/passwd" }] }),
            /only http/
        );
        assert.deepStrictEqual(cleanOptions("http", { trace: 1, steps: [] }), { trace: true, regions: false });
        assert.strictEqual(cleanOptions("ping", { trace: true }), null);
    });

    test("a failed job opens an incident and the next good run closes it", async () => {
        const { monitor } = await manage.createMonitor("user-a", { type: "push", name: "Backup", retries: 0 });
        assert.strictEqual(monitor.pushToken.length, 32);
        const row = await R.findOne("monitor", " id = ? ", [monitor.id]);
        await recordReport(row, { state: "up", msg: "OK", ping: null }, io);
        await recordReport(row, { state: "start", msg: "", ping: null }, io);
        await recordReport(row, { state: "down", msg: "disk full", ping: null }, io);

        const [open] = (await listOutages({ userId: "user-a", state: "open" })).incidents;
        assert.strictEqual(open.cause, "disk full");
        const [run] = await listRuns(monitor.id);
        assert.strictEqual(run.status, "failed");
        assert.ok(run.durationMs >= 0 && run.durationMs < 5000);

        await recordReport(row, { state: "up", msg: "OK", ping: 1500 }, io);
        assert.strictEqual(await getOutageEngine().findOpen(monitor.id, "down"), null);
        assert.strictEqual((await listRuns(monitor.id))[0].durationMs, 1500);
        const beat = await R.findOne("heartbeat", " monitor_id = ? ORDER BY id DESC ", [monitor.id]);
        assert.strictEqual(beat.status, UP);
    });

    test("a Sentry check-in only reaches the monitor that names it", async () => {
        const project = async (user_id, slug) => {
            const [id] = await R.knex("error_project").insert({ user_id, name: slug, slug, public_key: slug });
            return R.knex("error_project").where({ id }).first();
        };
        const mine = await project("user-a", "mine");
        const other = await project("user-b", "other");
        const { monitor } = await manage.createMonitor("user-a", {
            type: "push",
            name: "Cron",
            retries: 0,
            options: { checkInSlug: "nightly", checkInProjectId: mine.id },
        });
        const app = express();
        app.use(createErrorIngestRouter({ ingest: {}, onCheckIn: (row, payload) => recordCheckIn(row, payload, io) }));
        const server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const send = (row, payload) =>
            fetch(`http://127.0.0.1:${server.address().port}/api/${row.id}/envelope?sentry_key=${row.public_key}`, {
                method: "POST",
                body: `{}\n{"type":"check_in"}\n${JSON.stringify(payload)}\n`,
            });
        try {
            const response = await send(mine, { monitor_slug: "nightly", status: "ok", duration: 2.5 });
            assert.strictEqual(response.status, 200);
            assert.ok(!response.headers.get("x-sentry-rate-limits").split(/[;:]/).includes("monitor"));
            await send(other, { monitor_slug: "nightly", status: "error" });
            await send(mine, { monitor_slug: "unknown", status: "error" });
        } finally {
            server.close();
        }
        const runs = await listRuns(monitor.id);
        assert.deepStrictEqual(
            runs.map((run) => [run.status, run.durationMs]),
            [["ok", 2500]]
        );
    });

    test("conditions on a response, with what was seen in the message", async () => {
        const check = (...conditions) => tryMonitor("user-a", form({ conditions }));
        assert.strictEqual((await check(condition("json", "lt", "5", "queue.size"))).up, true);
        assert.strictEqual((await check(condition("header", "contains", "json", "Content-Type"))).up, true);
        assert.strictEqual((await check(condition("status_code", "num_equals", "200"))).up, true);
        const failed = await check(condition("json", "gt", "5", "queue.size"), condition("body", "contains", "ok"));
        assert.strictEqual(failed.up, false);
        assert.match(failed.message, /json queue.size = 3/);
        // A field that is gone must not pass as zero
        assert.strictEqual((await check(condition("json", "lt", "5", "queue.length"))).up, false);
        assert.strictEqual(Number((await R.knex("heartbeat").where({ monitor_id: 0 }).count({ n: "*" }))[0].n), 0);
    });

    test("a check can carry a trace id, which finds the error it caused", async () => {
        const trial = await tryMonitor(
            "user-a",
            form({ options: { trace: true }, conditions: [condition("header", "not_equals", "", "X-Trace-Seen")] })
        );
        assert.strictEqual(trial.up, true);

        const traceId = "a".repeat(32);
        const { monitor } = await manage.createMonitor("user-a", { name: "API", url: `${base}/data`, active: false });
        const row = await R.findOne("monitor", " id = ? ", [monitor.id]);
        await getOutageEngine().open(row, { time: new Date().toISOString().slice(0, 23).replace("T", " "), cause: "500", evidence: { traceId } });
        const project = await R.knex("error_project").where({ slug: "mine" }).first();
        const event = (id, trace) =>
            normalizeEvent({
                event_id: id.repeat(32),
                exception: { values: [{ type: id === "1" ? "DbError" : "Other", value: "x" }] },
                contexts: { trace: { trace_id: trace } },
            });
        await recordEvent(project.id, event("2", "b".repeat(32)));
        await recordEvent(project.id, event("1", traceId));
        const { id } = await getOutageEngine().findOpen(monitor.id, "down");
        const { errors } = await getOutage("user-a", id);
        assert.deepStrictEqual(
            errors.map((issue) => issue.traced),
            [true, false]
        );
        assert.match(errors[0].title, /DbError/);
    });

    test("another company's status page", () => {
        const statuspage = readFeed({
            status: { indicator: "major" },
            incidents: [{ name: "Builds are failing" }],
            components: [
                { id: "g", name: "Group", group: true, status: "major_outage" },
                { id: "a", name: "Builds", status: "major_outage" },
                { id: "b", name: "DNS", status: "degraded_performance" },
            ],
        });
        assert.strictEqual(problemOf(statuspage, {}), "Builds are failing");
        assert.strictEqual(problemOf(statuspage, { components: ["b"] }), "");
        assert.strictEqual(problemOf(statuspage, { components: ["b"], degraded: true }), "DNS: Builds are failing");

        const google = readFeed([
            { status_impact: "SERVICE_OUTAGE", external_desc: "Push is down", affected_products: [{ title: "FCM" }] },
            { end: "2026-01-01", status_impact: "SERVICE_OUTAGE", affected_products: [{ title: "Hosting" }] },
        ]);
        assert.strictEqual(problemOf(google, { components: ["FCM"] }), "FCM: Push is down");
        assert.strictEqual(problemOf(google, { components: ["Hosting"] }), "");
        assert.throws(() => readFeed("<html>"), /no status feed/);
    });

    test("a browser flow names the step that failed and never the typed text", async () => {
        const done = [];
        const element = {
            or: () => element,
            first: () => element,
            filter: () => element,
            waitFor: async () => {},
            count: async () => 1,
            fill: async (value) => done.push(value),
            click: async () => {
                throw new Error("Timeout 15000ms exceeded.\nCall log: secret");
            },
        };
        const page = {
            setDefaultTimeout() {},
            getByLabel: () => element,
            getByPlaceholder: () => element,
            getByRole: () => element,
            getByText: () => element,
        };
        await assert.rejects(
            runSteps(page, [
                { action: "fill", target: "Password", value: "hunter2" },
                { action: "click", target: "Sign in", value: "" },
            ]),
            { message: 'Step 2 failed (click "Sign in"): Timeout 15000ms exceeded.' }
        );
        assert.deepStrictEqual(done, ["hunter2"]);
    });

    test("response time by region", async () => {
        const { monitor } = await manage.createMonitor("user-a", {
            name: "Regions",
            url: "https://example.com",
            active: false,
            options: { regions: true },
        });
        await R.knex("monitor").where({ id: monitor.id }).update({ active: true });
        await measureRegions(null, async () => [
            { region: "EU", place: "Paris, FR", ok: true, totalMs: 120.4 },
            { region: "AS", place: "Tokyo, JP", ok: false, totalMs: null },
        ]);
        assert.deepStrictEqual(await listRegions(monitor.id), [
            { region: "AS", averageMs: null, checks: 1, failed: 1 },
            { region: "EU", averageMs: 120, checks: 1, failed: 0 },
        ]);
    });

    test("the API needs a key that may manage monitors", async () => {
        const key = async (can_manage) => {
            const [id] = await R.knex("api_key").insert({
                key: await passwordHash.generate("secret"),
                name: "k",
                user_id: "user-b",
                active: true,
                can_manage,
            });
            return `uk${id}_secret`;
        };
        const call = (token, method, path, body, type = "application/json") =>
            fetch(`${base}/api/v1${path}`, {
                method,
                headers: { "X-API-Key": token, "Content-Type": type },
                body,
            });
        const reader = await key(false);
        const manager = await key(true);
        const input = JSON.stringify({ name: "Shop", url: `${base}/data`, active: false });
        assert.strictEqual((await call(reader, "POST", "/monitors", input)).status, 403);
        const created = await (await call(manager, "POST", "/monitors", input)).json();
        assert.strictEqual(created.ok, true);
        const path = `/monitors/${created.monitor.id}`;
        assert.strictEqual((await call(manager, "PATCH", path, '{"interval":0}')).status, 400);
        assert.strictEqual((await call(manager, "PATCH", path, '{"user_id":"user-a"}')).status, 400);
        assert.strictEqual((await call(manager, "PATCH", path, '{"interval":120}')).status, 200);
        assert.strictEqual((await R.knex("monitor").where({ id: created.monitor.id }).first()).interval, 120);

        // Somebody else's monitor
        const foreign = await R.knex("monitor").where({ name: "Backup" }).first();
        assert.strictEqual((await call(manager, "DELETE", `/monitors/${foreign.id}`)).status, 404);

        const file = await (await call(manager, "GET", "/config")).text();
        assert.match(file, /name: Shop/);
        const changed = `${file.replace("interval: 120", "interval: 300").replace("group: null", "group: Web")}  - {name: Web, type: group}\n`;
        const apply = async (query = "") =>
            (await call(manager, "POST", `/config${query}`, changed, "application/yaml")).json();
        const dry = await apply("?dryRun=true");
        assert.deepStrictEqual([dry.created, dry.updated], [["Web"], ["Shop"]]);
        assert.strictEqual((await R.knex("monitor").where({ id: created.monitor.id }).first()).interval, 120);
        assert.strictEqual((await apply()).ok, true);
        const shop = await R.knex("monitor").where({ id: created.monitor.id }).first();
        const web = await R.knex("monitor").where({ name: "Web" }).first();
        assert.deepStrictEqual([shop.interval, shop.parent], [300, web.id]);

        const broken = await call(
            manager,
            "POST",
            "/config",
            "version: 1\nmonitors:\n  - {name: New, url: 'https://a.test'}\n  - {name: Bad, type: nope}\n",
            "application/yaml"
        );
        assert.strictEqual(broken.status, 400);
        assert.strictEqual(await R.knex("monitor").where({ name: "New" }).first(), undefined);

        assert.strictEqual((await call(manager, "DELETE", path)).status, 200);
    });

    test("typed text is hidden in an export and kept on import", async () => {
        const { monitor } = await manage.createMonitor("user-a", {
            name: "Login",
            type: "real-browser",
            url: "https://example.com",
            active: false,
            options: { steps: [{ action: "fill", target: "Password", value: "hunter2" }] },
        });
        const file = await manage.exportConfig("user-a");
        assert.ok(!file.includes("hunter2"));
        await manage.applyConfig("user-a", file);
        const row = await R.knex("monitor").where({ id: monitor.id }).first();
        assert.match(row.check_options, /hunter2/);
    });

    test("several websites at once, and one change for many monitors", async () => {
        await assert.rejects(manage.addWebsites("user-a", ["a.test"], { interval: 60 }), /own these websites/);
        const result = await manage.addWebsites("user-a", ["a.test", "https://a.test/", "not a host"], {
            interval: 3600,
            group: null,
            owned: true,
        });
        assert.deepStrictEqual(result.added, ["a.test"]);
        assert.strictEqual(result.skipped.length, 2);
        const { id } = await R.knex("monitor").where({ name: "a.test" }).first();
        await manage.bulkEdit("user-a", [id], { interval: 7200, severity: "low", user_id: "user-b" });
        const row = await R.knex("monitor").where({ id }).first();
        assert.deepStrictEqual([row.interval, row.severity, row.user_id], [7200, "low", "user-a"]);
        await assert.rejects(manage.bulkEdit("user-b", [id], { interval: 60 }), /not found/);
    });

    test("a website is looked at, and its checks go in a new group", async () => {
        const shop = express();
        shop.get("/", (req, res) => res.send("<h1>Shop</h1>"));
        shop.get("/api/health", (req, res) => res.json({ ok: true }));
        shop.get("/sitemap.xml", (req, res) => {
            const own = `http://${req.headers.host}`;
            const list = ["/", "/a/b/deep", "/pricing"].map((path) => `<url><loc>${own}${path}</loc></url>`);
            res.type("xml").send(`<urlset>${list.join("")}<url><loc>http://elsewhere.test/x</loc></url></urlset>`);
        });
        const listener = shop.listen(0, "127.0.0.1");
        await new Promise((resolve) => listener.once("listening", resolve));
        const origin = `http://127.0.0.1:${listener.address().port}`;
        try {
            await assert.rejects(proposeChecks("user-a", origin, false), /own this website/);
            await assert.rejects(proposeChecks("user-a", "not a domain", true), /Invalid domain/);
            const { checks, domainExpiry } = await proposeChecks("user-a", origin, true);
            assert.deepStrictEqual(
                checks.map(({ url, kind }) => [url.replace(origin, ""), kind]),
                [["/", "home"], ["/api/health", "api"], ["/pricing", "page"], ["/a/b/deep", "page"]]
            );
            assert.strictEqual(domainExpiry, false);
            const urls = checks.slice(0, 2).map(({ url }) => url);
            const settings = { interval: 3600, group: "Shop", newGroup: true, owned: true, domainExpiry: [urls[0]] };
            const { ids } = await manage.addWebsites("user-a", urls, settings);
            const group = await R.knex("monitor").where({ name: "Shop", type: "group" }).first();
            const rows = await R.knex("monitor").whereIn("id", ids).orderBy("id");
            assert.deepStrictEqual(rows.map((row) => row.parent), [group.id, group.id]);
            assert.deepStrictEqual(rows.map((row) => Boolean(row.domain_expiry_notification)), [true, false]);
            assert.strictEqual((await proposeChecks("user-a", origin, true)).checks[0].known, true);
        } finally {
            listener.closeAllConnections();
            listener.close();
        }
    });

    test("a monitor that goes down keeps the old path through the check loop", async () => {
        const { monitor } = await manage.createMonitor("user-a", { name: "Gone", url: `${base}/gone`, retries: 0 });
        let beat;
        for (let i = 0; i < 40 && !beat; i++) {
            await new Promise((resolve) => setTimeout(resolve, 100));
            beat = await R.findOne("heartbeat", " monitor_id = ? ", [monitor.id]);
        }
        assert.strictEqual(beat.status, DOWN);
        assert.match(beat.msg, /404/);
    });
});
