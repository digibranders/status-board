const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const express = require("express");
const { R } = require("redbean-node");

const { auth } = require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const { createMobileRouter } = require("../../server/routers/mobile-router");
const { getSessionFromBearer } = require("../../server/mobile/session");
const { createAlarmEngine } = require("../../server/mobile/alarm-engine");
const { mayView } = require("../../server/status-pages/access");
const { registerDevice } = require("../../server/mobile/devices");

const testDb = new TestDB("./data/test-mobile-router");

const password = "Board-Test-8f4Q2xR9p";

/**
 * Create a user and sign in the way the app does, returning the bearer token from the `set-auth-token` header.
 * The breached-password check is made to fail open so the test never contacts an outside service.
 * @param {string} username Username
 * @returns {Promise<{id: string, token: string}>} User id and bearer token
 */
async function signUpAndIn(username) {
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => {
        throw new Error("offline");
    };
    let user;
    try {
        user = await auth().api.createUser({
            body: { name: username, email: `${username}@noreply.statusboard.internal`, password, role: "admin", data: { username } },
        });
    } finally {
        globalThis.fetch = realFetch;
    }

    const response = await auth().api.signInUsername({ body: { username, password }, asResponse: true });
    return { id: user.user.id, token: response.headers.get("set-auth-token") };
}

