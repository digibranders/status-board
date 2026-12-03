const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const { Notification } = require("../../server/notification");
const { listDeliveries } = require("../../server/mobile/delivery");

const testDb = new TestDB("./data/test-notification-send-all");

describe("Notification.sendAll()", () => {
    let monitorId;
    let rows;
    const calls = [];

    before(async () => {
        await testDb.create();
        const now = new Date().toISOString();
        await R.knex("better_auth_user").insert({ id: "user-a", name: "a", email: "a@x", emailVerified: false, createdAt: now, updatedAt: now });
        [monitorId] = await R.knex("monitor").insert({ name: "Payments API", user_id: "user-a", type: "http", url: "https://example.com" });

        const insert = async (name, type) => {
            const [id] = await R.knex("notification").insert({ name, user_id: "user-a", config: JSON.stringify({ name, type }) });
            return { id, name, user_id: "user-a", config: JSON.stringify({ name, type }) };
        };
        rows = [await insert("Phone push", "Fake"), await insert("Email", "Broken")];

        Notification.providerList = {
            Fake: {
                send: async (config, msg, monitorJSON, heartbeatJSON, meta) => {
                    calls.push({ config, msg, monitorJSON, heartbeatJSON, meta });
                    return "ok";
                },
            },
            Broken: {
                send: async () => {
                    throw new Error("SMTP refused");
                },
            },
        };
    });

    after(async () => {
        await testDb.destroy();
    });

    test("passes the row's owner to the provider and sends to every channel despite a failure", async () => {
        const monitorJSON = { id: monitorId, name: "Payments API" };
        const heartbeatJSON = { status: 0, msg: "timeout", time: "2026-12-03 09:14:02.000", downSince: "2026-12-03 09:14:02.000" };

        const results = await Notification.sendAll(rows, "down", monitorJSON, heartbeatJSON);

        assert.deepStrictEqual(results.map((r) => r.status), ["ok", "error"]);
        assert.strictEqual(calls[0].config.userId, "user-a");
        assert.strictEqual(calls[0].config.notificationId, rows[0].id);
        assert.strictEqual(calls[0].config.type, "Fake");
    });

    test("writes one delivery row per channel keyed by the outage", async () => {
        const incidentKey = `${monitorId}@2026-12-03 09:14:02.000`;
        const deliveries = await listDeliveries({ incidentKey });

        assert.strictEqual(deliveries.length, 2);
        assert.deepStrictEqual(deliveries.map((d) => [d.name, d.status, d.kind]).sort(), [
            ["Email", "error", "down"],
            ["Phone push", "ok", "down"],
        ]);
        assert.strictEqual(deliveries.find((d) => d.name === "Email").error, "SMTP refused");
    });

    test("records certificate notices against the monitor and labels them with the meta kind", async () => {
        calls.length = 0;
        await Notification.sendAll([rows[0]], "Certificate expires in 7 days", null, null, { kind: "cert", monitorId, monitorName: "Payments API" });

        assert.strictEqual(calls[0].meta.kind, "cert");
        const deliveries = await listDeliveries({ monitorId });
        assert.ok(deliveries.some((d) => d.kind === "cert"));
    });
});
