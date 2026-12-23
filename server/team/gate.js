const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { parseIncidentKey } = require("../mobile/ack");
const { requireOutage } = require("../outages/queries");
const { loadScope, seesMonitor } = require("./access");
const { writeAudit } = require("./audit");

/** Everyone, to follow monitors and incidents */
const BASIC = [
    "disconnectOtherSocketClients",
    "getMarkers",
    "getMobilePushStatus",
    "getMonitor",
    "getMonitorBeats",
    "getMonitorChartData",
    "getMonitorExtras",
    "getMonitorList",
    "getOnCall",
    "getOutage",
    "getOutages",
    "getProjectBrands",
    "getSettings",
    "getTags",
    "monitorImportantHeartbeatListCount",
    "monitorImportantHeartbeatListPaged",
    "needSetup",
    "removeMobileDevice",
];
/** Act on an incident: members and people who get alerts */
const RESPOND = ["acknowledgeIncident", "addOutageNote", "snoozeIncident"];
/** Look at everything else: viewers and members */
const READ = [
    "checkDomain",
    // Views belong to the person, so everyone who sees errors may save their own
    "deleteErrorView",
    "getBrandReports",
    "getCiAttention",
    "getCiCapacity",
    "getCiOverview",
    "getCiRepo",
    "getCiRepos",
    "getCiRun",
    "getCiRunLive",
    "getCiRuns",
    "getCiSummary",
    "getCiWorkflow",
    "getCiWorkflowRuns",
    "getCiWorkflows",
    "getErrorIssue",
    "getErrorIssues",
    "getErrorPeople",
    "getErrorProject",
    "getErrorProjects",
    "getErrorReleases",
    "getErrorRules",
    "getErrorSuspects",
    "getErrorViews",
    "getEscalationPolicies",
    "getFleet",
    "getGameList",
    "getIncidentHistory",
    "getMaintenance",
    "getMaintenanceList",
    "getMaintenanceStatusPage",
    "getMonitorEvents",
    "getMonitorMaintenance",
    "getOutageReport",
    "getServer",
    "getServerFindings",
    "getServerProjectEvents",
    "getServerProjects",
    "getServerSeries",
    "getServerStacked",
    "getSlowSuggestion",
    "getStatusPage",
    "getVendorComponents",
    "getVendors",
    "getWebVitals",
    "saveErrorView",
];
/** Change what is monitored and what visitors read: members */
const EDIT = [
    "add",
    "addErrorNote",
    "addMaintenance",
    "addMaintenanceStatusPage",
    "addMonitorMaintenance",
    "addMonitorTag",
    "addTag",
    "addWebsites",
    // The report names errors and servers of every brand, so people limited to brands cannot ask
    "askIncidentSummary",
    "bulkEditMonitors",
    "clearEvents",
    "clearHeartbeats",
    "deleteErrorRule",
    "deleteIncident",
    "deleteMaintenance",
    "deleteMonitor",
    "deleteMonitorTag",
    "deleteTag",
    "editIncident",
    "editMaintenance",
    "editMonitor",
    "editMonitorTag",
    "editTag",
    "mergeErrorIssues",
    "pauseMaintenance",
    "pauseMonitor",
    "postIncident",
    "postIncidentUpdate",
    "proposeWebsite",
    "resolveIncident",
    "resumeMaintenance",
    "resumeMonitor",
    "saveErrorRule",
    "setErrorIssueFields",
    "setServerFinding",
    "splitErrorIssue",
    "testMonitor",
    "unpinIncident",
    "updateErrorIssues",
];
/**
 * Settings, keys, channels, servers and people. The gate refuses every event it does not know, so this list only
 * exists to make a test fail when someone adds an event without deciding who may use it.
 * Status page settings are here because a page can load a script on the address the admins sign in to.
 */
