const { describe, test } = require("node:test");
const assert = require("node:assert");

const {
    CHANNELS,
    buildAlertSpec,
    buildAndroidMessage,
    buildApnsRequest,
    buildEmergencySpec,
    describeAlert,
    formatDuration,
    incidentKeyOf,
    presentationFor,
    resolveKind,
} = require("../../server/mobile/push-payload");

const DOWN = 0;
const UP = 1;

const downBeat = { status: DOWN, msg: "timeout", time: "2026-12-03 09:20:00", downSince: "2026-12-03 09:14:02" };
const upBeat = {
    status: UP,
    msg: "200 - OK",
    time: "2026-12-03 09:31:02.000",
    lastDownTime: "2026-12-03 09:14:02.000",
};

/**
 * @param {string} severity Monitor severity
 * @param {object} heartbeatJSON Heartbeat
 * @returns {object} Description of the alert
 */
function describeWith(severity, heartbeatJSON) {
    return describeAlert({
        msg: "general",
        monitorJSON: { id: 12, name: "Payments API", severity },
        heartbeatJSON,
    });
}

const androidDevice = { platform: "android", push_token: "fcm-token", capabilities: {} };
const iosDevice = { platform: "ios", push_token: "apns-token", capabilities: { criticalAlerts: true } };
const iosPlain = { platform: "ios", push_token: "apns-token", capabilities: {} };

const incidentOf = (n) => ({
    incidentKey: `${n}@2026-12-03 09:14:02.000`,
    monitorId: n,
    monitorName: `Monitor ${n}`,
    cause: `cause ${n}`,
});

/**
 * @param {object} overrides Fields to change
 * @returns {object} A spec of a ringing emergency
 */
function emergency(overrides = {}) {
    return buildEmergencySpec({
        sessionId: 7,
        stage: 1,
        state: "ringing",
        ring: true,
        incidents: [incidentOf(1)],
        startedAt: 0,
        now: 0,
        ...overrides,
    });
}

describe("formatDuration()", () => {
    test("formats seconds, minutes, hours and days", () => {
        assert.strictEqual(formatDuration(0), "0 s");
        assert.strictEqual(formatDuration(45), "45 s");
        assert.strictEqual(formatDuration(60), "1 min");
        assert.strictEqual(formatDuration(260), "4 min");
        assert.strictEqual(formatDuration(3600), "1 h");
        assert.strictEqual(formatDuration(4680), "1 h 18 min");
        assert.strictEqual(formatDuration(93600), "1 d 2 h");
        assert.strictEqual(formatDuration(259200), "3 d");
    });

    test("gives 0 s for a negative number", () => {
        assert.strictEqual(formatDuration(-5), "0 s");
    });
});

describe("resolveKind() and incidentKeyOf()", () => {
    test("keep their behavior", () => {
        assert.strictEqual(resolveKind(downBeat, null), "down");
        assert.strictEqual(resolveKind(upBeat, null), "up");
        assert.strictEqual(resolveKind(null, null), "test");
        assert.strictEqual(resolveKind(null, { kind: "cert" }), "cert");
        assert.strictEqual(incidentKeyOf("down", 12, downBeat), "12@2026-12-03 09:14:02");
        assert.strictEqual(incidentKeyOf("cert", 12, null), "");
    });
});