describe("mobile REST routes", () => {
    let server;
    let base;
    let alice;
    let bob;
    let carol;
    let monitorId;
    let otherMonitorId;
    const channelChanges = [];
    let engine;
    let carolDeviceId;
    let alarmMonitorId;

    const call = (method, path, token, body) =>
        fetch(`${base}${path}`, {
            method,
            headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: body ? JSON.stringify(body) : undefined,
        });

    before(async () => {
        await testDb.create();
        alice = await signUpAndIn("alice");
        bob = await signUpAndIn("bob");
        carol = await signUpAndIn("carol");

        [monitorId] = await R.knex("monitor").insert({ name: "Payments API", user_id: alice.id, type: "http", url: "https://example.com" });
        [otherMonitorId] = await R.knex("monitor").insert({ name: "Bob's", user_id: bob.id, type: "http", url: "https://example.com" });
        await R.knex("heartbeat").insert({ monitor_id: monitorId, status: 0, time: new Date().toISOString().slice(0, 10) + " 00:01:00.000", msg: "Timeout", important: true, ping: 1 });
        await require("../../db/knex_migrations/2026-12-25-0000-outages").backfill(R.knex);

        [alarmMonitorId] = await R.knex("monitor").insert({ name: "Checkout", user_id: carol.id, type: "http", url: "https://example.com", severity: "critical" });
        carolDeviceId = (await registerDevice({ userId: carol.id, platform: "android", pushToken: "carol-alarm-phone", deviceName: "Pixel", capabilities: {} })).id;
        engine = createAlarmEngine({
            sender: {
                send: async () => ({
                    total: 1,
                    delivered: 1,
                    firstError: null,
                    results: [{ deviceId: carolDeviceId, platform: "android", ok: true, error: null }],
                }),
            },
        });

        const app = express();
        app.use(express.json());
        app.use(createMobileRouter({ onChannelsChanged: (userId) => channelChanges.push(userId), engine }));
        await new Promise((resolve) => {
            server = app.listen(0, resolve);
        });
        base = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        server.close();
        await testDb.destroy();
    });

    test("sign-in returns a bearer token that getSessionFromBearer() accepts", async () => {
        assert.ok(alice.token, "set-auth-token header missing, is the bearer plugin enabled?");
        const session = await getSessionFromBearer(`Bearer ${alice.token}`);
        assert.strictEqual(session.user.id, alice.id);
    });

    test("the token of someone on the team opens a status page behind a password", async () => {
        const page = { id: 1, password: "hash" };
        assert.strictEqual(await mayView(page, undefined, `Bearer ${alice.token}`), true);
        assert.strictEqual(await mayView(page, undefined, "Bearer not-a-real-token"), false);
        assert.strictEqual(await mayView(page, undefined, undefined), false);
    });

    test("getSessionFromBearer() returns null for a missing, malformed or wrong token", async () => {
        assert.strictEqual(await getSessionFromBearer(undefined), null);
        assert.strictEqual(await getSessionFromBearer("Basic abc"), null);
        assert.strictEqual(await getSessionFromBearer("Bearer not-a-real-token"), null);
    });

    test("every route answers 401 without a valid token", async () => {
        assert.strictEqual((await call("GET", "/api/mobile/devices")).status, 401);
        assert.strictEqual((await call("GET", "/api/mobile/incidents", "garbage")).status, 401);
        assert.strictEqual((await call("POST", "/api/mobile/ack", null, { incidentKey: "1@2026-12-03 09:14:02.000" })).status, 401);
    });

    test("POST /devices registers a phone, GET lists it and DELETE removes it", async () => {
        const created = await call("POST", "/api/mobile/devices", alice.token, {
            platform: "ios",
            pushToken: "ios-token-1",
            deviceName: "iPhone 17",
            capabilities: { criticalAlerts: false, timeSensitive: true },
        });
        assert.strictEqual(created.status, 200);
        const { device } = await created.json();
        assert.strictEqual(device.push_token, "ios-token-1");

        const listed = await (await call("GET", "/api/mobile/devices", alice.token)).json();
        assert.strictEqual(listed.devices.length, 1);

        assert.strictEqual((await call("DELETE", `/api/mobile/devices/${device.id}`, bob.token)).status, 404);
        assert.strictEqual((await call("DELETE", `/api/mobile/devices/${device.id}`, alice.token)).status, 200);
        assert.strictEqual((await (await call("GET", "/api/mobile/devices", alice.token)).json()).devices.length, 0);
    });

    test("POST /devices tells live clients that the channel list may have changed", async () => {
        channelChanges.length = 0;
        await call("POST", "/api/mobile/devices", bob.token, { platform: "android", pushToken: "bob-token-1", capabilities: {} });

        assert.deepStrictEqual(channelChanges, [bob.id]);
    });

    test("POST /devices answers 400 with the reason for an invalid platform", async () => {
        const response = await call("POST", "/api/mobile/devices", alice.token, { platform: "windows", pushToken: "x" });
        assert.strictEqual(response.status, 400);
        assert.match((await response.json()).msg, /platform/);
    });

    test("GET /incidents returns the caller's outages only", async () => {
        const body = await (await call("GET", "/api/mobile/incidents?state=open", alice.token)).json();
        assert.strictEqual(body.incidents.length, 1);
        assert.strictEqual(body.incidents[0].monitorName, "Payments API");

        const bobs = await (await call("GET", "/api/mobile/incidents", bob.token)).json();
        assert.strictEqual(bobs.incidents.length, 0);
    });

    test("POST /ack acknowledges an outage and the feed shows it, while another user is refused", async () => {
        const { incidents } = await (await call("GET", "/api/mobile/incidents?state=open", alice.token)).json();
        const incidentKey = incidents[0].incidentKey;

        const refused = await call("POST", "/api/mobile/ack", bob.token, { incidentKey });
        assert.strictEqual(refused.status, 400);

        const acked = await call("POST", "/api/mobile/ack", alice.token, { incidentKey });
        assert.strictEqual(acked.status, 200);
        assert.strictEqual((await acked.json()).state.ackedBy, alice.id);

        const after = await (await call("GET", "/api/mobile/incidents?state=open", alice.token)).json();
        assert.ok(after.incidents[0].ackedAt);
    });

    test("POST /snooze silences an outage for the given minutes", async () => {
        const incidentKey = `${monitorId}@2026-12-03 15:00:00.000`;
        const response = await call("POST", "/api/mobile/snooze", alice.token, { incidentKey, minutes: 60 });

        assert.strictEqual(response.status, 200);
        assert.ok((await response.json()).state.snoozedUntil);
        assert.strictEqual((await call("POST", "/api/mobile/snooze", alice.token, { incidentKey, minutes: 0 })).status, 400);
    });

    test("GET /deliveries lists what was sent for an outage and refuses someone else's monitor", async () => {
        const [notificationId] = await R.knex("notification").insert({ name: "Phone push", user_id: alice.id, config: "{}" });
        const incidentKey = `${monitorId}@2026-12-03 16:00:00.000`;
        await R.knex("notification_delivery").insert({ notification_id: notificationId, monitor_id: monitorId, incident_key: incidentKey, kind: "down", status: "ok", latency_ms: 90 });

        const mine = await (await call("GET", `/api/mobile/deliveries?incidentKey=${encodeURIComponent(incidentKey)}`, alice.token)).json();
        assert.strictEqual(mine.deliveries.length, 1);
        assert.strictEqual(mine.deliveries[0].name, "Phone push");

        const theirs = await call("GET", `/api/mobile/deliveries?incidentKey=${encodeURIComponent(`${otherMonitorId}@2026-12-03 16:00:00.000`)}`, alice.token);
        assert.strictEqual(theirs.status, 400);
    });

    describe("alarm routes", () => {
        const alarmKey = () => `${alarmMonitorId}@2026-12-03 10:00:00.000`;

        /**
         * @param {string} incidentKey Incident key
         * @returns {Promise<{status: string}>} Result of opening the incident
         */
        const openAlarm = async (incidentKey) => {
            // One open incident per monitor: close what earlier tests left open
            await engine.resolve({ incidentKey: "none", monitorId: alarmMonitorId });
            return engine.open({ userId: carol.id, notificationId: null, monitorId: alarmMonitorId, monitorName: "Checkout", incidentKey, cause: "timeout" });
        };

        const getAlarm = async (token) => (await call("GET", "/api/mobile/alarm", token)).json();

        before(async () => {
            await R.knex("alarm_ring").del();
            await R.knex("alarm_session").del();
            await R.knex("alarm_incident").del();
            await R.knex("incident_ack").del();
        });

        test("GET /alarm is empty when nothing is open", async () => {
            const body = await getAlarm(carol.token);
            assert.deepStrictEqual(body, { ok: true, session: null, incidents: [] });
        });

        test("GET /alarm shows the caller's alarm and nobody else's", async () => {
            await openAlarm(alarmKey());

            const body = await getAlarm(carol.token);
            assert.ok(body.session.id > 0);
            assert.strictEqual(body.incidents.length, 1);
            assert.strictEqual(body.incidents[0].incidentKey, alarmKey());
            assert.strictEqual(body.incidents[0].ringing, true);

            assert.deepStrictEqual(await getAlarm(bob.token), { ok: true, session: null, incidents: [] });
        });

        test("POST /receipt records a ring once", async () => {
            const { session } = await getAlarm(carol.token);
            const payload = { deviceId: carolDeviceId, sessionId: session.id, stage: 1 };

            const first = await (await call("POST", "/api/mobile/receipt", carol.token, payload)).json();
            assert.deepStrictEqual(first, { ok: true, recorded: true });
            const again = await (await call("POST", "/api/mobile/receipt", carol.token, payload)).json();
            assert.deepStrictEqual(again, { ok: true, recorded: false });
        });

        test("POST /receipt answers 400 when a field is missing", async () => {
            const response = await call("POST", "/api/mobile/receipt", carol.token, { deviceId: carolDeviceId, stage: 1 });
            assert.strictEqual(response.status, 400);
            assert.match((await response.json()).msg, /deviceId, sessionId and stage must be numbers/);
        });

        test("POST /ack with a sessionId acknowledges everything that rings", async () => {
            const { session } = await getAlarm(carol.token);

            const body = await (await call("POST", "/api/mobile/ack", carol.token, { sessionId: session.id })).json();
            assert.deepStrictEqual(body, { ok: true, acknowledged: 1 });

            const state = await getAlarm(carol.token);
            assert.strictEqual(state.session, null);
            assert.ok(state.incidents[0].ackedAt);
        });

        test("POST /ack with an incidentKey also ends the session", async () => {
            const key = `${alarmMonitorId}@2026-12-03 11:00:00.000`;
            await openAlarm(key);
            assert.ok((await getAlarm(carol.token)).session);

            const response = await call("POST", "/api/mobile/ack", carol.token, { incidentKey: key });
            assert.strictEqual(response.status, 200);
            assert.ok((await response.json()).state.ackedAt);
            assert.strictEqual((await getAlarm(carol.token)).session, null);
        });

        test("POST /snooze with a sessionId snoozes everything that rings", async () => {
            const key = `${alarmMonitorId}@2026-12-03 12:00:00.000`;
            await openAlarm(key);
            const { session } = await getAlarm(carol.token);

            const body = await (await call("POST", "/api/mobile/snooze", carol.token, { sessionId: session.id, minutes: 60 })).json();
            assert.deepStrictEqual(body, { ok: true, snoozed: 1 });
            assert.strictEqual((await getAlarm(carol.token)).session, null);
        });

        test("a stale sessionId acknowledges and snoozes nothing", async () => {
            await openAlarm(`${alarmMonitorId}@2026-12-03 13:00:00.000`);
            const { session } = await getAlarm(carol.token);

            const acked = await (await call("POST", "/api/mobile/ack", carol.token, { sessionId: session.id + 1000 })).json();
            assert.deepStrictEqual(acked, { ok: true, acknowledged: 0 });
            const snoozed = await (await call("POST", "/api/mobile/snooze", carol.token, { sessionId: session.id + 1000, minutes: 60 })).json();
            assert.deepStrictEqual(snoozed, { ok: true, snoozed: 0 });

            const state = await getAlarm(carol.token);
            assert.strictEqual(state.session.id, session.id);
            assert.strictEqual(state.incidents[0].ringing, true);
        });

        test("a sessionId that is not a number answers 400", async () => {
            const response = await call("POST", "/api/mobile/ack", carol.token, { sessionId: "abc" });
            assert.strictEqual(response.status, 400);
            assert.match((await response.json()).msg, /sessionId must be a number/);
        });

        test("the new routes answer 401 without a token", async () => {
            assert.strictEqual((await call("GET", "/api/mobile/alarm")).status, 401);
            assert.strictEqual((await call("POST", "/api/mobile/receipt", null, { deviceId: 1, sessionId: 1, stage: 1 })).status, 401);
        });
    });
});
