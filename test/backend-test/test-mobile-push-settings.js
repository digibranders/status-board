const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");
const { generateKeyPairSync } = require("node:crypto");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const pushSettings = require("../../server/mobile/push-settings");

const testDb = new TestDB("./data/test-mobile-push-settings");

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const accountJson = JSON.stringify({
    type: "service_account",
    project_id: "kestrel-alerts",
    client_email: "push@kestrel-alerts.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
});

describe("mobile push settings", () => {
    before(async () => {
        await testDb.create();
    });

    after(async () => {
        await testDb.destroy();
    });

    test("getStatus() reports not configured before anything is saved", async () => {
        assert.deepStrictEqual(await pushSettings.getStatus(), { configured: false });
        assert.strictEqual(await pushSettings.loadServiceAccount(), null);
    });

    test("saveServiceAccount() stores the account encrypted and loadServiceAccount() reads it back", async () => {
        await pushSettings.saveServiceAccount(accountJson);

        const stored = await R.getCell("SELECT `value` FROM setting WHERE `key` = ?", ["mobilePushServiceAccount"]);
        assert.ok(!stored.includes("BEGIN PRIVATE KEY"), "the private key is stored in clear text");
        assert.ok(!stored.includes("kestrel-alerts"));

        const account = await pushSettings.loadServiceAccount();
        assert.strictEqual(account.project_id, "kestrel-alerts");
        assert.ok(account.private_key.includes("BEGIN PRIVATE KEY"));
    });

    test("getStatus() exposes the project and service account but never the private key", async () => {
        const status = await pushSettings.getStatus();

        assert.deepStrictEqual(status, {
            configured: true,
            projectId: "kestrel-alerts",
            clientEmail: "push@kestrel-alerts.iam.gserviceaccount.com",
        });
    });

    test("saveServiceAccount() rejects invalid input and keeps the saved account", async () => {
        await assert.rejects(pushSettings.saveServiceAccount("nope"), /not valid JSON/);
        assert.strictEqual((await pushSettings.loadServiceAccount()).project_id, "kestrel-alerts");
    });

    test("clearServiceAccount() removes the account", async () => {
        await pushSettings.clearServiceAccount();
        assert.deepStrictEqual(await pushSettings.getStatus(), { configured: false });
    });
});

describe("APNs settings", () => {
    const { generateKeyPairSync: generate } = require("node:crypto");
    const apnsKey = generate("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" });
    const apns = { keyP8: apnsKey, keyId: "ABC123DEFG", teamId: "TEAM123456", bundleId: "com.digibranders.statusboard", production: true };

    before(async () => {
        await testDb.create();
    });

    after(async () => {
        await testDb.destroy();
    });

    test("getApnsStatus() reports not configured before anything is saved", async () => {
        assert.deepStrictEqual(await pushSettings.getApnsStatus(), { configured: false });
        assert.strictEqual(await pushSettings.loadApnsConfig(), null);
    });

    test("saveApnsConfig() stores the key encrypted and loadApnsConfig() reads it back", async () => {
        await pushSettings.saveApnsConfig(apns);

        const stored = await R.getCell("SELECT `value` FROM setting WHERE `key` = ?", ["mobilePushApns"]);
        assert.ok(!stored.includes("BEGIN PRIVATE KEY"), "the private key is stored in clear text");
        assert.ok(!stored.includes("ABC123DEFG"));

        assert.deepStrictEqual(await pushSettings.loadApnsConfig(), apns);
    });

    test("getApnsStatus() exposes the identifiers but never the private key", async () => {
        assert.deepStrictEqual(await pushSettings.getApnsStatus(), {
            configured: true,
            keyId: "ABC123DEFG",
            teamId: "TEAM123456",
            bundleId: "com.digibranders.statusboard",
            production: true,
        });
    });

    test("saveApnsConfig() rejects invalid input and keeps the saved config", async () => {
        await assert.rejects(pushSettings.saveApnsConfig({ ...apns, keyId: "nope" }), /Key ID/);
        assert.strictEqual((await pushSettings.loadApnsConfig()).keyId, "ABC123DEFG");
    });

    test("clearApnsConfig() removes the config", async () => {
        await pushSettings.clearApnsConfig();

        assert.deepStrictEqual(await pushSettings.getApnsStatus(), { configured: false });
    });
});