describe("describeAlert()", () => {
    test("types a down beat by severity", () => {
        assert.strictEqual(describeWith("critical", downBeat).type, "emergency");
        assert.strictEqual(describeWith("normal", downBeat).type, "alert");
        assert.strictEqual(describeWith("low", downBeat).type, "notice");
    });

    test("types an up beat by severity", () => {
        assert.strictEqual(describeWith("critical", upBeat).type, "recovery");
        assert.strictEqual(describeWith("normal", upBeat).type, "recovery");
        assert.strictEqual(describeWith("low", upBeat).type, "notice");
    });

    test("types cert and domain notices and tests", () => {
        const base = { msg: "m", monitorJSON: null };
        assert.strictEqual(describeAlert({ ...base, heartbeatJSON: null, meta: { kind: "cert", monitorId: 3 } }).type, "notice");
        assert.strictEqual(describeAlert({ ...base, heartbeatJSON: null, meta: { kind: "domain", monitorId: 3 } }).type, "notice");
        assert.strictEqual(describeAlert({ ...base, heartbeatJSON: null, meta: { kind: "test" } }).type, "test");
    });

    test("defaults severity to normal", () => {
        const desc = describeAlert({ msg: "m", monitorJSON: { id: 1, name: "A" }, heartbeatJSON: downBeat });
        assert.strictEqual(desc.severity, "normal");
        const bad = describeAlert({ msg: "m", monitorJSON: { id: 1, name: "A", severity: "huge" }, heartbeatJSON: downBeat });
        assert.strictEqual(bad.severity, "normal");
    });

    test("reads the monitor from meta when monitorJSON is null", () => {
        const desc = describeAlert({
            msg: "Certificate expires soon",
            monitorJSON: null,
            heartbeatJSON: null,
            meta: { kind: "cert", monitorId: 3, monitorName: "Shop" },
        });
        assert.strictEqual(desc.monitorId, 3);
        assert.strictEqual(desc.monitorName, "Shop");
        assert.strictEqual(desc.cause, "Certificate expires soon");
        assert.strictEqual(desc.incidentKey, "");
    });

    test("falls back to monitor id 0 and the product name", () => {
        const desc = describeAlert({ msg: "m", monitorJSON: null, heartbeatJSON: null, meta: { kind: "test" } });
        assert.strictEqual(desc.monitorId, 0);
        assert.strictEqual(desc.monitorName, "Status Board");
    });

    test("measures downSeconds on an up beat", () => {
        assert.strictEqual(describeWith("normal", upBeat).downSeconds, 1020);
        assert.strictEqual(describeWith("normal", downBeat).downSeconds, null);
        assert.strictEqual(describeWith("normal", { status: UP, msg: "ok", time: "2026-12-03 09:31:02.000" }).downSeconds, null);
    });

    test("cuts the cause to 200 characters", () => {
        const desc = describeWith("normal", { ...downBeat, msg: "x".repeat(500) });
        assert.strictEqual(desc.cause.length, 200);
    });

    test("carries the issue id of an error alert and nothing else does", () => {
        const errorMeta = { kind: "error", monitorId: null, monitorName: "Storefront web", issueId: 41 };
        const desc = describeAlert({ msg: "[Storefront web] New error", monitorJSON: null, heartbeatJSON: null, meta: errorMeta });
        assert.strictEqual(desc.type, "notice");
        assert.strictEqual(desc.issueId, 41);

        const noIssue = describeAlert({ msg: "m", monitorJSON: null, heartbeatJSON: null, meta: { kind: "error", monitorName: "Storefront web" } });
        assert.strictEqual("issueId" in noIssue, false);
        const cert = describeAlert({ msg: "m", monitorJSON: null, heartbeatJSON: null, meta: { kind: "cert", monitorId: 3, issueId: 41 } });
        assert.strictEqual("issueId" in cert, false);
        assert.strictEqual("issueId" in describeWith("normal", downBeat), false);
    });

    test("keys a down beat by downSince", () => {
        assert.strictEqual(describeWith("critical", downBeat).incidentKey, "12@2026-12-03 09:14:02");
    });
});

