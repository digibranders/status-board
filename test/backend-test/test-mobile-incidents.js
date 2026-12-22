const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const { getIncidentFeed, findOutageStart } = require("../../server/mobile/incidents");
const { acknowledge } = require("../../server/mobile/ack");
const { backfill } = require("../../db/knex_migrations/2026-12-25-0000-outages");

const testDb = new TestDB("./data/test-mobile-incidents");

const DOWN = 0;
const UP = 1;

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
 * @param {string} userId Owner
 * @param {string} name Monitor name
 * @param {string} severity Severity
 * @returns {Promise<number>} Monitor id
 */
async function insertMonitor(userId, name, severity = "normal") {
    const [id] = await R.knex("monitor").insert({ name, user_id: userId, type: "http", url: "https://example.com", severity });
    return id;
}

/**
 * @param {number} monitorId Monitor id
 * @param {number} status 0 down, 1 up
 * @param {string} time Heartbeat time
 * @param {string} msg Message
 * @param {boolean} important Is this a state change?
 * @returns {Promise<void>}
 */
async function beat(monitorId, status, time, msg, important = true) {
    await R.knex("heartbeat").insert({ monitor_id: monitorId, status, time, msg, important, ping: 100 });
}

const recent = (daysAgo, clock) => {
    const date = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
    return `${date.toISOString().slice(0, 10)} ${clock}`;
};

describe("getIncidentFeed()", () => {
    let payments;
    let storefront;
    let foreign;

    before(async () => {
        await testDb.create();
        await insertUser("user-a");
        await insertUser("user-b");
        payments = await insertMonitor("user-a", "Payments API", "critical");
        storefront = await insertMonitor("user-a", "Storefront");
        foreign = await insertMonitor("user-b", "Not mine");

        await beat(storefront, DOWN, recent(2, "22:40:00.000"), "Connection refused");
        await beat(storefront, UP, recent(2, "22:42:00.000"), "200 - OK");
        await beat(payments, DOWN, recent(1, "09:12:00.000"), "HTTP 502");
        await beat(payments, DOWN, recent(1, "09:13:00.000"), "HTTP 502", false);
        await beat(payments, UP, recent(1, "09:19:00.000"), "200 - OK");
        await beat(payments, DOWN, recent(0, "00:01:00.000"), "Timeout after 10 s");
        await beat(foreign, DOWN, recent(1, "08:00:00.000"), "should not appear");
        await beat(storefront, DOWN, recent(200, "10:00:00.000"), "long ago");
        await beat(storefront, UP, recent(200, "10:05:00.000"), "long ago");
        await backfill(R.knex);
    });

    after(async () => {
        await testDb.destroy();
    });

    test("lists outages newest first with the monitor name, severity and cause", async () => {
        const { incidents } = await getIncidentFeed({ userId: "user-a" });

        assert.deepStrictEqual(
            incidents.map((i) => [i.monitorName, i.cause, i.resolvedAt === null]),
            [
                ["Payments API", "Timeout after 10 s", true],
                ["Payments API", "HTTP 502", false],
                ["Storefront", "Connection refused", false],
                ["Storefront", "long ago", false],
            ]
        );
        assert.strictEqual(incidents[0].severity, "critical");
        assert.strictEqual(incidents[0].incidentKey, `${payments}@${incidents[0].startedAt}`);
    });

    test("ignores heartbeats that are not state changes and other users' monitors", async () => {
        const { incidents } = await getIncidentFeed({ userId: "user-a" });

        assert.ok(!incidents.some((i) => i.monitorId === foreign));
        assert.strictEqual(incidents.filter((i) => i.monitorId === payments).length, 2);
    });

    test("filters by open and resolved state", async () => {
        const open = await getIncidentFeed({ userId: "user-a", state: "open" });
        const resolved = await getIncidentFeed({ userId: "user-a", state: "resolved" });

        assert.strictEqual(open.incidents.length, 1);
        assert.strictEqual(resolved.incidents.length, 3);
    });

    test("includes who acknowledged an outage", async () => {
        const { incidents } = await getIncidentFeed({ userId: "user-a", state: "open" });
        await acknowledge({ userId: "user-a", incidentKey: incidents[0].incidentKey });

        const after = await getIncidentFeed({ userId: "user-a", state: "open" });
        assert.strictEqual(after.incidents[0].ackedBy, "user-a");
        assert.ok(after.incidents[0].ackedAt);
    });

    test("pages through the feed with limit and before", async () => {
        const first = await getIncidentFeed({ userId: "user-a", limit: 2 });
        assert.strictEqual(first.incidents.length, 2);
        assert.ok(first.nextBefore);

        const second = await getIncidentFeed({ userId: "user-a", limit: 2, before: first.nextBefore });
        assert.strictEqual(second.incidents.length, 2);
        assert.strictEqual(second.incidents[0].monitorName, "Storefront");
        assert.strictEqual(second.nextBefore, null);
    });

    test("returns an empty feed for a user with no monitors", async () => {
        await insertUser("user-c");
        assert.deepStrictEqual(await getIncidentFeed({ userId: "user-c" }), { incidents: [], nextBefore: null });
    });
});

describe("findOutageStart()", () => {
    let monitorId;

    before(async () => {
        await testDb.create();
        await insertUser("user-a");
        monitorId = await insertMonitor("user-a", "Payments API");
        await beat(monitorId, DOWN, "2026-12-01 08:00:00.000", "old outage");
        await beat(monitorId, UP, "2026-12-01 08:05:00.000", "ok");
        await beat(monitorId, DOWN, "2026-12-03 09:14:02.000", "current outage");
        await beat(monitorId, DOWN, "2026-12-03 09:20:00.000", "still down", false);
    });

    after(async () => {
        await testDb.destroy();
    });

    test("returns the current beat when it is the state change that opened the outage", async () => {
        assert.strictEqual(
            await findOutageStart({ monitorId, beatTime: "2026-12-03 09:14:02.000", important: true }),
            "2026-12-03 09:14:02.000"
        );
    });

    test("returns the time of the Down beat that opened the outage when the current beat is a repeat", async () => {
        assert.strictEqual(
            await findOutageStart({ monitorId, beatTime: "2026-12-03 09:40:00.000", important: false }),
            "2026-12-03 09:14:02.000"
        );
    });

    test("falls back to the current beat when no outage was ever recorded", async () => {
        const other = await insertMonitor("user-a", "Fresh");
        assert.strictEqual(
            await findOutageStart({ monitorId: other, beatTime: "2026-12-03 09:40:00.000", important: false }),
            "2026-12-03 09:40:00.000"
        );
    });
});
