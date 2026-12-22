const { DOWN, UP } = require("../../src/util");

const PAYLOAD_VERSION = 2;
const MAX_TEXT_LENGTH = 200;
const MAX_LISTED_INCIDENTS = 5;

const SEVERITIES = ["critical", "normal", "low"];

/**
 * Android channel ids. The emergency channels play their sound from the app, so these names are part of the app's
 * contract: change them only together with the app.
 * @type {{emergency: string, emergencyRepeat: string, alerts: string, recoveries: string, notices: string}}
 */
const CHANNELS = {
    emergency: "emergency",
    emergencyRepeat: "emergency_repeat",
    alerts: "alerts",
    recoveries: "recoveries",
    notices: "notices",
};

/**
 * @param {unknown} value Any value
 * @returns {string} The value as text, capped so the whole push stays far below the 4 KB limit
 */
function clip(value) {
    const text = value === undefined || value === null ? "" : String(value);
    return text.length > MAX_TEXT_LENGTH ? text.slice(0, MAX_TEXT_LENGTH - 1) + "…" : text;
}

/**
 * Work out what a notification is about from the arguments `Notification.send` receives.
 * Certificate, domain expiry and test sends carry no heartbeat, so the caller says what they are through `meta.kind`.
 * @param {?object} heartbeatJSON Heartbeat of the state change, if any
 * @param {?{kind: string}} meta Optional hint from the caller
 * @returns {"down"|"up"|"cert"|"domain"|"test"} Kind of notification
 */
function resolveKind(heartbeatJSON, meta) {
    if (meta && meta.kind) {
        return meta.kind;
    }
    if (heartbeatJSON && heartbeatJSON.status === DOWN) {
        return "down";
    }
    if (heartbeatJSON && heartbeatJSON.status === UP) {
        return "up";
    }
    return "test";
}

/**
 * The id of the outage a down or up beat belongs to: `<monitor id>@<time of the Down beat that opened it>`.
 * It matches the id the web app derives, so clients agree on which outage an alert is about.
 * @param {string} kind Kind from `resolveKind`
 * @param {number} monitorId Monitor id
 * @param {?object} heartbeatJSON Heartbeat, carrying `downSince` for down beats or `lastDownTime` for up beats
 * @returns {string} Incident key, or an empty string for kinds that are not part of an outage
 */
function incidentKeyOf(kind, monitorId, heartbeatJSON) {
    if (kind === "down") {
        return `${monitorId}@${heartbeatJSON.downSince ?? heartbeatJSON.time}`;
    }
    if (kind === "up") {
        return `${monitorId}@${heartbeatJSON.lastDownTime ?? heartbeatJSON.time}`;
    }
    return "";
}

/**
 * @param {number} seconds Length of time
 * @returns {string} Short text such as "45 s", "4 min", "1 h 18 min" or "1 d 2 h". Negative input gives "0 s".
 */
function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    if (days > 0) {
        return hours > 0 ? `${days} d ${hours} h` : `${days} d`;
    }
    if (hours > 0) {
        return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
    }
    if (minutes > 0) {
        return `${minutes} min`;
    }
    return `${total} s`;
}

/**
 * @param {?string} text A stored time such as "2026-12-03 09:14:02.000"
 * @returns {number} Milliseconds since the epoch, or NaN when it is missing or not a time
 */
function parseStoredTime(text) {
    return typeof text === "string" ? Date.parse(text.replace(" ", "T") + "Z") : NaN;
}

/**
 * Work out what an alert is about and what type of mobile alert it becomes.
 * Only critical down alerts are emergencies, so certificate and domain notices never ring.
 * @param {object} args Arguments
 * @param {string} args.msg General message passed to the provider
 * @param {?object} args.monitorJSON Monitor details
 * @param {?object} args.heartbeatJSON Heartbeat details
 * @param {?{kind: string, monitorId: number, monitorName: string, issueId: ?number}} args.meta Optional hint about the kind of notification. `issueId` is read for kind "error" only.
 * @returns {{kind: string, severity: string, type: string, monitorId: number, monitorName: string, incidentKey: string, cause: string, downSeconds: ?number, issueId: (number|undefined)}} Description, with `issueId` only for an error alert
 */
