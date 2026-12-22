const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const Database = require("../../server/database");
const { createOutageEngine } = require("../../server/outages/engine");
const { addOutageNote, clearOldOutages, getOutage, listOutages } = require("../../server/outages/queries");
const { reportSummary, requestSummary } = require("../../server/outages/summary");
const { Notification } = require("../../server/notification");
const { normalizePolicy, nextStep, quietMinutesLeft } = require("../../server/outages/policy");
const { SlowTracker } = require("../../server/outages/slow");
const { askOtherLocations, publicTarget, traceRoute } = require("../../server/outages/confirm");
const { collectEvidence, keepScreenshot } = require("../../server/outages/evidence");
const { setAlertFields } = require("../../server/outages/fields");
const { acknowledge } = require("../../server/mobile/ack");

const testDb = new TestDB("./data/test-outages");
const MINUTE = 60 * 1000;

let clock;
let sent;
let confirmResult;
let confirmOn;
let engine;

const at = (offset = 0) => new Date(clock + offset).toISOString().replace("T", " ").replace("Z", "");
const messages = () => sent.map((entry) => entry.text ?? `down:${entry.monitorId}`);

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
 * @param {string} name Channel name
 * @returns {Promise<number>} Channel id
 */
async function insertChannel(name) {
    const [id] = await R.knex("notification").insert({ name, config: "{}", active: true, user_id: "user-a" });
    return id;
}

/**
 * @param {string} name Monitor name
 * @param {number} channelId Channel it alerts through
 * @param {object} extra Other columns
 * @returns {Promise<object>} Monitor row
 */
async function insertMonitor(name, channelId, extra = {}) {
    const [id] = await R.knex("monitor").insert({
        name,
        user_id: "user-a",
        type: "http",
        url: "https://example.com",
        active: true,
        ...extra,
    });
    await R.knex("monitor_notification").insert({ monitor_id: id, notification_id: channelId });
    return R.knex("monitor").where({ id }).first();
}

