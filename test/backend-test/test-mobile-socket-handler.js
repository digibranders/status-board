const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");
const { generateKeyPairSync } = require("node:crypto");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const { mobileSocketHandler } = require("../../server/socket-handlers/mobile-socket-handler");
const { registerDevice } = require("../../server/mobile/devices");

const testDb = new TestDB("./data/test-mobile-socket");

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const accountJson = JSON.stringify({
    project_id: "kestrel-alerts",
    client_email: "push@kestrel-alerts.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
});

/**
 * A socket that records handlers so a test can call them like Socket.IO would.
 * @param {?{id: string, role: string}} user Signed in user, or null
 * @returns {{socket: object, emit: (event: string, ...args: any[]) => Promise<object>}} Fake socket and a caller
 */
function fakeSocket(user) {
    const handlers = {};
    const socket = {
        session: user ? { user } : undefined,
        userID: user?.id,
        on: (event, handler) => {
            handlers[event] = handler;
        },
    };
    mobileSocketHandler(socket);
    return {
        socket,
        emit: (event, ...args) => new Promise((resolve) => handlers[event](...args, resolve)),
    };
}

describe("mobile socket handler", () => {
    before(async () => {
        await testDb.create();
        const now = new Date().toISOString();
        for (const id of ["admin-1", "member-1"]) {
            await R.knex("better_auth_user").insert({ id, name: id, email: `${id}@x`, emailVerified: false, createdAt: now, updatedAt: now });
        }
    });

    after(async () => {
        await testDb.destroy();
    });

    test("every event refuses a socket that is not logged in", async () => {
        const { emit } = fakeSocket(null);
        for (const [event, args] of [
            ["getMobilePushStatus", []],
            ["saveMobilePushServiceAccount", [accountJson]],
            ["clearMobilePushServiceAccount", []],
            ["saveMobileApnsConfig", [{}]],
            ["clearMobileApnsConfig", []],
            ["removeMobileDevice", [1]],
        ]) {
            const result = await emit(event, ...args);
            assert.strictEqual(result.ok, false, event);
            assert.match(result.msg, /not logged in/);
        }
    });

    test("getMobilePushStatus returns the credential status and the caller's devices", async () => {
        await registerDevice({ userId: "admin-1", platform: "ios", pushToken: "tok-1", deviceName: "iPhone", capabilities: {} });
        const { emit } = fakeSocket({ id: "admin-1", role: "admin" });

        const result = await emit("getMobilePushStatus");

        assert.strictEqual(result.ok, true);
        assert.deepStrictEqual(result.status, { configured: false });
        assert.deepStrictEqual(result.apns, { configured: false });
        assert.strictEqual(result.devices.length, 1);
        assert.strictEqual(result.devices[0].device_name, "iPhone");
        assert.strictEqual(result.devices[0].push_token, undefined, "the push token must not reach the client");
    });

    test("saveMobilePushServiceAccount stores a valid account for an admin and reports the project", async () => {
        const { emit } = fakeSocket({ id: "admin-1", role: "admin" });

        const result = await emit("saveMobilePushServiceAccount", accountJson);

        assert.strictEqual(result.ok, true);
        assert.strictEqual(result.status.projectId, "kestrel-alerts");
        assert.strictEqual(result.status.private_key, undefined);
    });

    test("saveMobilePushServiceAccount refuses a non-admin and rejects invalid JSON", async () => {
        const member = await fakeSocket({ id: "member-1", role: "user" }).emit("saveMobilePushServiceAccount", accountJson);
        assert.strictEqual(member.ok, false);
        assert.match(member.msg, /Permission denied/);

        const invalid = await fakeSocket({ id: "admin-1", role: "admin" }).emit("saveMobilePushServiceAccount", "nope");
        assert.strictEqual(invalid.ok, false);
        assert.match(invalid.msg, /not valid JSON/);
    });

    test("removeMobileDevice deletes the caller's own device only", async () => {
        const device = await registerDevice({ userId: "admin-1", platform: "android", pushToken: "tok-2", capabilities: {} });

        const refused = await fakeSocket({ id: "member-1", role: "user" }).emit("removeMobileDevice", device.id);
        assert.strictEqual(refused.ok, false);

        const removed = await fakeSocket({ id: "admin-1", role: "admin" }).emit("removeMobileDevice", device.id);
        assert.strictEqual(removed.ok, true);
    });

    test("clearMobilePushServiceAccount removes the account for an admin", async () => {
        const result = await fakeSocket({ id: "admin-1", role: "admin" }).emit("clearMobilePushServiceAccount");

        assert.strictEqual(result.ok, true);
        assert.deepStrictEqual(result.status, { configured: false });
    });

    const apnsKey = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" });
    const apnsInput = { keyP8: apnsKey, keyId: "ABC123DEFG", teamId: "TEAM123456", bundleId: "com.digibranders.statusboard", production: false };

    test("saveMobileApnsConfig stores the key for an admin and reports the identifiers without the key", async () => {
        const result = await fakeSocket({ id: "admin-1", role: "admin" }).emit("saveMobileApnsConfig", apnsInput);

        assert.strictEqual(result.ok, true);
        assert.deepStrictEqual(result.apns, {
            configured: true,
            keyId: "ABC123DEFG",
            teamId: "TEAM123456",
            bundleId: "com.digibranders.statusboard",
            production: false,
        });
        assert.strictEqual(JSON.stringify(result).includes("PRIVATE KEY"), false);
    });

    test("getMobilePushStatus then reports the APNs key as configured", async () => {
        const result = await fakeSocket({ id: "admin-1", role: "admin" }).emit("getMobilePushStatus");

        assert.strictEqual(result.apns.configured, true);
    });

    test("saveMobileApnsConfig refuses a non-admin and rejects invalid details", async () => {
        const member = await fakeSocket({ id: "member-1", role: "user" }).emit("saveMobileApnsConfig", apnsInput);
        assert.strictEqual(member.ok, false);
        assert.match(member.msg, /Permission denied/);

        const invalid = await fakeSocket({ id: "admin-1", role: "admin" }).emit("saveMobileApnsConfig", { ...apnsInput, keyId: "x" });
        assert.strictEqual(invalid.ok, false);
        assert.match(invalid.msg, /Key ID/);
    });

    test("clearMobileApnsConfig removes the key for an admin", async () => {
        const result = await fakeSocket({ id: "admin-1", role: "admin" }).emit("clearMobileApnsConfig");

        assert.strictEqual(result.ok, true);
        assert.deepStrictEqual(result.apns, { configured: false });
    });
});