describe("buildAlertSpec()", () => {
    test("alert", () => {
        const spec = buildAlertSpec(describeWith("normal", downBeat));
        assert.strictEqual(spec.type, "alert");
        assert.strictEqual(spec.title, "Payments API is down");
        assert.strictEqual(spec.message, "timeout");
        assert.strictEqual(spec.tag, "12@2026-12-03 09:14:02");
        assert.strictEqual(spec.ring, true);
        assert.strictEqual(spec.stage, 1);
        assert.deepStrictEqual(spec.payload, {
            v: 2,
            type: "alert",
            ring: true,
            incidentKey: "12@2026-12-03 09:14:02",
            monitorId: 12,
        });
    });

    test("alert with an empty cause says Not responding", () => {
        const spec = buildAlertSpec(describeWith("normal", { ...downBeat, msg: "" }));
        assert.strictEqual(spec.message, "Not responding");
    });

    test("recovery", () => {
        const spec = buildAlertSpec(describeWith("critical", upBeat));
        assert.strictEqual(spec.type, "recovery");
        assert.strictEqual(spec.title, "Payments API is back up");
        assert.strictEqual(spec.message, "Down for 17 min.");
        assert.strictEqual(spec.tag, "12@2026-12-03 09:14:02.000");
        assert.strictEqual(spec.ring, true);
        assert.deepStrictEqual(spec.payload, {
            v: 2,
            type: "recovery",
            ring: true,
            incidentKey: "12@2026-12-03 09:14:02.000",
            monitorId: 12,
        });
    });

    test("recovery without a duration says Back to normal", () => {
        const spec = buildAlertSpec(describeWith("normal", { status: UP, msg: "ok", time: "2026-12-03 09:31:02.000" }));
        assert.strictEqual(spec.message, "Back to normal.");
    });

    test("recovery uses options.tag to replace an alarm notification", () => {
        const spec = buildAlertSpec(describeWith("critical", upBeat), { tag: "alarm-7" });
        assert.strictEqual(spec.tag, "alarm-7");
    });

    test("notice for a low severity down beat", () => {
        const spec = buildAlertSpec(describeWith("low", downBeat));
        assert.strictEqual(spec.type, "notice");
        assert.strictEqual(spec.title, "Payments API is down");
        assert.strictEqual(spec.message, "timeout");
        assert.strictEqual(spec.tag, "12@2026-12-03 09:14:02");
        assert.strictEqual(spec.ring, false);
        assert.deepStrictEqual(spec.payload, {
            v: 2,
            type: "notice",
            ring: false,
            incidentKey: "12@2026-12-03 09:14:02",
            monitorId: 12,
        });
    });

    test("notice for a low severity up beat", () => {
        const spec = buildAlertSpec(describeWith("low", upBeat));
        assert.strictEqual(spec.title, "Payments API is back up");
        assert.strictEqual(spec.message, "200 - OK");
        assert.strictEqual(spec.ring, false);
    });

    test("notice for a certificate", () => {
        const spec = buildAlertSpec(
            describeAlert({ msg: "Expires in 7 days", monitorJSON: null, heartbeatJSON: null, meta: { kind: "cert", monitorId: 3, monitorName: "Shop" } })
        );
        assert.strictEqual(spec.title, "Certificate notice: Shop");
        assert.strictEqual(spec.message, "Expires in 7 days");
        assert.strictEqual(spec.tag, "notice-cert-3");
        assert.strictEqual(spec.ring, false);
        assert.deepStrictEqual(spec.payload, { v: 2, type: "notice", ring: false, incidentKey: "", monitorId: 3 });
    });

    test("notice for an error carries the issue id in the payload, and only then", () => {
        const spec = buildAlertSpec(
            describeAlert({
                msg: "[Storefront web] New error: TypeError",
                monitorJSON: null,
                heartbeatJSON: null,
                meta: { kind: "error", monitorId: null, monitorName: "Storefront web", issueId: 41 },
            })
        );
        assert.strictEqual(spec.type, "notice");
        assert.strictEqual(spec.title, "Error in Storefront web");
        assert.deepStrictEqual(spec.payload, { v: 2, type: "notice", ring: false, incidentKey: "", monitorId: 0, issueId: 41 });

        const without = buildAlertSpec(
            describeAlert({ msg: "m", monitorJSON: null, heartbeatJSON: null, meta: { kind: "error", monitorName: "Storefront web" } })
        );
        assert.strictEqual("issueId" in without.payload, false);
    });

    test("an error alert is presented on the audible alerts channel, other notices stay quiet", () => {
        const error = buildAlertSpec(
            describeAlert({ msg: "m", monitorJSON: null, heartbeatJSON: null, meta: { kind: "error", monitorName: "Web", issueId: 41 } })
        );
        assert.deepStrictEqual(presentationFor(error), { channel: "alerts", level: "active", soundFile: "alert.wav", volume: null });

        const cert = buildAlertSpec(describeAlert({ msg: "m", monitorJSON: { id: 3, name: "Shop" }, heartbeatJSON: null, meta: { kind: "cert" } }));
        assert.strictEqual(presentationFor(cert).channel, "notices");
    });

    test("notice for a domain", () => {
        const spec = buildAlertSpec(
            describeAlert({ msg: "Expires soon", monitorJSON: null, heartbeatJSON: null, meta: { kind: "domain", monitorId: 4, monitorName: "Shop" } })
        );
        assert.strictEqual(spec.title, "Domain notice");
        assert.strictEqual(spec.message, "Expires soon");
        assert.strictEqual(spec.tag, "notice-domain-4");
        assert.deepStrictEqual(spec.payload, { v: 2, type: "notice", ring: false, incidentKey: "", monitorId: 4 });
    });

    test("test", () => {
        const spec = buildAlertSpec(describeAlert({ msg: "m", monitorJSON: null, heartbeatJSON: null, meta: { kind: "test" } }));
        assert.strictEqual(spec.type, "test");
        assert.strictEqual(spec.title, "Test alert");
        assert.strictEqual(spec.message, "This is how an emergency sounds on this phone.");
        assert.strictEqual(spec.tag, "test");
        assert.strictEqual(spec.ring, true);
        assert.deepStrictEqual(spec.payload, { v: 2, type: "test", ring: true });
    });

    test("throws for an emergency", () => {
        assert.throws(() => buildAlertSpec(describeWith("critical", downBeat)), /Use buildEmergencySpec for emergencies/);
    });
});