function describeAlert({ msg, monitorJSON, heartbeatJSON, meta = null }) {
    const kind = resolveKind(heartbeatJSON, meta);
    const severity = SEVERITIES.includes(monitorJSON?.severity) ? monitorJSON.severity : "normal";
    const monitorId = monitorJSON?.id ?? meta?.monitorId ?? 0;
    const monitorName = monitorJSON?.name ?? meta?.monitorName ?? "Statusboard";

    let type;
    if (kind === "test") {
        type = "test";
    } else if (kind === "cert" || kind === "domain" || kind === "error" || kind === "slow") {
        type = "notice";
    } else if (kind === "group") {
        type = "alert";
    } else if (kind === "down") {
        type = severity === "critical" ? "emergency" : severity === "normal" ? "alert" : "notice";
    } else {
        type = severity === "low" ? "notice" : "recovery";
    }

    let downSeconds = null;
    if (kind === "up" && heartbeatJSON?.time && heartbeatJSON?.lastDownTime) {
        const span = (parseStoredTime(heartbeatJSON.time) - parseStoredTime(heartbeatJSON.lastDownTime)) / 1000;
        downSeconds = Number.isFinite(span) ? Math.floor(span) : null;
    }

    return {
        kind,
        severity,
        type,
        monitorId,
        monitorName,
        incidentKey: incidentKeyOf(kind, monitorId, heartbeatJSON),
        cause: clip(heartbeatJSON?.msg ?? msg),
        downSeconds,
        // Lets the app open the issue. Only error alerts have one.
        ...(kind === "error" && Number.isInteger(meta?.issueId) && meta.issueId > 0 ? { issueId: meta.issueId } : {}),
    };
}

/**
 * Spec for an alert, recovery, notice or test.
 * @param {ReturnType<typeof describeAlert>} desc Description from `describeAlert`
 * @param {object} options Options
 * @param {string} options.tag Replaces the default tag, used when a recovery must replace an alarm notification
 * @returns {object} Spec for the message builders
 * @throws {Error} For an emergency
 */
function buildAlertSpec(desc, options = {}) {
    const { type, kind, monitorId, monitorName, incidentKey, cause } = desc;
    if (type === "emergency") {
        throw new Error("Use buildEmergencySpec for emergencies");
    }

    let title = "";
    let message = "";
    let tag = incidentKey;
    let ring = false;
    let payload;

    if (type === "test") {
        title = "Test alert";
        message = "This is how an emergency sounds on this phone.";
        tag = "test";
        ring = true;
        payload = { v: PAYLOAD_VERSION, type, ring };
    } else {
        if (kind === "group") {
            // Several monitors at once: the caller already wrote "5 monitors are down" and the list
            title = monitorName;
            message = cause;
            ring = true;
            tag = "outage-group";
        } else if (kind === "slow") {
            title = `Slow: ${monitorName}`;
            message = cause;
            tag = `notice-slow-${monitorId}`;
        } else if (type === "alert") {
            title = `${monitorName} is down`;
            message = cause || "Not responding";
            ring = true;
        } else if (type === "recovery") {
            title = `${monitorName} is back up`;
            message = desc.downSeconds === null ? "Back to normal." : `Down for ${formatDuration(desc.downSeconds)}.`;
            ring = true;
        } else if (kind === "cert") {
            title = `Certificate notice: ${monitorName}`;
            message = cause;
            tag = `notice-cert-${monitorId}`;
        } else if (kind === "error") {
            title = `Error in ${monitorName}`;
            message = clip(cause);
            tag = `notice-error-${monitorName}`;
        } else if (kind === "domain") {
            title = "Domain notice";
            message = cause;
            tag = `notice-domain-${monitorId}`;
        } else {
            title = kind === "down" ? `${monitorName} is down` : `${monitorName} is back up`;
            message = cause;
        }
        payload = { v: PAYLOAD_VERSION, type, ring, incidentKey: kind === "cert" || kind === "domain" ? "" : incidentKey, monitorId };
        if (desc.issueId !== undefined) {
            payload.issueId = desc.issueId;
        }
    }

    return { type, ring, stage: 1, tag: options.tag ?? tag, title, message, payload };
}