const ADMIN = [
    "addAPIKey",
    "addDockerHost",
    "addErrorProject",
    "addNotification",
    "addProxy",
    "addRemoteBrowser",
    "addServer",
    "addStatusPage",
    "addTeamMember",
    "checkApprise",
    "clearMobileApnsConfig",
    "clearMobilePushServiceAccount",
    "clearStatistics",
    "createErrorUploadToken",
    "deleteAPIKey",
    "deleteBrandReport",
    "deleteDockerHost",
    "deleteErrorProject",
    "deleteEscalationPolicy",
    "deleteNotification",
    "deleteProxy",
    "deleteRemoteBrowser",
    "deleteServer",
    "deleteServerApp",
    "deleteServerProject",
    "deleteStatusPage",
    "disableAPIKey",
    "editTeamMember",
    "enableAPIKey",
    "getAPIKeyList",
    "getAuditLog",
    // A log can show more of a private repository than its results do
    "getCiJobLog",
    "getDatabaseSize",
    "getPM2ProcessList",
    "getPushExample",
    "getRunnerSetup",
    "getRunnerStatus",
    "getTeam",
    "getWebpushVapidPublicKey",
    "initServerTimezone",
    "previewServerRules",
    "removeTeamMember",
    "renameServer",
    "renewBrandReportLink",
    "reorderServerApps",
    "reorderServerProjects",
    "resetErrorProjectKey",
    "retireServerWorkload",
    "rotateRunnerSecret",
    "rotateServerToken",
    "saveBrandReport",
    "saveErrorProject",
    "saveEscalationPolicy",
    "saveMobileApnsConfig",
    "saveMobilePushServiceAccount",
    "saveRunner",
    "saveRunnerToken",
    "saveServerApp",
    "saveServerProject",
    "saveStatusPage",
    "setOnCall",
    "setProjectBrands",
    "setSettings",
    "shrinkDatabase",
    "suggestServerProjects",
    "testChrome",
    "testDockerHost",
    "testNotification",
    "testRemoteBrowser",
];

const ALLOWED = {
    notify: new Set([...BASIC, ...RESPOND]),
    viewer: new Set([...BASIC, ...READ]),
    member: new Set([...BASIC, ...READ, ...RESPOND, ...EDIT]),
};
// Reading is not worth a line in the audit log. Neither is a try-out that stores nothing.
const NOT_AUDITED = new Set([
    ...BASIC.filter((event) => event !== "removeMobileDevice"),
    ...READ,
    ...ADMIN.filter((event) => /^(get|check|test|preview|suggest|init)/.test(event)),
    "testMonitor",
    "proposeWebsite",
]);

const always = () => true;
const byMonitor = ([monitorId], scope) => seesMonitor(scope, monitorId);
const byIncident = async ([id], scope, ownerId) => seesMonitor(scope, (await requireOutage(ownerId, id)).monitor_id);
const byKey = ([key], scope) => seesMonitor(scope, parseIncidentKey(key).monitorId);

/** What someone limited to brands may ask, and whether these arguments stay inside the brands */
const SCOPED = {
    acknowledgeIncident: byKey,
    addOutageNote: byIncident,
    deleteErrorView: always,
    disconnectOtherSocketClients: always,
    getErrorIssue: async ([id], scope) => {
        const issue = await R.knex("error_issue").where({ id: Number(id) || 0 }).first("project_id");
        return Boolean(issue) && scope.errorProjectIds.has(issue.project_id);
    },
    // These lists are cut to the scope by their handlers
    getErrorIssues: always,
    getErrorProjects: always,
    getErrorViews: always,
    getMarkers: ([what], scope) => !what?.serverId && seesMonitor(scope, what?.monitorId),
    getMobilePushStatus: always,
    getMonitor: byMonitor,
    getMonitorBeats: byMonitor,
    getMonitorChartData: byMonitor,
    getMonitorExtras: byMonitor,
    getMonitorList: always,
    getOutage: byIncident,
    getOutages: always,
    getProjectBrands: always,
    getSettings: always,
    monitorImportantHeartbeatListCount: byMonitor,
    monitorImportantHeartbeatListPaged: byMonitor,
    needSetup: always,
    removeMobileDevice: always,
    saveErrorView: always,
    snoozeIncident: byKey,
};
/** Lists that every screen loads. An empty answer keeps the screens quiet for people limited to brands. */
const EMPTY = { getErrorPeople: { people: [] }, getFleet: { servers: [] }, getTags: { tags: [] } };

