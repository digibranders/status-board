const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const ack = require("../../server/mobile/ack");
const delivery = require("../../server/mobile/delivery");

const testDb = new TestDB("./data/test-mobile-ack");

/**
 * @param {string} id User id
 * @returns {Promise<void>}
 */
async function insertUser(id) {
    const now = new Date().toISOString();
    await R.knex("better_auth_user").insert({
        id,
        name: id,
        email: `${id}@noreply.status-board.internal`,
        emailVerified: false,
        createdAt: now,
        updatedAt: now,
    });
}

/**
 * @param {string} userId Owner
 * @param {string} name Monitor name
 * @returns {Promise<number>} Monitor id
 */
async function insertMonitor(userId, name) {
    const [id] = await R.knex("monitor").insert({ name, user_id: userId, type: "http", url: "https://example.com" });
    return id;
}

describe("incident acknowledgement", () => {
    let monitorId;
    let otherMonitorId;
    const startedAt = "2026-12-03 09:14:02.000";

    before(async () => {
        await testDb.create();
        await insertUser("user-a");
        await insertUser("user-b");
        monitorId = await insertMonitor("user-a", "Payments API");
        otherMonitorId = await insertMonitor("user-b", "Other");
    });

    after(async () => {
        await testDb.destroy();
    });

    test("parseIncidentKey() splits the monitor id from the start time", () => {
        assert.deepStrictEqual(ack.parseIncidentKey("12@2026-12-03 09:14:02.000"), {
            monitorId: 12,
            startedAt: "2026-12-03 09:14:02.000",
        });
        assert.throws(() => ack.parseIncidentKey("nonsense"), /incident key/);
        assert.throws(() => ack.parseIncidentKey("x@2026-12-03"), /incident key/);
    });

    test("acknowledge() records who acknowledged and when", async () => {
        const key = `${monitorId}@${startedAt}`;
        const state = await ack.acknowledge({ userId: "user-a", incidentKey: key });

        assert.strictEqual(state.incidentKey, key);
        assert.strictEqual(state.ackedBy, "user-a");
        assert.ok(state.ackedAt);
    });

    test("acknowledge() keeps the first acknowledgement when called again", async () => {
        const key = `${monitorId}@2026-12-03 10:00:00.000`;
        const first = await ack.acknowledge({ userId: "user-a", incidentKey: key });
        const second = await ack.acknowledge({ userId: "user-a", incidentKey: key });

        assert.strictEqual(second.ackedAt, first.ackedAt);
        const rows = await R.getAll("SELECT id FROM incident_ack WHERE incident_key = ?", [key]);
        assert.strictEqual(rows.length, 1);
    });

    test("acknowledge() refuses a monitor that belongs to someone else", async () => {
        await assert.rejects(
            ack.acknowledge({ userId: "user-a", incidentKey: `${otherMonitorId}@${startedAt}` }),
            /Monitor not found/
        );
    });

    test("isSilenced() is true after an acknowledgement and false for an unknown incident", async () => {
        assert.strictEqual(await ack.isSilenced(`${monitorId}@${startedAt}`), true);
        assert.strictEqual(await ack.isSilenced(`${monitorId}@2030-01-01 00:00:00.000`), false);
    });

    test("snooze() silences the incident until the snooze ends", async () => {
        const key = `${monitorId}@2026-12-03 11:00:00.000`;
        const state = await ack.snooze({ userId: "user-a", incidentKey: key, minutes: 60 });

        assert.ok(state.snoozedUntil);
        assert.strictEqual(await ack.isSilenced(key), true);
        assert.strictEqual(await ack.isSilenced(key, new Date(Date.now() + 61 * 60 * 1000)), false);
    });

    test("snooze() rejects a length outside one minute to one day", async () => {
        const key = `${monitorId}@2026-12-03 12:00:00.000`;
        await assert.rejects(ack.snooze({ userId: "user-a", incidentKey: key, minutes: 0 }), /minutes/);
        await assert.rejects(ack.snooze({ userId: "user-a", incidentKey: key, minutes: 1441 }), /minutes/);
    });
});

describe("delivery log", () => {
    let monitorId;
    let notificationId;

    before(async () => {
        await testDb.create();
        await insertUser("user-a");
        monitorId = await insertMonitor("user-a", "Payments API");
        [notificationId] = await R.knex("notification").insert({ name: "Phone push", user_id: "user-a", config: "{}" });
    });

    after(async () => {
        await testDb.destroy();
    });

    test("recordDelivery() stores the outcome and listDeliveries() returns it with the channel name", async () => {
        const incidentKey = `${monitorId}@2026-12-03 09:14:02.000`;
        await delivery.recordDelivery({
            result: { notificationId, name: "Phone push", status: "ok", latencyMs: 212 },
            monitorId,
            incidentKey,
            kind: "down",
        });
        await delivery.recordDelivery({
            result: { notificationId, name: "Phone push", status: "error", error: "SMTP refused", latencyMs: 80 },
            monitorId,
            incidentKey,
            kind: "down",
        });

        const rows = await delivery.listDeliveries({ incidentKey });
        assert.strictEqual(rows.length, 2);
        assert.strictEqual(rows[0].status, "error");
        assert.strictEqual(rows[0].error, "SMTP refused");
        assert.strictEqual(rows[0].name, "Phone push");
        assert.strictEqual(rows[1].latency_ms, 212);
    });
});
