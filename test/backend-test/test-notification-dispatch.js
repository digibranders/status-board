const { describe, test } = require("node:test");
const assert = require("node:assert");

const { dispatchAll } = require("../../server/notification-dispatch");

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const channels = [
    { id: 1, name: "Phone push", config: "{}" },
    { id: 2, name: "Email", config: "{}" },
    { id: 3, name: "Webhook", config: "{}" },
];

describe("dispatchAll()", () => {
    test("returns an empty list when there is nothing to send", async () => {
        assert.deepStrictEqual(await dispatchAll([], async () => "ok"), []);
    });

    test("sends to every channel at the same time", async () => {
        const started = Date.now();
        const results = await dispatchAll(channels, async () => {
            await wait(60);
            return "sent";
        });

        assert.strictEqual(results.length, 3);
        assert.ok(Date.now() - started < 150, "channels were sent one after another");
        assert.ok(results.every((r) => r.status === "ok"));
    });

    test("keeps sending to the other channels when one fails and reports the error", async () => {
        const results = await dispatchAll(channels, async (notification) => {
            if (notification.id === 2) {
                throw new Error("SMTP refused");
            }
            return "sent";
        });

        assert.deepStrictEqual(
            results.map((r) => [r.notificationId, r.status]),
            [
                [1, "ok"],
                [2, "error"],
                [3, "ok"],
            ]
        );
        assert.strictEqual(results[1].error, "SMTP refused");
    });

    test("gives up on a channel that hangs without holding back the others", async () => {
        const started = Date.now();
        const results = await dispatchAll(
            channels,
            async (notification) => {
                if (notification.id === 3) {
                    await wait(600);
                }
                return "sent";
            },
            { timeoutMs: 80 }
        );

        assert.ok(Date.now() - started < 400, "waited for the hung channel");
        assert.strictEqual(results[2].status, "timeout");
        assert.strictEqual(results[0].status, "ok");
        assert.strictEqual(results[1].status, "ok");
    });

    test("records every result and survives a recorder that throws", async () => {
        const recorded = [];
        const results = await dispatchAll(
            channels,
            async (notification) => {
                if (notification.id === 1) {
                    throw new Error("boom");
                }
                return "sent";
            },
            {
                record: async (result) => {
                    recorded.push(result.notificationId);
                    if (result.notificationId === 2) {
                        throw new Error("database is locked");
                    }
                },
            }
        );

        assert.strictEqual(results.length, 3);
        assert.deepStrictEqual(recorded.sort(), [1, 2, 3]);
    });

    test("reports how long each send took", async () => {
        const [result] = await dispatchAll([channels[0]], async () => {
            await wait(20);
            return "sent";
        });

        assert.ok(result.latencyMs >= 15);
    });
});
