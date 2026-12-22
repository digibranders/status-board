const { describe, test, beforeEach } = require("node:test");
const assert = require("node:assert");

const MobilePush = require("../../../server/notification-providers/mobile-push");

const DOWN = 0;
const UP = 1;

const monitor = { id: 12, name: "Payments API", severity: "normal" };
const critical = { ...monitor, severity: "critical" };
const downBeat = { status: DOWN, msg: "timeout", time: "2026-12-03 09:20:00", downSince: "2026-12-03 09:14:02" };
const upBeat = { status: UP, msg: "200 - OK", time: "2026-12-03 09:31:02", lastDownTime: "2026-12-03 09:14:02" };
const channel = { userId: "user-a", notificationId: 5, type: "MobilePush" };

describe("MobilePush", () => {
    let delivery;
    let openResult;
    let resolveResult;
    let silenced;
    let senderCalls;
    let narrowedTo;
    let rotaCalls;
    let engineCalls;
    let senderError;
    let provider;

    beforeEach(() => {
        delivery = { total: 1, delivered: 1, firstError: null, results: [] };
        openResult = { status: "rang", delivery: { total: 2, delivered: 2, firstError: null, results: [] } };
        resolveResult = { wasAlarm: false, replaceTag: null };
        silenced = false;
        senderCalls = [];
        narrowedTo = [];
        rotaCalls = [];
        engineCalls = [];
        senderError = null;
        provider = new MobilePush({
            sender: {
                send: async (userId, spec, { onlyAccount }) => {
                    senderCalls.push({ userId, spec });
                    narrowedTo.push(onlyAccount);
                    if (senderError) {
                        throw senderError;
                    }
                    return delivery;
                },
            },
            engine: {
                open: async (input) => {
                    engineCalls.push({ method: "open", input });
                    return openResult;
                },
                resolve: async (input) => {
                    engineCalls.push({ method: "resolve", incidentKey: input });
                    return resolveResult;
                },
            },
            isSilenced: async () => silenced,
            phonesOf: async (userId, startedAt) => {
                rotaCalls.push(new Date(startedAt).toISOString());
                return "nora";
            },
        });
    });

    test("the person on call when the outage started gets the alert, and a test push goes to all", async () => {
        await provider.send(channel, "m", monitor, downBeat);
        await provider.send(channel, "m", monitor, upBeat);
        await provider.send(channel, "m", null, null, { kind: "test" });
        assert.deepStrictEqual(narrowedTo, ["nora", "nora", null]);
        assert.deepStrictEqual(rotaCalls, ["2026-12-03T09:14:02.000Z", "2026-12-03T09:14:02.000Z"]);
    });

    test("a critical down goes to engine.open and not straight to the sender", async () => {
        await provider.send(channel, "msg", critical, downBeat);

        assert.strictEqual(senderCalls.length, 0);
        assert.deepStrictEqual(engineCalls, [
            {
                method: "open",
                input: {
                    userId: "user-a",
                    notificationId: 5,
                    monitorId: 12,
                    monitorName: "Payments API",
                    incidentKey: "12@2026-12-03 09:14:02",
                    cause: "timeout",
                },
            },
        ]);
    });

    test("maps the four open statuses", async () => {
        assert.strictEqual(await provider.send(channel, "m", critical, downBeat), "Sent to 2 of 2 devices");

        openResult = { status: "known" };
        assert.strictEqual(await provider.send(channel, "m", critical, downBeat), "Already alarming for this outage");

        openResult = { status: "silenced" };
        assert.strictEqual(await provider.send(channel, "m", critical, downBeat), "Skipped, outage acknowledged or snoozed");

        openResult = { status: "joined" };
        assert.strictEqual(await provider.send(channel, "m", critical, downBeat), "Added to the active alarm");
    });

    test("a ring that reached no device throws with the reason", async () => {
        openResult = { status: "rang", delivery: { total: 2, delivered: 0, firstError: "try later", results: [] } };

        await assert.rejects(provider.send(channel, "m", critical, downBeat), /all 2 devices.*try later/);
    });

    test("a ring with no devices throws the setup message", async () => {
        const message = "Phone push is not configured. Add a Firebase service account (Android) or an APNs key (iPhone) in the mobile app settings.";
        openResult = { status: "rang", delivery: { total: 0, delivered: 0, firstError: message, results: [] } };

        await assert.rejects(provider.send(channel, "m", critical, downBeat), { message });
    });

    test("a normal down sends an alert spec through the sender", async () => {
        const result = await provider.send(channel, "m", monitor, downBeat);

        assert.strictEqual(result, "Sent to 1 of 1 device");
        assert.strictEqual(senderCalls.length, 1);
        assert.strictEqual(senderCalls[0].userId, "user-a");
        assert.strictEqual(senderCalls[0].spec.type, "alert");
        assert.strictEqual(engineCalls.length, 0);
    });

    test("a silenced normal down is skipped", async () => {
        silenced = true;

        const result = await provider.send(channel, "m", monitor, downBeat);

        assert.strictEqual(result, "Skipped, outage acknowledged or snoozed");
        assert.strictEqual(senderCalls.length, 0);
    });

    test("an up resolves the incident and sends a recovery", async () => {
        await provider.send(channel, "m", critical, upBeat);

        assert.deepStrictEqual(engineCalls, [{ method: "resolve", incidentKey: { incidentKey: "12@2026-12-03 09:14:02", monitorId: 12 } }]);
        assert.strictEqual(senderCalls[0].spec.type, "recovery");
        assert.strictEqual(senderCalls[0].spec.tag, "12@2026-12-03 09:14:02");
    });

    test("a recovery replaces the alarm notification when the engine gives a tag", async () => {
        resolveResult = { wasAlarm: true, replaceTag: "alarm-7" };

        await provider.send(channel, "m", critical, upBeat);

        assert.strictEqual(senderCalls[0].spec.tag, "alarm-7");
    });

    test("a certificate notice is a notice and does not touch the engine", async () => {
        await provider.send(channel, "Expires soon", null, null, { kind: "cert", monitorId: 3, monitorName: "Shop" });

        assert.strictEqual(senderCalls[0].spec.type, "notice");
        assert.strictEqual(senderCalls[0].spec.title, "Certificate notice: Shop");
        assert.strictEqual(engineCalls.length, 0);
    });

    test("a test sends a test spec", async () => {
        await provider.send(channel, "m", null, null, { kind: "test" });

        assert.strictEqual(senderCalls[0].spec.type, "test");
    });

    test("a missing user id throws the no owner error", async () => {
        await assert.rejects(provider.send({ type: "MobilePush" }, "m", critical, downBeat), /has no owner/);
    });

    test("an error from the sender propagates", async () => {
        senderError = new Error("No phone is registered. Sign in on the mobile app to register one.");

        await assert.rejects(provider.send(channel, "m", monitor, downBeat), /No phone is registered/);
    });
});
