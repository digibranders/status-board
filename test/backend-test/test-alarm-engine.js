// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const TestDB = require("../mock-testdb");
const { R } = require("redbean-node");

const { createAlarmEngine } = require("../../server/mobile/alarm-engine");
const { registerDevice } = require("../../server/mobile/devices");
const { acknowledge, snooze } = require("../../server/mobile/ack");
const { toSqlDateTime } = require("../../server/mobile/time");

const testDb = new TestDB("./data/test-alarm-engine");

const START = Date.parse("2026-12-03T09:00:00Z");
const SECOND = 1000;
const MINUTE = 60 * SECOND;

/**
 * @param {string} id User id
 * @returns {Promise<void>}
 */
async function insertUser(id) {
    const now = new Date().toISOString();
    await R.knex("better_auth_user").insert({ id, name: id, email: `${id}@x`, emailVerified: false, createdAt: now, updatedAt: now });
}

/**
 * @param {number} monitorId Monitor id
 * @returns {string} Incident key
 */
const keyOf = (monitorId) => `${monitorId}@2026-12-03 08:59:00.000`;

describe("alarm engine", () => {
    let clock;
    let sent;
    let sendBehavior;
    let deviceIds;
    let monitors;
    let notificationId;
    let emitted;
    let delivered;
    let engine;

    const now = () => clock;
    const advance = (ms) => {
        clock += ms;
    };

    /** The same engine wiring the app uses, with fakes for the outside world */
    const fakeSender = {
        send: async (userId, spec, options) => {
            sent.push({ userId, spec, options });
            if (sendBehavior) {
                return sendBehavior(userId, spec, options);
            }
            return {
                total: 1,
                delivered: 1,
                firstError: null,
                results: [{ deviceId: deviceIds[userId], platform: "android", ok: true, error: null }],
            };
        },
    };

    /**
     * @param {number} monitorId Monitor id
     * @param {object} extra Fields to change
     * @returns {Promise<{status: string, delivery: ?object}>} Result of open
     */
    const open = (monitorId, extra = {}) =>
        engine.open({
            userId: "user-a",
            notificationId,
            monitorId,
            monitorName: `Monitor ${monitorId}`,
            incidentKey: keyOf(monitorId),
            cause: `cause ${monitorId}`,
            ...extra,
        });

    const sessions = () => R.knex("alarm_session").orderBy("id");

    /**
     * Pretend the app confirmed every ring, so the 20 second fallback does not add sends to a test about the ladder
     * @returns {Promise<number>} Rows changed
     */
    const confirmRings = () => R.knex("alarm_ring").update({ received_at: toSqlDateTime(new Date(clock)) });

    before(async () => {
        await testDb.create();
        await insertUser("user-a");
        await insertUser("user-b");
        deviceIds = {};
        for (const userId of ["user-a", "user-b"]) {
            const device = await registerDevice({ userId, platform: "android", pushToken: `fcm-${userId}`, deviceName: "Pixel", capabilities: {} });
            deviceIds[userId] = device.id;
        }
        monitors = [];
        for (let i = 0; i < 3; i++) {
            const [id] = await R.knex("monitor").insert({ name: `Monitor ${i}`, user_id: "user-a", type: "http", url: "https://example.com" });
            monitors.push(id);
        }
        const [otherMonitor] = await R.knex("monitor").insert({ name: "Other", user_id: "user-b", type: "http", url: "https://example.com" });
        monitors.push(otherMonitor);
        [notificationId] = await R.knex("notification").insert({ name: "Phone push", user_id: "user-a", config: "{}" });
    });

    after(async () => {
        await testDb.destroy();
    });

    beforeEach(async () => {
        clock = START;
        sent = [];
        sendBehavior = null;
        emitted = [];
        delivered = [];
        await R.knex("alarm_ring").del();
        await R.knex("alarm_session").del();
        await R.knex("alarm_incident").del();
        await R.knex("incident_ack").del();
        await R.knex("heartbeat").del();
        await R.knex("monitor").update({ active: true, parent: null });
        await R.knex("monitor").where({ type: "group" }).del();
        engine = createAlarmEngine({
            sender: fakeSender,
            now,
            emitState: (userId, state) => emitted.push({ userId, state }),
            recordDelivery: async (row) => {
                delivered.push(row);
            },
        });
    });

    test("open on the first critical incident rings stage 1", async () => {
        const result = await open(monitors[0]);

        assert.strictEqual(result.status, "rang");
        assert.strictEqual(result.delivery.delivered, 1);
        const [session] = await sessions();
        assert.strictEqual(session.stage, 1);
        assert.strictEqual(session.notification_id, notificationId);
        assert.strictEqual(sent.length, 1);
        assert.strictEqual(sent[0].spec.tag, `alarm-${session.id}`);
        assert.strictEqual(sent[0].spec.ring, true);
        assert.strictEqual(sent[0].spec.type, "emergency");
        const rings = await R.knex("alarm_ring");
        assert.strictEqual(rings.length, 1);
        assert.strictEqual(rings[0].form, "data");
        assert.strictEqual(rings[0].stage, 1);
        assert.strictEqual(rings[0].device_id, deviceIds["user-a"]);
        assert.strictEqual(session.next_ring_at, toSqlDateTime(new Date(START + 60 * SECOND)));
    });

    test("open with the same incident key again is known", async () => {
        await open(monitors[0]);
        sent = [];

        const result = await open(monitors[0]);

        assert.strictEqual(result.status, "known");
        assert.strictEqual(sent.length, 0);
    });

    test("a second incident joins the active session with a quiet update", async () => {
        await open(monitors[0]);
        sent = [];

        const result = await open(monitors[1]);

        assert.strictEqual(result.status, "joined");
        assert.strictEqual((await sessions()).length, 1);
        assert.strictEqual(sent.length, 1);
        assert.strictEqual(sent[0].spec.ring, false);
        assert.strictEqual(sent[0].spec.title, "2 critical monitors down");
    });

    test("two simultaneous opens create one session", async () => {
        const results = await Promise.all([open(monitors[0]), open(monitors[1])]);

        assert.strictEqual((await sessions()).length, 1);
        assert.deepStrictEqual(results.map((r) => r.status).sort(), ["joined", "rang"]);
    });

    test("open is silenced when the incident was acknowledged beforehand", async () => {
        await acknowledge({ userId: "user-a", incidentKey: keyOf(monitors[0]) });

        const result = await open(monitors[0]);

        assert.strictEqual(result.status, "silenced");
        assert.strictEqual(sent.length, 0);
        assert.strictEqual((await sessions()).length, 0);
    });

    test("tick walks the ring ladder", async () => {
        await open(monitors[0]);
        await confirmRings();
        sent = [];

        advance(59 * SECOND);
        await engine.tick();
        assert.strictEqual(sent.length, 0);

        advance(1 * SECOND);
        await engine.tick();
        await confirmRings();
        assert.deepStrictEqual(sent.map((s) => s.spec.stage), [2]);

        advance(120 * SECOND);
        await engine.tick();
        await confirmRings();
        assert.deepStrictEqual(sent.map((s) => s.spec.stage), [2, 3]);

        advance(180 * SECOND);
        await engine.tick();
        assert.deepStrictEqual(sent.map((s) => s.spec.stage), [2, 3, 4]);
        assert.strictEqual(sent[2].spec.message, "Still down after 6 min. Not acknowledged.");
    });

    test("a ring from the tick records a delivery per member", async () => {
        await open(monitors[0]);
        await open(monitors[1]);

        advance(60 * SECOND);
        await engine.tick();

        assert.strictEqual(delivered.length, 2);
        assert.deepStrictEqual(
            delivered.map((row) => row.monitorId).sort(),
            [monitors[0], monitors[1]].sort()
        );
        assert.strictEqual(delivered[0].result.notificationId, notificationId);
        assert.strictEqual(delivered[0].result.status, "ok");
        assert.strictEqual(delivered[0].kind, "down");
        assert.strictEqual(delivered[0].incidentKey, keyOf(delivered[0].monitorId));
    });

    test("a session without a notification id records no delivery", async () => {
        await open(monitors[0], { notificationId: null });

        advance(60 * SECOND);
        await engine.tick();

        assert.strictEqual(delivered.length, 0);
    });

    test("acknowledge plus onSilenced ends the session", async () => {
        await open(monitors[0]);
        sent = [];

        await acknowledge({ userId: "user-a", incidentKey: keyOf(monitors[0]) });
        await engine.onSilenced("user-a");

        const [session] = await sessions();
        assert.strictEqual(session.end_reason, "acknowledged");
        assert.ok(session.ended_at);
        assert.strictEqual(sent.length, 1);
        assert.strictEqual(sent[0].spec.state, "acknowledged");
        assert.strictEqual(sent[0].spec.ring, false);

        advance(10 * MINUTE);
        await engine.tick();
        assert.strictEqual(sent.length, 1);
    });

    test("snooze plus onSilenced ends the session, and a new one starts once the snooze ends", async () => {
        await open(monitors[0]);
        sent = [];

        await snooze({ userId: "user-a", incidentKey: keyOf(monitors[0]), minutes: 60 });
        await R.knex("incident_ack")
            .where({ incident_key: keyOf(monitors[0]) })
            .update({ snoozed_until: toSqlDateTime(new Date(START + 60 * MINUTE)) });
        await engine.onSilenced("user-a");

        const [first] = await sessions();
        assert.strictEqual(first.end_reason, "snoozed");
        assert.strictEqual(sent[0].spec.state, "snoozed");

        advance(30 * MINUTE);
        await engine.tick();
        assert.strictEqual((await sessions()).length, 1);

        advance(31 * MINUTE);
        sent = [];
        await engine.tick();

        const all = await sessions();
        assert.strictEqual(all.length, 2);
        assert.strictEqual(all[1].stage, 1);
        assert.strictEqual(all[1].notification_id, notificationId);
        assert.strictEqual(sent.length, 1);
        assert.strictEqual(sent[0].spec.ring, true);
        assert.strictEqual(sent[0].spec.stage, 1);
    });

    test("resolve of the only incident ends the session as recovered", async () => {
        await open(monitors[0]);
        const [session] = await sessions();

        const result = await engine.resolve({ incidentKey: keyOf(monitors[0]), monitorId: monitors[0] });

        assert.deepStrictEqual(result, { wasAlarm: true, replaceTag: `alarm-${session.id}` });
        const [ended] = await sessions();
        assert.strictEqual(ended.end_reason, "recovered");
    });

    test("resolve of one of two incidents keeps the session", async () => {
        await open(monitors[0]);
        await open(monitors[1]);
        sent = [];

        const result = await engine.resolve({ incidentKey: keyOf(monitors[0]), monitorId: monitors[0] });

        assert.deepStrictEqual(result, { wasAlarm: true, replaceTag: null });
        const [session] = await sessions();
        assert.strictEqual(session.ended_at, null);
        assert.strictEqual(sent.length, 1);
        assert.strictEqual(sent[0].spec.ring, false);
        assert.strictEqual(sent[0].spec.title, `Monitor ${monitors[1]} is down`);
    });

    test("resolve of an unknown key", async () => {
        assert.deepStrictEqual(await engine.resolve({ incidentKey: "999@2026-12-03 08:59:00.000", monitorId: 0 }), { wasAlarm: false, replaceTag: null });
    });

    test("resolve of the last incident after an acknowledgement still returns the session tag", async () => {
        await open(monitors[0]);
        const [session] = await sessions();
        await acknowledge({ userId: "user-a", incidentKey: keyOf(monitors[0]) });
        await engine.onSilenced("user-a");

        const result = await engine.resolve({ incidentKey: keyOf(monitors[0]), monitorId: monitors[0] });

        assert.deepStrictEqual(result, { wasAlarm: true, replaceTag: `alarm-${session.id}` });
    });

    test("gives up after 30 minutes", async () => {
        await open(monitors[0]);
        sent = [];

        advance(30 * MINUTE);
        await engine.tick();

        const [session] = await sessions();
        assert.strictEqual(session.end_reason, "gave_up");
        assert.strictEqual(sent.length, 1);
        assert.strictEqual(sent[0].spec.state, "gave_up");
        assert.strictEqual(sent[0].spec.ring, false);
        const incident = await R.knex("alarm_incident").first();
        assert.ok(incident.muted_at);

        advance(10 * MINUTE);
        await engine.tick();
        assert.strictEqual((await sessions()).length, 1);
        assert.strictEqual(sent.length, 1);
    });

    test("an unconfirmed ring is resent once through the system", async () => {
        await open(monitors[0]);
        sent = [];

        advance(19 * SECOND);
        await engine.tick();
        assert.strictEqual(sent.length, 0);

        advance(1 * SECOND);
        await engine.tick();
        assert.strictEqual(sent.length, 1);
        assert.strictEqual(sent[0].options.androidForm, "system");
        assert.deepStrictEqual(sent[0].options.deviceIds, [deviceIds["user-a"]]);
        assert.strictEqual(sent[0].spec.ring, true);

        advance(10 * SECOND);
        await engine.tick();
        assert.strictEqual(sent.length, 1);
    });

    test("receipt marks a ring received so no fallback is sent", async () => {
        await open(monitors[0]);
        const [session] = await sessions();
        sent = [];

        assert.strictEqual(await engine.receipt({ userId: "user-a", deviceId: deviceIds["user-a"], sessionId: session.id, stage: 1 }), true);
        assert.strictEqual(await engine.receipt({ userId: "user-b", deviceId: deviceIds["user-a"], sessionId: session.id, stage: 1 }), false);
        assert.strictEqual(await engine.receipt({ userId: "user-a", deviceId: deviceIds["user-a"], sessionId: session.id, stage: 9 }), false);

        advance(30 * SECOND);
        await engine.tick();
        assert.strictEqual(sent.length, 0);
    });

    test("getState reports the session and incidents through acknowledgement and recovery", async () => {
        assert.deepStrictEqual(await engine.getState("user-a"), { session: null, incidents: [] });

        await open(monitors[0]);
        const [session] = await sessions();
        let state = await engine.getState("user-a");
        assert.strictEqual(state.session.id, session.id);
        assert.strictEqual(state.session.stage, 1);
        assert.strictEqual(state.incidents.length, 1);
        assert.strictEqual(state.incidents[0].incidentKey, keyOf(monitors[0]));
        assert.strictEqual(state.incidents[0].monitorName, `Monitor ${monitors[0]}`);
        assert.strictEqual(state.incidents[0].ringing, true);
        assert.strictEqual(state.incidents[0].ackedAt, null);

        await acknowledge({ userId: "user-a", incidentKey: keyOf(monitors[0]) });
        await engine.onSilenced("user-a");
        state = await engine.getState("user-a");
        assert.strictEqual(state.session, null);
        assert.strictEqual(state.incidents[0].ringing, false);
        assert.ok(state.incidents[0].ackedAt);

        await engine.resolve({ incidentKey: keyOf(monitors[0]), monitorId: monitors[0] });
        assert.deepStrictEqual(await engine.getState("user-a"), { session: null, incidents: [] });
    });

    test("activeIncidentKeys lists the incidents that are still ringing", async () => {
        await open(monitors[0]);
        await open(monitors[1]);
        await acknowledge({ userId: "user-a", incidentKey: keyOf(monitors[0]) });
        const [session] = await sessions();

        assert.deepStrictEqual(await engine.activeIncidentKeys("user-a", session.id), [keyOf(monitors[1])]);
    });

    test("emitState is called after open, onSilenced and resolve", async () => {
        await open(monitors[0]);
        assert.strictEqual(emitted.length, 1);
        assert.strictEqual(emitted[0].userId, "user-a");
        assert.strictEqual(emitted[0].state.incidents.length, 1);

        await acknowledge({ userId: "user-a", incidentKey: keyOf(monitors[0]) });
        await engine.onSilenced("user-a");
        assert.strictEqual(emitted.length, 2);

        await engine.resolve({ incidentKey: keyOf(monitors[0]), monitorId: monitors[0] });
        assert.strictEqual(emitted.length, 3);
        assert.deepStrictEqual(emitted[2].state, { session: null, incidents: [] });
    });

    test("a sender that throws does not make open throw", async () => {
        sendBehavior = async () => {
            throw new Error("push is down");
        };

        const result = await open(monitors[0]);

        assert.strictEqual(result.status, "rang");
        assert.strictEqual(result.delivery.delivered, 0);
        assert.strictEqual(result.delivery.firstError, "push is down");
    });

    test("tick does not throw when the sender throws", async () => {
        await open(monitors[0]);
        sendBehavior = async () => {
            throw new Error("push is down");
        };

        advance(60 * SECOND);
        await engine.tick();
        advance(30 * SECOND);
        await engine.tick();

        assert.ok(sent.length > 1);
    });

    describe("paused and maintenance monitors", () => {
        /**
         * @param {number} monitorId Monitor id
         * @param {number} status Heartbeat status
         * @param {string} time UTC time as text
         * @returns {Promise<number[]>} Inserted ids
         */
        const beat = (monitorId, status, time) =>
            R.knex("heartbeat").insert({ monitor_id: monitorId, status, time, msg: "", important: false, ping: 1 });

        test("a paused monitor does not ring and the session is cleared", async () => {
            await open(monitors[0]);
            await confirmRings();
            sent = [];

            await R.knex("monitor").where({ id: monitors[0] }).update({ active: false });
            advance(60 * SECOND);
            await engine.tick();

            assert.strictEqual(sent.length, 0);
            const [session] = await sessions();
            assert.strictEqual(session.end_reason, "cleared");
        });

        test("a resumed monitor with an open incident rings again", async () => {
            await open(monitors[0]);
            await R.knex("monitor").where({ id: monitors[0] }).update({ active: false });
            advance(60 * SECOND);
            await engine.tick();
            sent = [];

            await R.knex("monitor").where({ id: monitors[0] }).update({ active: true });
            advance(5 * SECOND);
            await engine.tick();

            assert.strictEqual((await sessions()).length, 2);
            assert.strictEqual(sent.length, 1);
            assert.strictEqual(sent[0].spec.stage, 1);
            assert.strictEqual(sent[0].spec.ring, true);
        });

        test("a monitor in maintenance does not ring", async () => {
            await open(monitors[0]);
            await confirmRings();
            sent = [];

            await beat(monitors[0], 0, "2026-12-03 08:59:00");
            await beat(monitors[0], 3, "2026-12-03 09:00:30");
            advance(60 * SECOND);
            await engine.tick();

            assert.strictEqual(sent.length, 0);
            assert.ok((await sessions())[0].ended_at);
        });

        test("a newer down heartbeat after maintenance rings again", async () => {
            await open(monitors[0]);
            await beat(monitors[0], 3, "2026-12-03 09:00:30");
            advance(60 * SECOND);
            await engine.tick();
            sent = [];

            await beat(monitors[0], 0, "2026-12-03 09:05:00");
            advance(5 * SECOND);
            await engine.tick();

            assert.strictEqual((await sessions()).length, 2);
            assert.strictEqual(sent.length, 1);
            assert.strictEqual(sent[0].spec.stage, 1);
        });

        test("a due ring lists only the monitor that is not paused", async () => {
            await open(monitors[0]);
            await open(monitors[1]);
            await confirmRings();
            sent = [];

            await R.knex("monitor").where({ id: monitors[0] }).update({ active: false });
            advance(60 * SECOND);
            await engine.tick();

            assert.strictEqual(sent.length, 1);
            assert.strictEqual(sent[0].spec.stage, 2);
            assert.strictEqual(sent[0].spec.title, `Monitor ${monitors[1]} is down`);
            assert.strictEqual(sent[0].spec.payload.count, 1);
        });

        test("getState reports ringing only for the monitor that is not paused", async () => {
            await open(monitors[0]);
            await open(monitors[1]);
            await R.knex("monitor").where({ id: monitors[0] }).update({ active: false });

            const state = await engine.getState("user-a");

            assert.strictEqual(state.incidents.find((i) => i.monitorId === monitors[0]).ringing, false);
            assert.strictEqual(state.incidents.find((i) => i.monitorId === monitors[1]).ringing, true);
        });
    });

    describe("life of an outage", () => {
        /**
         * @param {number} monitorId Monitor id
         * @param {number} status Heartbeat status
         * @param {number} offsetMs Time relative to the fake clock
         * @returns {Promise<number[]>} Inserted ids
         */
        const beatAt = (monitorId, status, offsetMs) =>
            R.knex("heartbeat").insert({
                monitor_id: monitorId,
                status,
                time: toSqlDateTime(new Date(clock + offsetMs)),
                msg: "",
                important: false,
                ping: 1,
            });

        test("open is known when the monitor already has an open incident under another key", async () => {
            await open(monitors[0]);
            sent = [];

            const result = await open(monitors[0], { incidentKey: `${monitors[0]}@2026-12-03 08:30:00.000` });

            assert.strictEqual(result.status, "known");
            assert.strictEqual(sent.length, 0);
            assert.strictEqual((await R.knex("alarm_incident")).length, 1);
        });

        test("older maintenance or up heartbeats do not affect a new incident", async () => {
            for (const status of [3, 1]) {
                await R.knex("alarm_ring").del();
                await R.knex("alarm_session").del();
                await R.knex("alarm_incident").del();
                await R.knex("heartbeat").del();
                sent = [];
                await beatAt(monitors[0], status, -60 * SECOND);

                const result = await open(monitors[0]);

                assert.strictEqual(result.status, "rang");
                assert.strictEqual(sent.length, 1);
                assert.strictEqual(sent[0].spec.stage, 1);
                assert.strictEqual(sent[0].spec.title, `Monitor ${monitors[0]} is down`);
            }
        });

        test("resolve closes the monitor's incident even when the key does not match", async () => {
            await open(monitors[0]);
            const [session] = await sessions();

            const result = await engine.resolve({ incidentKey: `${monitors[0]}@2026-12-03 08:59:00`, monitorId: monitors[0] });

            assert.deepStrictEqual(result, { wasAlarm: true, replaceTag: `alarm-${session.id}` });
            assert.strictEqual((await sessions())[0].end_reason, "recovered");
        });

        test("resolve with no open rows does nothing", async () => {
            const result = await engine.resolve({ incidentKey: keyOf(monitors[0]), monitorId: monitors[0] });

            assert.deepStrictEqual(result, { wasAlarm: false, replaceTag: null });
            assert.strictEqual(sent.length, 0);
        });

        test("tick resolves an incident whose monitor came back up and sends one recovery", async () => {
            await open(monitors[0]);
            const [session] = await sessions();
            await confirmRings();
            sent = [];

            await beatAt(monitors[0], 1, 30 * SECOND);
            advance(30 * SECOND);
            await engine.tick();

            assert.strictEqual((await sessions())[0].end_reason, "recovered");
            const recoveries = sent.filter((s) => s.spec.type === "recovery");
            assert.strictEqual(recoveries.length, 1);
            assert.strictEqual(recoveries[0].spec.tag, `alarm-${session.id}`);
            assert.strictEqual(sent.length, 1);
            assert.deepStrictEqual(await engine.getState("user-a"), { session: null, incidents: [] });
        });

        test("an up heartbeat at or before opened_at does not resolve the incident", async () => {
            await open(monitors[0]);
            await confirmRings();
            sent = [];

            await beatAt(monitors[0], 1, 0);
            advance(5 * SECOND);
            await engine.tick();

            assert.strictEqual(sent.length, 0);
            assert.strictEqual((await sessions())[0].ended_at, null);
            assert.strictEqual((await engine.getState("user-a")).incidents.length, 1);
        });

        test("maintenance clears the session, and a later up resolves without a new session", async () => {
            await open(monitors[0]);
            await confirmRings();

            await beatAt(monitors[0], 3, 30 * SECOND);
            advance(60 * SECOND);
            await engine.tick();
            assert.strictEqual((await sessions())[0].end_reason, "cleared");

            await beatAt(monitors[0], 1, 90 * SECOND);
            advance(30 * SECOND);
            await engine.tick();

            assert.strictEqual((await sessions()).length, 1);
            assert.deepStrictEqual(await engine.getState("user-a"), { session: null, incidents: [] });
        });

        test("with two alarming monitors a recovery resolves only its own", async () => {
            await open(monitors[0]);
            await open(monitors[1]);
            await confirmRings();
            sent = [];

            await beatAt(monitors[0], 1, 30 * SECOND);
            advance(30 * SECOND);
            await engine.tick();

            assert.strictEqual((await sessions())[0].ended_at, null);
            const recoveries = sent.filter((s) => s.spec.type === "recovery");
            assert.strictEqual(recoveries.length, 1);
            assert.strictEqual(recoveries[0].spec.tag, keyOf(monitors[0]));
            const state = await engine.getState("user-a");
            assert.deepStrictEqual(state.incidents.map((i) => i.monitorId), [monitors[1]]);
        });

        test("activeIncidentKeys only answers for the active session", async () => {
            await open(monitors[0]);
            const [session] = await sessions();

            assert.deepStrictEqual(await engine.activeIncidentKeys("user-a", session.id), [keyOf(monitors[0])]);
            assert.deepStrictEqual(await engine.activeIncidentKeys("user-a", session.id + 1), []);
        });
    });

    describe("monitors inside a paused group", () => {
        /**
         * @param {?number} parent Parent group id
         * @returns {Promise<number>} Id of a new group
         */
        const makeGroup = async (parent = null) => {
            const [id] = await R.knex("monitor").insert({ name: "Group", user_id: "user-a", type: "group", active: true, parent });
            return id;
        };
        const setActive = (id, active) => R.knex("monitor").where({ id }).update({ active });
        const attach = (id, parent) => R.knex("monitor").where({ id }).update({ parent });

        test("a paused parent group stops the ringing and clears the session", async () => {
            const group = await makeGroup();
            await attach(monitors[0], group);
            await open(monitors[0]);
            await confirmRings();
            sent = [];

            await setActive(group, false);
            advance(60 * SECOND);
            await engine.tick();

            assert.strictEqual(sent.length, 0);
            assert.strictEqual((await sessions())[0].end_reason, "cleared");
        });

        test("a resumed group rings again while the incident is open", async () => {
            const group = await makeGroup();
            await attach(monitors[0], group);
            await open(monitors[0]);
            await setActive(group, false);
            advance(60 * SECOND);
            await engine.tick();
            sent = [];

            await setActive(group, true);
            advance(5 * SECOND);
            await engine.tick();

            assert.strictEqual((await sessions()).length, 2);
            assert.strictEqual(sent.length, 1);
            assert.strictEqual(sent[0].spec.stage, 1);
        });

        test("a paused grandparent also stops the ringing", async () => {
            const grandparent = await makeGroup();
            const parent = await makeGroup(grandparent);
            await attach(monitors[0], parent);
            await open(monitors[0]);
            await confirmRings();
            sent = [];

            await setActive(grandparent, false);
            advance(60 * SECOND);
            await engine.tick();

            assert.strictEqual(sent.length, 0);
            assert.strictEqual((await sessions())[0].end_reason, "cleared");
        });

        test("a due ring lists only the monitor that is not in a paused group", async () => {
            const group = await makeGroup();
            await attach(monitors[0], group);
            await open(monitors[0]);
            await open(monitors[1]);
            await confirmRings();
            sent = [];

            await setActive(group, false);
            advance(60 * SECOND);
            await engine.tick();

            assert.strictEqual(sent.length, 1);
            assert.strictEqual(sent[0].spec.stage, 2);
            assert.strictEqual(sent[0].spec.payload.count, 1);
            assert.strictEqual(sent[0].spec.title, `Monitor ${monitors[1]} is down`);
        });

        test("getState reports ringing false for a monitor in a paused group", async () => {
            const group = await makeGroup();
            await attach(monitors[0], group);
            await open(monitors[0]);
            await open(monitors[1]);
            await setActive(group, false);

            const state = await engine.getState("user-a");

            assert.strictEqual(state.incidents.find((i) => i.monitorId === monitors[0]).ringing, false);
            assert.strictEqual(state.incidents.find((i) => i.monitorId === monitors[1]).ringing, true);
        });
    });
});
