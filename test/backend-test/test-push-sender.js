// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const TestDB = require("../mock-testdb");
const { R } = require("redbean-node");

const { createPushSender } = require("../../server/mobile/push-sender");
const { registerDevice } = require("../../server/mobile/devices");
const { buildAlertSpec, describeAlert } = require("../../server/mobile/push-payload");
const { FcmError } = require("../../server/mobile/fcm");
const { ApnsError } = require("../../server/mobile/apns");

const testDb = new TestDB("./data/test-push-sender");

const spec = buildAlertSpec(
    describeAlert({ msg: "m", monitorJSON: null, heartbeatJSON: null, meta: { kind: "test" } })
);
const SERVICE_ACCOUNT = { client_email: "x@y", private_key: "k" };
const APNS_CONFIG = { bundleId: "com.example.board" };

/**
 * @param {string} id User id
 * @returns {Promise<void>}
 */
async function insertUser(id) {
    const now = new Date().toISOString();
    await R.knex("better_auth_user").insert({ id, name: id, email: `${id}@x`, emailVerified: false, createdAt: now, updatedAt: now });
}

/**
 * @param {string} userId Owner
 * @param {string} platform ios or android
 * @param {string} token Push token
 * @returns {Promise<object>} Device
 */
function device(userId, platform, token) {
    return registerDevice({ userId, platform, pushToken: token, deviceName: token, capabilities: {} });
}