describe("outage engine", () => {
    let mail;
    let phone;

    before(async () => {
        await testDb.create();
        await insertUser("user-a");
        await insertUser("user-b");
        mail = await insertChannel("Email");
        phone = await insertChannel("Phone");
    });

    after(async () => {
        await testDb.destroy();
    });

    beforeEach(async () => {
        await R.knex("monitor").delete();
        clock = Date.now();
        sent = [];
        confirmOn = false;
        confirmResult = { state: "confirmed", places: [] };
        engine = createOutageEngine({
            now: () => clock,
            sendDown: async (monitorId, outage, channels) =>
                sent.push({ monitorId, channels: channels.map((channel) => channel.id) }),
            sendText: async (channels, text, meta) => sent.push({ text, meta }),
            confirm: async () => confirmResult,
            trace: async (monitor, places) => `${places[0].place}\nhops`,
            settings: async () => ({ groupWaitSeconds: 30, confirm: confirmOn }),
            clock: async () => "12:00",
        });
    });

    const open = (monitor, cause = "timeout") => engine.open(monitor, { time: at(), cause });
    const later = async (ms) => {
        clock += ms;
        await engine.tick();
    };

    test("a single outage is announced once after the group wait", async () => {
        const monitor = await insertMonitor("One", mail);
        await open(monitor);
        await open(monitor);
        await engine.tick();
        assert.deepStrictEqual(messages(), []);
        await later(31 * 1000);
        await later(31 * 1000);
        assert.deepStrictEqual(messages(), [`down:${monitor.id}`]);
        const result = await engine.resolve(monitor, { time: at() });
        assert.strictEqual(result.announce, true);
    });

    test("an outage that ends during the wait is never announced", async () => {
        const monitor = await insertMonitor("Blip", mail);
        await open(monitor);
        assert.strictEqual((await engine.resolve(monitor, { time: at(5000) })).announce, false);
        await later(MINUTE);
        assert.deepStrictEqual(messages(), []);
    });

    test("monitors failing together share a message, and so does their recovery", async () => {
        const monitors = [];
        for (const name of ["A", "B", "C"]) {
            monitors.push(await insertMonitor(name, mail));
            await open(monitors.at(-1));
        }
        await later(31 * 1000);
        assert.strictEqual(sent.length, 1);
        assert.match(sent[0].text, /3 monitors are down[\s\S]*A: timeout[\s\S]*C: timeout/);
        for (const monitor of monitors) {
            assert.strictEqual((await engine.resolve(monitor, { time: at() })).announce, false);
        }
        assert.strictEqual(sent.length, 2);
        assert.match(sent[1].text, /3 monitors are back up/);
    });

    test("a late failure joins the open group", async () => {
        await open(await insertMonitor("A", mail));
        await open(await insertMonitor("B", mail));
        await later(31 * 1000);
        await open(await insertMonitor("C", mail));
        await later(31 * 1000);
        assert.match(sent.at(-1).text, /3 monitors are down/);
    });

    test("monitors with other channels never share a message", async () => {
        const one = await insertMonitor("Client one", mail);
        const two = await insertMonitor("Client two", phone);
        await open(one);
        await open(two);
        await later(31 * 1000);
        assert.deepStrictEqual(messages().sort(), [`down:${one.id}`, `down:${two.id}`].sort());
    });

    test("a critical outage alerts at once and on its own", async () => {
        const critical = await insertMonitor("Pay", mail, { severity: "critical" });
        await open(await insertMonitor("A", mail));
        await open(await insertMonitor("B", mail));
        await open(critical);
        await engine.tick();
        assert.deepStrictEqual(messages(), [`down:${critical.id}`]);
        await later(31 * 1000);
        assert.match(sent[1].text, /2 monitors are down/);
    });

    test("a failure only seen from here is held, then announced if it lasts", async () => {
        confirmOn = true;
        confirmResult = { state: "local", places: [{ place: "Paris, FR", ok: true }] };
        const monitor = await insertMonitor("Local", mail, { severity: "critical" });
        await open(monitor);
        await engine.tick();
        assert.deepStrictEqual(messages(), []);
        await later(9 * MINUTE);
        assert.deepStrictEqual(messages(), []);
        await later(2 * MINUTE);
        assert.deepStrictEqual(messages(), [`down:${monitor.id}`]);
    });

    test("a confirmed failure keeps the route and the screenshot, which goes with the incident", async () => {
        confirmOn = true;
        confirmResult = { state: "confirmed", places: [{ place: "Oslo, NO", ok: false }] };
        const monitor = await insertMonitor("Far", mail, { severity: "critical" });
        const file = (name) => path.join(Database.screenshotDir, name);
        fs.writeFileSync(file(`${monitor.id}.png`), "picture");
        const outage = await engine.open(monitor, { time: at(), cause: "x", evidence: { code: "E", screenshot: true } });
        await keepScreenshot(monitor.id, outage);
        await engine.tick();
        await new Promise((resolve) => setTimeout(resolve, 50));
        const { evidence, timeline } = await getOutage(monitor.user_id, outage.id);
        assert.strictEqual(timeline.find(({ kind }) => kind === "route").body, "Oslo, NO\nhops");
        assert.deepStrictEqual(evidence, { code: "E", screenshot: `outage-${outage.id}.png` });
        assert.strictEqual(fs.readFileSync(file(evidence.screenshot), "utf8"), "picture");
        await R.knex("outage").where({ id: outage.id }).update({ resolved_at: "2001-01-01 00:00:00" });
        await clearOldOutages(30);
        assert.strictEqual(fs.existsSync(file(evidence.screenshot)), false);
    });

    test("an alert still goes out when nobody can be asked", async () => {
        confirmOn = true;
        confirmResult = { state: "unknown", places: [] };
        const monitor = await insertMonitor("Alone", mail, { severity: "critical" });
        await open(monitor);
        await engine.tick();
        assert.deepStrictEqual(messages(), [`down:${monitor.id}`]);
    });

    test("escalation walks the steps, repeats, and stops when acknowledged", async () => {
        const [policyId] = await R.knex("escalation_policy").insert({
            user_id: "user-a",
            name: "Default",
            steps: JSON.stringify([
                { afterMinutes: 0, notificationIds: [phone] },
                { afterMinutes: 5, notificationIds: [mail] },
            ]),
            repeat_minutes: 30,
        });
        const monitor = await insertMonitor("Esc", mail, { severity: "critical", escalation_policy_id: policyId });
        const outage = await open(monitor);
        await engine.tick();
        await later(4 * MINUTE);
        assert.deepStrictEqual(sent.map((entry) => entry.channels), [[phone]]);
        await later(2 * MINUTE);
        assert.deepStrictEqual(sent.map((entry) => entry.channels), [[phone], [mail]]);
        await later(30 * MINUTE);
        assert.strictEqual(sent.length, 3);
        await acknowledge({ userId: "user-a", incidentKey: outage.outage_key });
        await later(60 * MINUTE);
        assert.strictEqual(sent.length, 3);
        const result = await engine.resolve(monitor, { time: at() });
        assert.deepStrictEqual(result.channels.map((channel) => channel.id).sort(), [mail, phone].sort());
    });

    test("maintenance ends an outage without a word, and escalation stops", async () => {
        const monitor = await insertMonitor("Planned", mail);
        await open(monitor);
        await later(31 * 1000);
        const result = await engine.resolve(monitor, { time: at(), silent: true });
        assert.strictEqual(result.announce, false);
        assert.strictEqual(sent.length, 1);
        assert.strictEqual(await engine.findOpen(monitor.id), null);
    });

    test("a paused monitor is announced only after it is resumed and still down", async () => {
        const monitor = await insertMonitor("Paused", mail);
        await open(monitor);
        await R.knex("monitor").where({ id: monitor.id }).update({ active: false });
        await later(MINUTE);
        assert.deepStrictEqual(messages(), []);
        await R.knex("monitor").where({ id: monitor.id }).update({ active: true });
        await later(1000);
        assert.deepStrictEqual(messages(), [`down:${monitor.id}`]);
    });

    test("the page shows the timeline and neighbours, and only to the owner", async () => {
        const monitor = await insertMonitor("Page", mail);
        const outage = await open(monitor, "HTTP 502");
        await open(await insertMonitor("Neighbour", mail));
        await addOutageNote("user-a", outage.id, "comment", "Restarted nginx");
        const page = await getOutage("user-a", outage.outage_key);
        assert.deepStrictEqual(page.timeline.map((entry) => entry.kind), ["failed", "comment"]);
        assert.strictEqual(page.timeline[1].user, "user-a");
        assert.deepStrictEqual(page.nearby.map((entry) => entry.monitorName), ["Neighbour"]);
        await assert.rejects(getOutage("user-b", outage.id), /not found/);
        await assert.rejects(addOutageNote("user-b", outage.id, "comment", "x"), /not found/);
        const found = await listOutages({ userId: "user-a", state: "open", search: "502" });
        assert.deepStrictEqual([found.incidents.length, found.open, found.total], [1, 1, 1]);
    });

    test("the AI answers once for each request, and a failed request can be repeated", async () => {
        const outage = await open(await insertMonitor("Asked", mail, { url: "https://u:p@example.com/a?token=s3cret" }), "HTTP 502");
        await assert.rejects(requestSummary("user-a", outage.id), /Auto-Fix channel/);
        const config = { type: "aiAgentAutofix", autofixMode: "claude_routine", autofixEndpointUrl: "x", autofixBearerToken: "x" };
        const [channel] = await R.knex("notification").insert({
            name: "Agent",
            config: JSON.stringify(config),
            active: true,
            user_id: "user-a",
        });
        const { aiAgentAutofix } = Notification.providerList ?? (Notification.init(), Notification.providerList);
        let payload;
        aiAgentAutofix.dispatch = async (notification, mode, body) => {
            payload = body;
            if (!body.incidentKey) {
                throw new Error("unreachable");
            }
            return { message: "ok", sessionUrl: "https://claude.ai/code/session_x" };
        };
        try {
            await assert.rejects(reportSummary("user-a", outage.id, "Nobody asked"), /no summary was asked/);
            await requestSummary("user-a", outage.id);
            assert.match(payload.text, /add_incident_summary[^]*Address: https:\/\/example\.com\/a\n/);
            assert.doesNotMatch(payload.text, /s3cret|u:p/);
            await assert.rejects(requestSummary("user-a", outage.id), /on its way/);
            await assert.rejects(reportSummary("user-b", outage.id, "x"), /not found/);
            await reportSummary("user-a", outage.outage_key, "The upstream was restarted.");
            await assert.rejects(reportSummary("user-a", outage.id, "Again"), /no summary was asked/);

            aiAgentAutofix.dispatch = async () => {
                throw new Error("unreachable");
            };
            await assert.rejects(requestSummary("user-a", outage.id), /unreachable/);
            const { timeline } = await getOutage("user-a", outage.id);
            assert.deepStrictEqual(timeline.map(({ kind }) => kind), ["failed", "ai_asked", "ai_summary"]);
        } finally {
            delete aiAgentAutofix.dispatch;
            await R.knex("notification").where({ id: channel }).delete();
        }
    });

    test("alert options survive a save and a load", async () => {
        const monitor = await insertMonitor("Fields", mail);
        const bean = await R.findOne("monitor", " id = ? ", [monitor.id]);
        setAlertFields(bean, { recoveryThreshold: 3, slowThreshold: 800, runbook: "Restart it" });
        await R.store(bean);
        const again = await R.findOne("monitor", " id = ? ", [monitor.id]);
        assert.deepStrictEqual(
            [again.recovery_threshold, again.slow_threshold, again.runbook],
            [3, 800, "Restart it"]
        );
    });
});