describe("buildEmergencySpec()", () => {
    test("single incident at stage 1", () => {
        const spec = emergency();
        assert.strictEqual(spec.type, "emergency");
        assert.strictEqual(spec.tag, "alarm-7");
        assert.strictEqual(spec.title, "Monitor 1 is down");
        assert.strictEqual(spec.message, "cause 1");
        assert.strictEqual(spec.ring, true);
        assert.strictEqual(spec.stage, 1);
        assert.strictEqual(spec.state, "ringing");
        assert.deepStrictEqual(spec.payload, {
            v: 2,
            type: "emergency",
            ring: true,
            sessionId: 7,
            stage: 1,
            state: "ringing",
            count: 1,
            incidents: [{ key: "1@2026-12-03 09:14:02.000", monitorId: 1, name: "Monitor 1" }],
        });
    });

    test("single incident with an empty cause says Not responding", () => {
        assert.strictEqual(emergency({ incidents: [{ ...incidentOf(1), cause: "" }] }).message, "Not responding");
    });

    test("three incidents", () => {
        const spec = emergency({ incidents: [incidentOf(1), incidentOf(2), incidentOf(3)] });
        assert.strictEqual(spec.title, "3 critical monitors down");
        assert.strictEqual(spec.message, "Monitor 1, Monitor 2, Monitor 3");
        assert.strictEqual(spec.payload.count, 3);
    });

    test("seven incidents", () => {
        const spec = emergency({ incidents: [1, 2, 3, 4, 5, 6, 7].map(incidentOf) });
        assert.strictEqual(spec.title, "7 critical monitors down");
        assert.strictEqual(spec.message, "Monitor 1, Monitor 2, Monitor 3, Monitor 4, Monitor 5 and 2 more");
        assert.strictEqual(spec.payload.incidents.length, 5);
        assert.strictEqual(spec.payload.count, 7);
    });

    test("stage 2 reads how long it has been down", () => {
        const spec = emergency({ stage: 2, startedAt: 1000, now: 1000 + 180 * 1000 });
        assert.strictEqual(spec.message, "Still down after 3 min. Not acknowledged.");
    });

    test("non-ringing states", () => {
        assert.strictEqual(emergency({ state: "acknowledged", ring: false }).message, "Acknowledged. Still down.");
        assert.strictEqual(emergency({ state: "snoozed", ring: false }).message, "Snoozed. Still down.");
        assert.strictEqual(emergency({ state: "gave_up", ring: false }).message, "Not acknowledged for 30 min. Ringing stopped.");
    });

    test("a quiet update uses the stage 1 text", () => {
        const spec = emergency({ stage: 3, ring: false, startedAt: 0, now: 600000 });
        assert.strictEqual(spec.message, "cause 1");
        assert.strictEqual(spec.ring, false);
        assert.strictEqual(spec.stage, 3);
    });
});