describe("push sender", () => {
    let fcmCalls;
    let apnsCalls;
    let failing;

    /**
     * @param {object} deps Overrides
     * @returns {{send: Function}} Sender with fake clients
     */
    function makeSender(deps = {}) {
        return createPushSender({
            loadServiceAccount: async () => SERVICE_ACCOUNT,
            loadApnsConfig: async () => APNS_CONFIG,
            createFcm: () => ({
                send: async (body) => {
                    fcmCalls.push(body);
                    if (failing[body.message.token]) {
                        throw failing[body.message.token];
                    }
                    return {};
                },
            }),
            createApns: () => ({
                send: async (request) => {
                    apnsCalls.push(request);
                    if (failing[request.token]) {
                        throw failing[request.token];
                    }
                    return {};
                },
                close: () => undefined,
            }),
            ...deps,
        });
    }

    before(async () => {
        await testDb.create();
        await insertUser("user-a");
        await insertUser("user-b");
        await insertUser("user-empty");
    });

    after(async () => {
        await testDb.destroy();
    });

    beforeEach(async () => {
        fcmCalls = [];
        apnsCalls = [];
        failing = {};
        await R.knex("mobile_device").del();
    });

    test("only the phones of the person on call are used, or all when those fail or do not exist", async () => {
        const phone = (accountId, pushToken) =>
            registerDevice({ userId: "user-a", accountId, platform: "android", pushToken, deviceName: pushToken, capabilities: {} });
        await R.knex("team_member").insert({ user_id: "user-b", owner_id: "user-a", role: "member", created_date: "2026-12-22 00:00:00" });
        await phone("user-a", "fcm-owner");
        await phone("user-b", "fcm-oncall");
        const tokens = async (onlyAccount) => {
            fcmCalls = [];
            const { delivered } = await makeSender().send("user-a", spec, { onlyAccount });
            return [delivered, ...fcmCalls.map(({ message }) => message.token).sort()];
        };
        assert.deepStrictEqual(await tokens("user-b"), [1, "fcm-oncall"]);
        assert.deepStrictEqual(await tokens(null), [2, "fcm-oncall", "fcm-owner"]);
        assert.deepStrictEqual(await tokens("someone-without-phone"), [2, "fcm-oncall", "fcm-owner"]);
        failing["fcm-oncall"] = new FcmError("UNAVAILABLE", "try later");
        assert.deepStrictEqual((await tokens("user-b"))[0], 1);
        assert.ok(fcmCalls.some(({ message }) => message.token === "fcm-owner"));
        await R.knex("team_member").delete();
    });

    test("sends an Android phone through FCM and an iPhone through APNs in one call", async () => {
        await device("user-a", "android", "fcm-1");
        await device("user-a", "ios", "apns-1");

        const result = await makeSender().send("user-a", spec);

        assert.strictEqual(result.total, 2);
        assert.strictEqual(result.delivered, 2);
        assert.strictEqual(result.firstError, null);
        assert.strictEqual(result.results.length, 2);
        assert.strictEqual(fcmCalls.length, 1);
        assert.strictEqual(apnsCalls.length, 1);
        assert.strictEqual(apnsCalls[0].token, "apns-1");
        assert.strictEqual(apnsCalls[0].headers["apns-topic"], "com.example.board");
    });

    test("only the given user's devices receive anything", async () => {
        await device("user-a", "android", "fcm-a");
        await device("user-b", "android", "fcm-b");

        await makeSender().send("user-a", spec);

        assert.deepStrictEqual(
            fcmCalls.map((call) => call.message.token),
            ["fcm-a"]
        );
    });

    test("androidForm system adds android.notification, the default does not", async () => {
        await device("user-a", "android", "fcm-1");
        const sender = makeSender();

        await sender.send("user-a", spec);
        await sender.send("user-a", spec, { androidForm: "system" });

        assert.strictEqual(fcmCalls[0].message.android.notification, undefined);
        assert.ok(fcmCalls[1].message.android.notification);
    });

    test("deviceIds restricts delivery", async () => {
        const first = await device("user-a", "android", "fcm-1");
        await device("user-a", "android", "fcm-2");

        const result = await makeSender().send("user-a", spec, { deviceIds: [first.id] });

        assert.strictEqual(result.total, 1);
        assert.deepStrictEqual(
            fcmCalls.map((call) => call.message.token),
            ["fcm-1"]
        );
    });

    test("dead tokens are deleted and other failures are kept", async () => {
        await device("user-a", "android", "fcm-dead");
        await device("user-a", "ios", "apns-dead");
        await device("user-a", "android", "fcm-flaky");
        failing["fcm-dead"] = new FcmError("UNREGISTERED", "gone");
        failing["apns-dead"] = new ApnsError("Unregistered", "gone");
        failing["fcm-flaky"] = new FcmError("UNAVAILABLE", "try later");

        const result = await makeSender().send("user-a", spec);

        assert.strictEqual(result.delivered, 0);
        assert.strictEqual(result.firstError, "gone");
        const left = await R.knex("mobile_device").select("push_token");
        assert.deepStrictEqual(
            left.map((row) => row.push_token),
            ["fcm-flaky"]
        );
    });

    test("sets last_push_ok_at after a success", async () => {
        const phone = await device("user-a", "android", "fcm-1");

        await makeSender().send("user-a", spec);

        const row = await R.knex("mobile_device").where({ id: phone.id }).first();
        assert.ok(row.last_push_ok_at);
    });

    test("an iPhone with no APNs config fails while the Android phone succeeds", async () => {
        await device("user-a", "android", "fcm-1");
        await device("user-a", "ios", "apns-1");

        const result = await makeSender({ loadApnsConfig: async () => null }).send("user-a", spec);

        assert.strictEqual(result.total, 2);
        assert.strictEqual(result.delivered, 1);
        assert.match(result.firstError, /APNs/);
        assert.strictEqual(result.results.find((r) => r.platform === "ios").ok, false);
        assert.strictEqual(result.results.find((r) => r.platform === "android").ok, true);
    });

    test("throws when neither credential is configured", async () => {
        await device("user-a", "android", "fcm-1");
        const sender = makeSender({ loadServiceAccount: async () => null, loadApnsConfig: async () => null });

        await assert.rejects(sender.send("user-a", spec), /Phone push is not configured/);
    });

    test("an unreadable Firebase key does not stop the iPhone and is named for the Android phone", async () => {
        await device("user-a", "android", "fcm-1");
        await device("user-a", "ios", "apns-1");
        const unreadable = async () => {
            throw new Error("The saved Firebase service account cannot be read");
        };

        const result = await makeSender({ loadServiceAccount: unreadable }).send("user-a", spec);

        assert.strictEqual(result.delivered, 1);
        assert.strictEqual(result.results.find((r) => r.platform === "ios").ok, true);
        assert.match(result.results.find((r) => r.platform === "android").error, /cannot be read/);
    });

    test("an unreadable key is the error when no other credential is configured", async () => {
        await device("user-a", "android", "fcm-1");
        const unreadable = async () => {
            throw new Error("The saved Firebase service account cannot be read");
        };

        await assert.rejects(makeSender({ loadServiceAccount: unreadable, loadApnsConfig: async () => null }).send("user-a", spec), /cannot be read/);
    });

    test("throws for a user without devices", async () => {
        await assert.rejects(makeSender().send("user-empty", spec), /No phone is registered/);
    });
});