const PUBLIC_SETTINGS = [
    "disableAuth",
    "entryPage",
    "keepDataPeriodDays",
    "primaryBaseURL",
    "serverTimezone",
    "tlsExpiryNotifyDays",
];
/** Fields that Monitor.toJSON() adds with includeSensitiveData */
const SECRET_FIELDS = [
    "headers",
    "body",
    "grpcBody",
    "grpcMetadata",
    "basic_auth_user",
    "basic_auth_pass",
    "oauth_client_id",
    "oauth_client_secret",
    "oauth_token_url",
    "oauth_scopes",
    "oauth_audience",
    "oauth_auth_method",
    "bearer_token",
    "gamedigToken",
    "pushToken",
    "databaseConnectionString",
    "radiusUsername",
    "radiusPassword",
    "radiusSecret",
    "mqttUsername",
    "mqttPassword",
    "mqttWebsocketPath",
    "authWorkstation",
    "authDomain",
    "tlsCa",
    "tlsCert",
    "tlsKey",
    "kafkaProducerSaslOptions",
    "options",
    "rabbitmqUsername",
    "rabbitmqPassword",
    "sshUsername",
    "sshPassword",
    "sshPrivateKey",
    "sshPassphrase",
];

const pick = (object, keys) => Object.fromEntries(keys.filter((key) => key in object).map((key) => [key, object[key]]));

/**
 * @param {import("./access").Access} access Who asks
 * @param {object} monitor Monitor for the web app
 * @returns {object} The same without credentials, unless they may edit it
 */
function cleanMonitor(access, monitor) {
    if (access.role === "member" && !access.scope) {
        return monitor;
    }
    const copy = { ...monitor, includeSensitiveData: false };
    for (const field of SECRET_FIELDS) {
        delete copy[field];
    }
    return copy;
}

/**
 * @param {import("./access").Access} access Who asks
 * @param {string} event Event name
 * @param {unknown[]} args Its arguments
 * @returns {Promise<boolean>} Whether they may do this
 */
async function mayCall(access, event, args) {
    if (access.role === "admin") {
        return true;
    }
    if (!ALLOWED[access.role]?.has(event)) {
        return false;
    }
    if (!access.brands) {
        return true;
    }
    access.scope = await loadScope(access.ownerId, access.brands);
    return Object.hasOwn(SCOPED, event) && Boolean(await SCOPED[event](args, access.scope, access.ownerId));
}

/**
 * Take out of an answer what the person may not see.
 * @param {import("./access").Access} access Who asked
 * @param {string} event Event name
 * @param {object} answer Answer of the handler
 * @returns {object} Answer to send
 */
function cleanAnswer(access, event, answer) {
    if (access.role === "admin" || !answer?.ok) {
        return answer;
    }
    if (event === "getSettings") {
        return { ...answer, data: pick(answer.data ?? {}, PUBLIC_SETTINGS) };
    }
    if (event === "getMonitor" && answer.monitor) {
        return { ...answer, monitor: cleanMonitor(access, answer.monitor) };
    }
    if (event === "getOutage" && access.scope) {
        return {
            ...answer,
            nearby: answer.nearby.filter(({ monitorId }) => seesMonitor(access.scope, monitorId)),
            errors: [],
            serverEvents: [],
            // Written from what happened in every brand
            timeline: answer.timeline.filter(({ kind }) => kind !== "ai_summary"),
        };
    }
    return answer;
}

/** Messages that carry nothing private */
const OPEN_MESSAGES = new Set([
    "ciRunsChanged",
    "deleteMonitorFromList",
    "errorsChanged",
    "info",
    "loginRequired",
    "monitorTypeList",
    "outagesChanged",
    "refresh",
    "serversChanged",
    "session",
    "setup",
]);
const MONITOR_MESSAGES = new Set([
    "avgPing",
    "certInfo",
    "domainInfo",
    "heartbeatList",
    "importantHeartbeatList",
    "uptime",
]);

/**
 * Decide what a message from the server becomes for someone who is not an admin.
 * @param {import("./access").Access} access Who receives it
 * @param {string} event Event name
 * @param {unknown[]} args Its arguments
 * @returns {?unknown[]} Arguments to send, or null to send nothing
 */
