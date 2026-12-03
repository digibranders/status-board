// A timezone far from UTC, so a timestamp written in local time instead of UTC cannot pass by luck
process.env.TZ = "Asia/Kolkata";

const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const devices = require("../../server/mobile/devices");

const testDb = new TestDB("./data/test-mobile-devices");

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

const base = { platform: "android", deviceName: "Pixel 9", appVersion: "1.0.0", osVersion: "16", capabilities: {} };

describe("mobile devices", () => {
    before(async () => {
        await testDb.create();
        await insertUser("user-a");
        await insertUser("user-b");
    });

    after(async () => {
        await testDb.destroy();
    });

    test("registerDevice() stores the device and returns parsed capabilities", async () => {
        const device = await devices.registerDevice({
            ...base,
            userId: "user-a",
            pushToken: "token-1",
            capabilities: { criticalAlerts: true },
        });

        assert.strictEqual(device.user_id, "user-a");
        assert.strictEqual(device.push_token, "token-1");
        assert.deepStrictEqual(device.capabilities, { criticalAlerts: true });
        assert.strictEqual(device.enabled, true);
    });

    test("registerDevice() updates the existing row when the same token registers again", async () => {
        const first = await devices.registerDevice({ ...base, userId: "user-a", pushToken: "token-2" });
        const second = await devices.registerDevice({
            ...base,
            userId: "user-a",
            pushToken: "token-2",
            deviceName: "Pixel 9 Pro",
        });

        assert.strictEqual(second.id, first.id);
        assert.strictEqual(second.device_name, "Pixel 9 Pro");
        const rows = await R.getAll("SELECT id FROM mobile_device WHERE push_token = ?", ["token-2"]);
        assert.strictEqual(rows.length, 1);
    });

    test("registerDevice() moves a token to the user who signed in on the phone last", async () => {
        await devices.registerDevice({ ...base, userId: "user-a", pushToken: "token-3" });
        const moved = await devices.registerDevice({ ...base, userId: "user-b", pushToken: "token-3" });

        assert.strictEqual(moved.user_id, "user-b");
    });

    test("registerDevice() rejects an unknown platform and an empty token", async () => {
        await assert.rejects(
            devices.registerDevice({ ...base, platform: "windows", userId: "user-a", pushToken: "t" }),
            /platform/
        );
        await assert.rejects(devices.registerDevice({ ...base, userId: "user-a", pushToken: "  " }), /push token/);
    });

    test("registerDevice() creates one default Phone push channel per user", async () => {
        await devices.registerDevice({ ...base, userId: "user-a", pushToken: "token-4" });
        await devices.registerDevice({ ...base, userId: "user-a", pushToken: "token-5" });

        const rows = await R.getAll("SELECT * FROM notification WHERE user_id = ?", ["user-a"]);
        const channels = rows.filter((row) => JSON.parse(row.config).type === "MobilePush");
        assert.strictEqual(channels.length, 1);
        assert.strictEqual(Boolean(channels[0].is_default), true);
        assert.strictEqual(channels[0].name, "Phone push");

        const other = await R.getAll("SELECT * FROM notification WHERE user_id = ?", ["user-b"]);
        assert.strictEqual(other.filter((row) => JSON.parse(row.config).type === "MobilePush").length, 1);
    });

    test("listDevices() returns only the devices of that user", async () => {
        const list = await devices.listDevices("user-b");
        assert.ok(list.length >= 1);
        assert.ok(list.every((device) => device.user_id === "user-b"));
    });

    test("getEnabledDevices() leaves out disabled devices", async () => {
        const device = await devices.registerDevice({ ...base, userId: "user-a", pushToken: "token-6" });
        await R.exec("UPDATE mobile_device SET enabled = 0 WHERE id = ?", [device.id]);

        const enabled = await devices.getEnabledDevices("user-a");
        assert.ok(!enabled.some((d) => d.id === device.id));
    });

    test("removeDevice() deletes only the caller's own device", async () => {
        const device = await devices.registerDevice({ ...base, userId: "user-a", pushToken: "token-7" });

        assert.strictEqual(await devices.removeDevice("user-b", device.id), false);
        assert.strictEqual(await devices.removeDevice("user-a", device.id), true);
        assert.strictEqual(await R.getRow("SELECT id FROM mobile_device WHERE id = ?", [device.id]), null);
    });

    test("removeDeviceByToken() deletes a dead token", async () => {
        await devices.registerDevice({ ...base, userId: "user-a", pushToken: "token-8" });
        await devices.removeDeviceByToken("token-8");

        assert.strictEqual(await R.getRow("SELECT id FROM mobile_device WHERE push_token = ?", ["token-8"]), null);
    });

    test("recordPushResult() sets the last delivery time only on success", async () => {
        const device = await devices.registerDevice({ ...base, userId: "user-a", pushToken: "token-9" });

        await devices.recordPushResult(device.id, false);
        assert.strictEqual((await R.getRow("SELECT * FROM mobile_device WHERE id = ?", [device.id])).last_push_ok_at, null);

        await devices.recordPushResult(device.id, true);
        assert.ok((await R.getRow("SELECT * FROM mobile_device WHERE id = ?", [device.id])).last_push_ok_at);
    });

    test("registerDevice() stores last_seen_at in UTC like every other timestamp in the database", async () => {
        const device = await devices.registerDevice({ ...base, userId: "user-a", pushToken: "token-utc" });

        const seen = Date.parse(`${device.last_seen_at.replace(" ", "T")}Z`);
        assert.ok(Math.abs(Date.now() - seen) < 5000, `last_seen_at ${device.last_seen_at} is not UTC`);
    });

    test("recordPushResult() stores last_push_ok_at in UTC", async () => {
        const device = await devices.registerDevice({ ...base, userId: "user-a", pushToken: "token-utc-2" });
        await devices.recordPushResult(device.id, true);

        const row = await R.getRow("SELECT last_push_ok_at FROM mobile_device WHERE id = ?", [device.id]);
        const delivered = Date.parse(`${row.last_push_ok_at.replace(" ", "T")}Z`);
        assert.ok(Math.abs(Date.now() - delivered) < 5000, `last_push_ok_at ${row.last_push_ok_at} is not UTC`);
    });
});