describe("presentationFor()", () => {
    test("emergency and test ring by stage", () => {
        assert.deepStrictEqual(presentationFor(emergency({ stage: 1 })), {
            channel: CHANNELS.emergency,
            level: "emergency",
            soundFile: "emergency_soft.wav",
            volume: 0.4,
        });
        assert.deepStrictEqual(presentationFor(emergency({ stage: 2 })), {
            channel: CHANNELS.emergencyRepeat,
            level: "emergency",
            soundFile: "emergency_firm.wav",
            volume: 0.7,
        });
        assert.deepStrictEqual(presentationFor(emergency({ stage: 3 })), {
            channel: CHANNELS.emergencyRepeat,
            level: "emergency",
            soundFile: "emergency_full.wav",
            volume: 1.0,
        });
        assert.deepStrictEqual(presentationFor(emergency({ stage: 5 })).volume, 1.0);
        const test_ = buildAlertSpec(describeAlert({ msg: "m", monitorJSON: null, heartbeatJSON: null, meta: { kind: "test" } }));
        assert.strictEqual(presentationFor(test_).channel, "emergency");
        assert.strictEqual(presentationFor(test_).soundFile, "emergency_soft.wav");
    });

    test("a quiet emergency update is passive", () => {
        assert.deepStrictEqual(presentationFor(emergency({ ring: false })), {
            channel: "notices",
            level: "passive",
            soundFile: null,
            volume: null,
        });
    });

    test("alert, recovery and notice", () => {
        assert.deepStrictEqual(presentationFor(buildAlertSpec(describeWith("normal", downBeat))), {
            channel: "alerts",
            level: "active",
            soundFile: "alert.wav",
            volume: null,
        });
        assert.deepStrictEqual(presentationFor(buildAlertSpec(describeWith("normal", upBeat))), {
            channel: "recoveries",
            level: "active",
            soundFile: "recovery.wav",
            volume: null,
        });
        assert.deepStrictEqual(presentationFor(buildAlertSpec(describeWith("low", downBeat))), {
            channel: "notices",
            level: "passive",
            soundFile: null,
            volume: null,
        });
    });
});

describe("buildAndroidMessage()", () => {
    test("data form for a ringing emergency", () => {
        const spec = emergency();
        const { message } = buildAndroidMessage(androidDevice, spec);
        assert.strictEqual(message.token, "fcm-token");
        assert.strictEqual(message.android.priority, "HIGH");
        assert.strictEqual("notification" in message, false);
        assert.strictEqual("notification" in message.android, false);
        assert.strictEqual(message.data.title, "Monitor 1 is down");
        assert.strictEqual(message.data.message, "cause 1");
        assert.strictEqual(message.data.channelId, "emergency");
        assert.strictEqual(message.data.tag, "alarm-7");
        assert.strictEqual(message.data.categoryId, "emergency");
        assert.strictEqual(message.data.sticky, "true");
        assert.deepStrictEqual(JSON.parse(message.data.body), spec.payload);
        for (const value of Object.values(message.data)) {
            assert.strictEqual(typeof value, "string");
        }
    });

    test("data form for an acknowledged update", () => {
        const { message } = buildAndroidMessage(androidDevice, emergency({ state: "acknowledged", ring: false }));
        assert.strictEqual("categoryId" in message.data, false);
        assert.strictEqual("sticky" in message.data, false);
        assert.strictEqual(message.data.channelId, "notices");
    });

    test("a notice has normal priority", () => {
        const { message } = buildAndroidMessage(androidDevice, buildAlertSpec(describeWith("low", downBeat)));
        assert.strictEqual(message.android.priority, "NORMAL");
    });

    test("system form", () => {
        const spec = emergency();
        assert.deepStrictEqual(buildAndroidMessage(androidDevice, spec, "system"), {
            message: {
                token: "fcm-token",
                data: { body: JSON.stringify(spec.payload) },
                android: {
                    priority: "HIGH",
                    notification: { title: "Monitor 1 is down", body: "cause 1", channel_id: "emergency", tag: "alarm-7" },
                },
            },
        });
    });

    test("throws for an iPhone", () => {
        assert.throws(() => buildAndroidMessage(iosDevice, emergency()), /FCM is used for Android only, iPhones are sent through APNs/);
    });
});