describe("outage helpers", () => {
    test("policies are checked", () => {
        const step = (afterMinutes) => ({ afterMinutes, notificationIds: [1] });
        assert.strictEqual(normalizePolicy({ name: "x", steps: [step(0), step(5)] }).steps.length, 2);
        assert.throws(() => normalizePolicy({ name: "x", steps: [step(5), step(5)] }), /later/);
        assert.throws(() => normalizePolicy({ name: "x", steps: [] }), /steps/);
        assert.throws(() => normalizePolicy({ name: "x", steps: [step(0)], quietFrom: "22:00" }), /Quiet/);
        const policy = { steps: [step(0), step(5)], repeatMinutes: 30 };
        assert.deepStrictEqual(nextStep(policy, 2), { step: 1, minutes: 35 });
        assert.strictEqual(nextStep({ ...policy, repeatMinutes: 0 }, 2), null);
    });

    test("quiet hours can cross midnight", () => {
        const night = { quietFrom: "22:00", quietTo: "07:00" };
        assert.strictEqual(quietMinutesLeft(night, "23:00"), 8 * 60);
        assert.strictEqual(quietMinutesLeft(night, "06:30"), 30);
        assert.strictEqual(quietMinutesLeft(night, "07:00"), 0);
    });

    test("slow needs three of five, one spike does nothing", () => {
        const tracker = new SlowTracker();
        const feed = (...times) => times.map((ms) => tracker.add(ms, 500));
        assert.deepStrictEqual(feed(900, 100, 100, 100, 900), [null, null, null, null, null]);
        assert.deepStrictEqual(feed(900, 900), [null, "slow"]);
        assert.deepStrictEqual(feed(100, 100, 100, 100), [null, null, null, "fast"]);
    });

    test("only public addresses are sent to other locations", () => {
        const target = (url, extra = {}) => publicTarget({ type: "http", url, ...extra });
        assert.ok(target("https://example.com/health"));
        for (const url of ["http://localhost:3000", "http://10.0.0.4", "http://db.internal", "https://a.com/?token=1", "x"]) {
            assert.strictEqual(target(url), null, url);
        }
        assert.strictEqual(target("https://example.com", { type: "ping" }), null);
    });

    test("most places decide, and a failing service never blocks", async () => {
        const client = (statuses) => ({
            createMeasurement: async () => ({ ok: true, data: { id: "1" } }),
            awaitMeasurement: async () => ({
                ok: true,
                data: { results: statuses.map((statusCode) => ({ probe: {}, result: { status: "finished", statusCode } })) },
            }),
        });
        const monitor = { type: "http", url: "https://example.com" };
        assert.strictEqual((await askOtherLocations(monitor, client([200, 403, 502]))).state, "local");
        assert.strictEqual((await askOtherLocations(monitor, client([520, 520, 200]))).state, "confirmed");
        const broken = { createMeasurement: async () => Promise.reject(new Error("offline")) };
        assert.strictEqual((await askOtherLocations(monitor, broken)).state, "unknown");
    });

    test("the route starts where the site could not be reached, and never throws", async () => {
        let asked;
        const client = (result) => ({
            createMeasurement: async (options) => ((asked = options), { ok: true, data: { id: "1" } }),
            awaitMeasurement: async () => ({ ok: true, data: { results: [{ probe: { city: "Pune", country: "IN" }, result }] } }),
        });
        const monitor = { type: "http", url: "https://example.com:8443/x" };
        const places = [{ region: "EU", ok: true }, { region: "AS", ok: false }];
        const done = { status: "finished", rawOutput: "1. gateway" };
        assert.strictEqual(await traceRoute(monitor, places, client(done)), "Pune, IN\n1. gateway");
        assert.deepStrictEqual([asked.type, asked.target, asked.locations, asked.measurementOptions.port], ["mtr", "example.com", [{ continent: "AS" }], 8443]);
        assert.strictEqual(await traceRoute(monitor, places, client({ status: "failed" })), "");
        assert.strictEqual(await traceRoute(monitor, places, {}), "");
        assert.strictEqual(await traceRoute({ type: "http", url: "http://10.0.0.1" }, places, client(done)), "");
    });

    test("evidence keeps no cookies and hides secrets", () => {
        const evidence = collectEvidence(
            { getSaveErrorResponse: () => true },
            { response: { status: 502, headers: { "set-cookie": "sid=1", server: "nginx" }, data: "x".repeat(9000) } },
            12
        );
        assert.deepStrictEqual(evidence.headers, { server: "nginx" });
        assert.strictEqual(evidence.body.length, 2048);
    });
});