/**
 * Spec for an emergency ring, or for a quiet update of an emergency that is already showing.
 * @param {object} args Arguments
 * @param {number} args.sessionId Alarm session id
 * @param {number} args.stage Ring stage, 1 for the first ring
 * @param {"ringing"|"acknowledged"|"snoozed"|"gave_up"} args.state State of the alarm
 * @param {boolean} args.ring True to play a sound
 * @param {{incidentKey: string, monitorId: number, monitorName: string, cause: string}[]} args.incidents Incidents in the alarm, at least one
 * @param {number} args.startedAt Start of the alarm in milliseconds
 * @param {number} args.now Current time in milliseconds
 * @returns {object} Spec for the message builders
 */
function buildEmergencySpec({ sessionId, stage, state, ring, incidents, startedAt, now }) {
    const count = incidents.length;
    const first = incidents[0];

    let message;
    if (state === "acknowledged") {
        message = "Acknowledged. Still down.";
    } else if (state === "snoozed") {
        message = "Snoozed. Still down.";
    } else if (state === "gave_up") {
        message = "Not acknowledged for 30 min. Ringing stopped.";
    } else if (ring && stage >= 2) {
        message = `Still down after ${formatDuration((now - startedAt) / 1000)}. Not acknowledged.`;
    } else if (count === 1) {
        message = first.cause || "Not responding";
    } else {
        message = incidents.slice(0, MAX_LISTED_INCIDENTS).map((incident) => incident.monitorName).join(", ");
        if (count > MAX_LISTED_INCIDENTS) {
            message += ` and ${count - MAX_LISTED_INCIDENTS} more`;
        }
    }

    return {
        type: "emergency",
        ring,
        stage,
        state,
        tag: `alarm-${sessionId}`,
        title: count === 1 ? `${first.monitorName} is down` : `${count} critical monitors down`,
        message,
        payload: {
            v: PAYLOAD_VERSION,
            type: "emergency",
            ring,
            sessionId,
            stage,
            state,
            count,
            incidents: incidents.slice(0, MAX_LISTED_INCIDENTS).map((incident) => ({
                key: incident.incidentKey,
                monitorId: incident.monitorId,
                name: incident.monitorName,
            })),
        },
    };
}

/**
 * @param {{type: string, ring: boolean, stage: number}} spec Spec from a builder
 * @returns {{channel: string, level: string, soundFile: ?string, volume: ?number}} How the alert is presented on a phone
 */
function presentationFor(spec) {
    if ((spec.type === "emergency" || spec.type === "test") && spec.ring) {
        if (spec.stage <= 1) {
            return { channel: CHANNELS.emergency, level: "emergency", soundFile: "emergency_soft.wav", volume: 0.4 };
        }
        if (spec.stage === 2) {
            return { channel: CHANNELS.emergencyRepeat, level: "emergency", soundFile: "emergency_firm.wav", volume: 0.7 };
        }
        return { channel: CHANNELS.emergencyRepeat, level: "emergency", soundFile: "emergency_full.wav", volume: 1.0 };
    }
    // An error alert is a notice to the app (it opens the issue) but must be heard, so it uses the alerts channel
    if (spec.type === "alert" || (spec.type === "notice" && spec.payload?.issueId)) {
        return { channel: CHANNELS.alerts, level: "active", soundFile: "alert.wav", volume: null };
    }
    if (spec.type === "recovery") {
        return { channel: CHANNELS.recoveries, level: "active", soundFile: "recovery.wav", volume: null };
    }
    return { channel: CHANNELS.notices, level: "passive", soundFile: null, volume: null };
}

/**
 * @param {{type: string, state: ?string}} spec Spec from a builder
 * @returns {boolean} True for an emergency that is still ringing, which carries the action buttons
 */
function isRingingEmergency(spec) {
    return spec.type === "emergency" && spec.state === "ringing";
}