describe("buildApnsRequest()", () => {
    test("critical with the entitlement, by stage", () => {
        for (const [stage, volume] of [
            [1, 0.4],
            [2, 0.7],
            [3, 1.0],
        ]) {
            const { body } = buildApnsRequest(iosDevice, emergency({ stage }), "com.example.board");
            assert.strictEqual(body.aps["interruption-level"], "critical");
            assert.deepStrictEqual(body.aps.sound, { critical: 1, name: "emergency_full.wav", volume });
        }
    });

    test("time-sensitive without the entitlement, by stage", () => {
        const sounds = { 1: "emergency_soft.wav", 2: "emergency_firm.wav", 3: "emergency_full.wav" };
        for (const stage of [1, 2, 3]) {
            const { body } = buildApnsRequest(iosPlain, emergency({ stage }), "com.example.board");
            assert.strictEqual(body.aps["interruption-level"], "time-sensitive");
            assert.strictEqual(body.aps.sound, sounds[stage]);
        }
    });

    test("category only while ringing", () => {
        assert.strictEqual(buildApnsRequest(iosDevice, emergency(), "b").body.aps.category, "emergency");
        const quiet = buildApnsRequest(iosDevice, emergency({ state: "acknowledged", ring: false }), "b");
        assert.strictEqual("category" in quiet.body.aps, false);
        const alert = buildApnsRequest(iosDevice, buildAlertSpec(describeWith("normal", downBeat)), "b");
        assert.strictEqual("category" in alert.body.aps, false);
    });

    test("alert and recovery sounds", () => {
        const alert = buildApnsRequest(iosDevice, buildAlertSpec(describeWith("normal", downBeat)), "b");
        assert.strictEqual(alert.body.aps["interruption-level"], "active");
        assert.strictEqual(alert.body.aps.sound, "alert.wav");
        const recovery = buildApnsRequest(iosDevice, buildAlertSpec(describeWith("normal", upBeat)), "b");
        assert.strictEqual(recovery.body.aps.sound, "recovery.wav");
    });

    test("a quiet update is passive with no sound", () => {
        const { headers, body } = buildApnsRequest(iosDevice, emergency({ state: "snoozed", ring: false }), "b");
        assert.strictEqual(body.aps["interruption-level"], "passive");
        assert.strictEqual("sound" in body.aps, false);
        assert.strictEqual(headers["apns-priority"], "5");
    });

    test("headers, alert text and app data", () => {
        const spec = emergency();
        const { headers, body } = buildApnsRequest(iosDevice, spec, "com.example.board");
        assert.strictEqual(headers["apns-topic"], "com.example.board");
        assert.strictEqual(headers["apns-push-type"], "alert");
        assert.strictEqual(headers["apns-priority"], "10");
        assert.strictEqual(headers["apns-collapse-id"], "alarm-7");
        assert.deepStrictEqual(body.aps.alert, { title: "Monitor 1 is down", body: "cause 1" });
        assert.strictEqual(body.aps["thread-id"], "alarm-7");
        assert.deepStrictEqual(body.body, spec.payload);
    });

    test("omits the collapse id for a tag over 64 bytes", () => {
        const spec = { ...buildAlertSpec(describeWith("normal", upBeat)), tag: "t".repeat(70) };
        assert.strictEqual("apns-collapse-id" in buildApnsRequest(iosDevice, spec, "b").headers, false);
    });
});