function cleanMessage(access, event, args) {
    if (access.role === "admin") {
        return args;
    }
    const [first, ...rest] = args;
    const forMember = access.role === "member" && !access.scope;
    if (OPEN_MESSAGES.has(event)) {
        return args;
    }
    if (MONITOR_MESSAGES.has(event)) {
        return seesMonitor(access.scope, first) ? args : null;
    }
    switch (event) {
        case "heartbeat":
            return seesMonitor(access.scope, first.monitorID) ? args : null;
        case "monitorList":
        case "updateMonitorIntoList": {
            const seen = Object.entries(first).filter(([id]) => seesMonitor(access.scope, id));
            return [Object.fromEntries(seen.map(([id, monitor]) => [id, cleanMonitor(access, monitor)])), ...rest];
        }
        case "alarmState": {
            const incidents = first.incidents.filter(({ monitorId }) => seesMonitor(access.scope, monitorId));
            return [{ ...first, session: incidents.length > 0 ? first.session : null, incidents }];
        }
        case "maintenanceList":
        case "statusPageList":
            return access.scope || access.role === "notify" ? [{}] : args;
        case "notificationList":
            return [
                forMember
                    ? first.map((item) => {
                          const { type, name } = JSON.parse(item.config || "{}");
                          return { ...pick(item, ["id", "name", "isDefault", "active"]), config: JSON.stringify({ type, name }) };
                      })
                    : [],
            ];
        case "proxyList":
            return [forMember ? first.map((item) => pick(item, ["id", "protocol", "host", "port", "active", "default"])) : []];
        case "dockerHostList":
        case "remoteBrowserList":
            return [forMember ? first.map((item) => pick(item, ["id", "name"])) : []];
        default:
            return null;
    }
}

/**
 * Put the rules in front of every event of a signed-in socket, and behind it for what the server sends.
 * @param {object} socket Socket.io socket
 * @param {import("./access").Access} access What this person may do
 * @returns {void}
 */
function guardSocket(socket, access) {
    const actorName = socket.session?.user?.username ?? socket.session?.user?.name;
    socket.access = access;

    socket.use(async (packet, next) => {
        const [event] = packet;
        const callback = typeof packet.at(-1) === "function" ? packet.at(-1) : null;
        const args = packet.slice(1, callback ? -1 : undefined);
        try {
            if (access.brands && Object.hasOwn(EMPTY, event)) {
                callback?.({ ok: true, ...EMPTY[event] });
                return;
            }
            if (!(await mayCall(access, event, args))) {
                callback?.({ ok: false, msg: "Your role does not allow this." });
                return;
            }
        } catch (error) {
            callback?.({ ok: false, msg: error.message });
            return;
        }
        if (callback) {
            packet[packet.length - 1] = (answer, ...more) => {
                if (answer?.ok && !NOT_AUDITED.has(event)) {
                    writeAudit(access, actorName, event, args).catch((e) => log.error("team", `Cannot write the audit log: ${e.message}`));
                }
                callback(cleanAnswer(access, event, answer), ...more);
            };
        }
        next();
    });

    if (access.role !== "admin") {
        const emit = socket.emit.bind(socket);
        socket.emit = (event, ...args) => {
            const clean = cleanMessage(access, event, args);
            return clean ? emit(event, ...clean) : false;
        };
    }
}

const teamRoom = (ownerId) => `team:${ownerId}`;

/**
 * Join the room of the owner. People who are not admins get their own room, as a message to a room of socket.io is
 * the same for everyone in it.
 * @param {object} socket Socket.io socket after guardSocket()
 * @returns {void}
 */
function joinRooms(socket) {
    socket.join(socket.access.role === "admin" ? socket.access.ownerId : teamRoom(socket.access.ownerId));
}

/**
 * Pass every message for an owner on to the people of the team, through their own filter.
 * @param {object} io Socket.io server
 * @returns {void}
 */
function relayToTeam(io) {
    const namespace = io.of("/");
    const { adapter } = namespace;
    const broadcast = adapter.broadcast.bind(adapter);
    adapter.broadcast = (packet, options) => {
        broadcast(packet, options);
        for (const room of options.rooms ?? []) {
            for (const id of adapter.rooms.get(teamRoom(room)) ?? []) {
                if (!options.except?.has(id)) {
                    namespace.sockets.get(id)?.emit(...packet.data);
                }
            }
        }
    };
}

module.exports = {
    EVENTS: { ADMIN, BASIC, EDIT, READ, RESPOND },
    SECRET_FIELDS,
    cleanAnswer,
    cleanMessage,
    guardSocket,
    joinRooms,
    mayCall,
    relayToTeam,
};