/**
 * Build an FCM HTTP v1 request body for one Android device. Every data value is a string, as FCM requires.
 * iPhones are not sent through FCM: Expo gives the app an APNs token, which FCM rejects. See `buildApnsRequest`.
 * @param {{platform: string, push_token: string}} device Registered device
 * @param {object} spec Spec from a builder
 * @param {"data"|"system"} form "data" lets the app show the notification, which allows buttons. "system" lets
 *   Google's service show it, with no buttons, and is the fallback when the app did not confirm a ring.
 * @returns {{message: object}} Request body
 * @throws {Error} When the device is not an Android phone
 */
function buildAndroidMessage(device, spec, form = "data") {
    if (device.platform !== "android") {
        throw new Error("FCM is used for Android only, iPhones are sent through APNs");
    }
    const presentation = presentationFor(spec);
    const body = JSON.stringify(spec.payload);

    if (form === "system") {
        return {
            message: {
                token: device.push_token,
                data: { body },
                android: {
                    priority: "HIGH",
                    notification: { title: spec.title, body: spec.message, channel_id: presentation.channel, tag: spec.tag },
                },
            },
        };
    }

    const data = {
        title: spec.title,
        message: spec.message,
        channelId: presentation.channel,
        tag: spec.tag,
        body,
    };
    if (isRingingEmergency(spec)) {
        data.categoryId = "emergency";
        data.sticky = "true";
    }
    return {
        message: {
            token: device.push_token,
            android: { priority: spec.type === "notice" ? "NORMAL" : "HIGH" },
            data,
        },
    };
}

/**
 * Spec for the notice that a newer app version can be installed. Old apps ignore `kind` and show a plain notice.
 * @param {string} version Version of the new app
 * @returns {object} Spec for the message builders
 */
function buildUpdateSpec(version) {
    return {
        type: "notice",
        ring: false,
        stage: 1,
        tag: `notice-update-${version}`,
        title: "Statusboard update available",
        message: `Version ${version} is ready to install.`,
        payload: { v: PAYLOAD_VERSION, type: "notice", ring: false, kind: "update", version },
    };
}

/** APNs rejects a collapse id longer than 64 bytes */
const MAX_COLLAPSE_ID_BYTES = 64;

/**
 * Build the headers and JSON body of an APNs request for one iPhone.
 * @param {{push_token: string, capabilities: ?object}} device Registered device
 * @param {object} spec Spec from a builder
 * @param {string} bundleId Bundle id of the app, which APNs calls the topic
 * @returns {{headers: Record<string, string>, body: object}} Request parts, sent to `/3/device/<token>`
 */
function buildApnsRequest(device, spec, bundleId) {
    const presentation = presentationFor(spec);
    const criticalAllowed = device.capabilities?.criticalAlerts === true;
    const level =
        presentation.level === "emergency" ? (criticalAllowed ? "critical" : "time-sensitive") : presentation.level;

    const aps = {
        alert: { title: spec.title, body: spec.message },
        "thread-id": spec.tag,
        "interruption-level": level,
    };
    if (level === "critical") {
        aps.sound = { critical: 1, name: "emergency_full.wav", volume: presentation.volume };
    } else if (level !== "passive") {
        aps.sound = presentation.soundFile;
    }
    if (isRingingEmergency(spec)) {
        aps.category = "emergency";
    }

    const headers = {
        "apns-topic": bundleId,
        "apns-push-type": "alert",
        "apns-priority": level === "passive" ? "5" : "10",
    };
    if (Buffer.byteLength(spec.tag) <= MAX_COLLAPSE_ID_BYTES) {
        headers["apns-collapse-id"] = spec.tag;
    }

    // The Expo library on iPhone reads the app data from the `body` key
    return { headers, body: { aps, body: spec.payload } };
}

module.exports = {
    CHANNELS,
    SEVERITIES,
    buildAlertSpec,
    buildAndroidMessage,
    buildApnsRequest,
    buildEmergencySpec,
    buildUpdateSpec,
    describeAlert,
    formatDuration,
    incidentKeyOf,
    parseStoredTime,
    presentationFor,
    resolveKind,
};
