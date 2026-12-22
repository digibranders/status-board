const yaml = require("js-yaml");
const { R } = require("redbean-node");
const Monitor = require("../model/monitor");
const { StatusboardServer } = require("../statusboard-server");
const { genSecret } = require("../../src/util");
const { cleanOptions, optionsOf } = require("./options");

const TYPES = ["http", "keyword", "json-query", "port", "ping", "dns", "push", "vendor", "real-browser", "group"];
const MAX_MONITORS = 500;
const MAX_WEBSITES = 100;
const HIDDEN = "(kept)";

/** Name in the API and in YAML: property of the monitor row */
const FIELDS = {
    name: "name",
    type: "type",
    description: "description",
    url: "url",
    hostname: "hostname",
    port: "port",
    interval: "interval",
    retryInterval: "retryInterval",
    retries: "maxretries",
    timeout: "timeout",
    method: "method",
    keyword: "keyword",
    invertKeyword: "invertKeyword",
    domainExpiry: "domainExpiryNotification",
    jsonPath: "jsonPath",
    jsonPathOperator: "jsonPathOperator",
    expectedValue: "expectedValue",
    severity: "severity",
    recoveryChecks: "recovery_threshold",
    slowMs: "slow_threshold",
    runbook: "runbook",
};
const NUMBERS = ["port", "interval", "retryInterval", "retries", "timeout", "recoveryChecks", "slowMs"];
const BOOLEANS = ["invertKeyword", "domainExpiry"];
const OTHER_FIELDS = ["statusCodes", "conditions", "options", "group", "channels", "active"];

/**
 * @param {string} userId Owner
 * @param {unknown} id Monitor id
 * @returns {Promise<object>} Monitor row
 * @throws {Error} When the user has no such monitor
 */
async function requireMonitor(userId, id) {
    const monitor = await R.findOne("monitor", " id = ? AND user_id = ? ", [Number(id) || 0, userId]);
    if (!monitor) {
        throw new Error("Monitor not found");
    }
    return monitor;
}

/**
 * Put the fields of the API onto a row.
 * @param {string} userId Owner
 * @param {object} bean Monitor row
 * @param {object} input Fields. Those left out keep their value.
 * @returns {Promise<void>}
 * @throws {Error} When a field is unknown or not valid
 */
async function applyFields(userId, bean, input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new Error("Invalid monitor, expected an object");
    }
    const unknown = Object.keys(input).filter((key) => !Object.hasOwn(FIELDS, key) && !OTHER_FIELDS.includes(key));
    if (unknown.length > 0) {
        throw new Error(`Invalid field ${unknown.join(", ")}`);
    }
    if (input.type !== undefined && !TYPES.includes(input.type)) {
        throw new Error(`Invalid type, expected one of ${TYPES.join(", ")}`);
    }
    if (bean.id && input.type !== undefined && input.type !== bean.type) {
        throw new Error("Invalid type, the type of a monitor cannot be changed here");
    }
    for (const [key, property] of Object.entries(FIELDS)) {
        const value = input[key];
        if (value === undefined) {
            continue;
        }
        if (NUMBERS.includes(key) ? value !== null && !Number.isFinite(value) : value !== null && typeof value === "object") {
            throw new Error(`Invalid ${key}`);
        }
        bean[property] = value;
    }
    if (typeof bean.name !== "string" || !bean.name.trim() || bean.name.length > 150) {
        throw new Error("Invalid name, expected 1 to 150 characters");
    }
    if (input.statusCodes !== undefined) {
        const codes = input.statusCodes;
        if (!Array.isArray(codes) || !codes.every((code) => /^\d{3}(-\d{3})?$/.test(code))) {
            throw new Error('Invalid statusCodes, expected a list such as ["200-299"]');
        }
        bean.accepted_statuscodes_json = JSON.stringify(codes.map(String));
    }
    if (input.conditions !== undefined) {
        if (!Array.isArray(input.conditions)) {
            throw new Error("Invalid conditions, expected a list");
        }
        bean.conditions = JSON.stringify(input.conditions);
    }
    if (input.options !== undefined || !bean.id) {
        const kept = optionsOf(bean).steps ?? [];
        const steps = input.options?.steps?.map?.((step, index) => {
            if (step?.value !== HIDDEN) {
                return step;
            }
            if (kept[index]?.target !== step.target) {
                throw new Error(`Invalid step ${index + 1}, its value is hidden and there is no earlier one to keep`);
            }
            return { ...step, value: kept[index].value };
        });
        const options = cleanOptions(bean.type, { ...input.options, ...(steps ? { steps } : {}) });
        bean.check_options = options ? JSON.stringify(options) : null;
    }
    if (input.group !== undefined) {
        const group = input.group
            ? await R.findOne("monitor", " name = ? AND type = 'group' AND user_id = ? ", [input.group, userId])
            : null;
        if (input.group && !group) {
            throw new Error(`Invalid group, there is no group named "${input.group}"`);
        }
        if (group && bean.id && (group.id === bean.id || (await Monitor.getAllChildrenIDs(bean.id)).includes(group.id))) {
            throw new Error("Invalid group, a group cannot be inside itself");
        }
        bean.parent = group?.id ?? null;
    }
}

/**
 * @param {string} userId Owner
 * @param {unknown} names Channel names
 * @returns {Promise<number[]>} Channel ids. Without names, the channels that are on by default.
 * @throws {Error} When a name is not known
 */
async function channelIds(userId, names) {
    const channels = await R.knex("notification").where({ user_id: userId });
    if (names === undefined) {
        return channels.filter((channel) => channel.is_default).map((channel) => channel.id);
    }
    if (!Array.isArray(names)) {
        throw new Error("Invalid channels, expected a list of names");
    }
    return names.map((name) => {
        const channel = channels.find((entry) => entry.name === name);
        if (!channel) {
            throw new Error(`Invalid channel, there is no channel named "${name}"`);
        }
        return channel.id;
    });
}

/**
 * Load a changed monitor into the running server and tell open browsers.
 * @param {string} userId Owner
 * @param {number} id Monitor
 * @returns {Promise<void>}
 */
async function reload(userId, id) {
    const server = StatusboardServer.getInstance();
    await server.monitorList[id]?.stop();
    delete server.monitorList[id];
    const monitor = await R.findOne("monitor", " id = ? ", [id]);
    if (await Monitor.isActive(id, monitor.active)) {
        server.monitorList[id] = monitor;
        await monitor.start(server.io);
    }
    await server.sendUpdateMonitorIntoList({ userID: userId }, id);
}

/**
 * @param {string} userId Owner
 * @param {object} bean Row with the new values
 * @param {object} input Fields as sent
 * @param {boolean} dryRun Check only
 * @returns {Promise<void>}
 */
async function save(userId, bean, input, dryRun = false) {
    const isNew = !bean.id;
    await applyFields(userId, bean, input);
    const channels = isNew || input.channels !== undefined ? await channelIds(userId, input.channels) : null;
    bean.validate();
    if (dryRun) {
        return;
    }
    if (input.active !== undefined) {
        bean.active = Boolean(input.active);
    }
    await R.store(bean);
    if (channels) {
        await R.knex.transaction(async (trx) => {
            await trx("monitor_notification").where({ monitor_id: bean.id }).del();
            for (const id of new Set(channels)) {
                await trx("monitor_notification").insert({ monitor_id: bean.id, notification_id: id });
            }
        });
    }
    await reload(userId, bean.id);
}

/**
 * @param {string} userId Owner
 * @param {string} type Monitor type
 * @returns {object} Row for a new monitor
 */
function newMonitor(userId, type) {
    const bean = R.dispense("monitor");
    Object.assign(bean, {
        user_id: userId,
        type: "http",
        interval: 60,
        retryInterval: 60,
        maxretries: 1,
        timeout: 48,
        active: true,
        accepted_statuscodes_json: '["200-299"]',
        conditions: "[]",
        rabbitmqNodes: "[]",
        kafkaProducerBrokers: "[]",
        kafkaProducerSaslOptions: '{"mechanism":"None"}',
        ...(type === "push" ? { pushToken: genSecret(32) } : {}),
    });
    return bean;
}

/**
 * @param {string} userId Owner
 * @param {object} input Fields
 * @param {object} options Options
 * @param {boolean} options.dryRun Check only
 * @returns {Promise<{monitor: object}>} The new monitor. A heartbeat monitor also tells its push token.
 * @throws {Error} When a field is not valid
 */
async function createMonitor(userId, input, { dryRun = false } = {}) {
    const [{ count }] = await R.knex("monitor").where({ user_id: userId }).count({ count: "*" });
    if (Number(count) >= MAX_MONITORS) {
        throw new Error(`Invalid request, at most ${MAX_MONITORS} monitors are allowed`);
    }
    const bean = newMonitor(userId, input?.type);
    await save(userId, bean, input, dryRun);
    return {
        monitor: { ...(dryRun ? {} : { id: bean.id }), ...(bean.pushToken ? { pushToken: bean.pushToken } : {}), name: bean.name },
    };
}

/**
 * @param {string} userId Owner
 * @param {number|string} id Monitor
 * @param {object} input Fields to change
 * @returns {Promise<{monitor: object}>} The monitor
 */
async function updateMonitor(userId, id, input) {
    const bean = await requireMonitor(userId, id);
    await save(userId, bean, input);
    return { monitor: { id: bean.id, name: bean.name } };
}

/**
 * @param {string} userId Owner
 * @param {number|string} id Monitor
 * @returns {Promise<{id: number, name: string}>} What was deleted. The monitors of a group stay.
 */
async function deleteMonitor(userId, id) {
    const bean = await requireMonitor(userId, id);
    if (bean.type === "group") {
        const children = await R.knex("monitor").where({ parent: bean.id }).select("id");
        await Monitor.unlinkAllChildren(bean.id);
        for (const child of children) {
            await StatusboardServer.getInstance().sendUpdateMonitorIntoList({ userID: userId }, child.id);
        }
    }
    await Monitor.deleteMonitor(bean.id, userId);
    await StatusboardServer.getInstance().sendDeleteMonitorFromList({ userID: userId }, bean.id);
    return { id: bean.id, name: bean.name };
}

/**
 * @param {string} userId Owner
 * @returns {Promise<string>} The monitors as YAML, without logins, headers and typed text
 */
async function exportConfig(userId) {
    const beans = await R.find("monitor", " user_id = ? ORDER BY type = 'group' DESC, name ", [userId]);
    const names = new Map(beans.map((bean) => [bean.id, bean.name]));
    const links = await R.knex("monitor_notification as mn")
        .join("notification as n", "n.id", "mn.notification_id")
        .where("n.user_id", userId)
        .select("mn.monitor_id", "n.name");
    const monitors = beans
        .filter((bean) => TYPES.includes(bean.type))
        .map((bean) => {
            const entry = {};
            for (const [key, property] of Object.entries(FIELDS)) {
                const value = bean[property];
                if (value !== null && value !== undefined && value !== "") {
                    entry[key] = BOOLEANS.includes(key) ? Boolean(value) : value;
                }
            }
            const options = optionsOf(bean);
            options.steps = options.steps?.map((step) => (step.value ? { ...step, value: HIDDEN } : step));
            return {
                ...entry,
                statusCodes: JSON.parse(bean.accepted_statuscodes_json),
                conditions: JSON.parse(bean.conditions || "[]"),
                ...(bean.check_options ? { options } : {}),
                group: names.get(bean.parent) ?? null,
                channels: links.filter((link) => link.monitor_id === bean.id).map((link) => link.name),
                active: Boolean(bean.active),
            };
        });
    return yaml.dump({ version: 1, monitors }, { lineWidth: 120, skipInvalid: true });
}

/**
 * Create and change monitors so that they match a file. A monitor is found by its name.
 * Monitors that are not in the file stay, and are named in the answer.
 * @param {string} userId Owner
 * @param {string} text YAML, as exportConfig writes it
 * @param {object} options Options
 * @param {boolean} options.dryRun Check only
 * @returns {Promise<{created: string[], updated: string[], notInFile: string[], dryRun: boolean}>} What changed
 * @throws {Error} Naming the monitor that is not valid. Nothing is saved unless every monitor is valid.
 */
async function applyConfig(userId, text, { dryRun = false } = {}) {
    let config;
    try {
        config = yaml.load(String(text));
    } catch (e) {
        throw new Error(`Invalid YAML: ${e.message}`);
    }
    if (config?.version !== 1 || !Array.isArray(config.monitors)) {
        throw new Error("Invalid file, expected version: 1 and a list of monitors");
    }
    const names = config.monitors.map((entry) => entry?.name);
    if (new Set(names).size !== names.length) {
        throw new Error("Invalid file, every monitor needs its own name");
    }
    const existing = await R.knex("monitor").where({ user_id: userId }).select("id", "name", "type");
    const idOf = (name) => {
        const matches = existing.filter((entry) => entry.name === name);
        if (matches.length > 1) {
            throw new Error(`Invalid file, there are ${matches.length} monitors named "${name}"`);
        }
        return matches[0]?.id;
    };
    const newGroups = config.monitors
        .filter((entry) => entry?.type === "group" && !idOf(entry.name))
        .map((entry) => entry.name);
    // Groups first, because other monitors name them
    const entries = [...config.monitors].sort((a, b) => (b?.type === "group") - (a?.type === "group"));
    const result = { created: [], updated: [], notInFile: [], dryRun };

    for (const check of dryRun ? [true] : [true, false]) {
        for (const entry of entries) {
            // While checking, a group from this file does not exist yet
            const input = check && newGroups.includes(entry?.group) ? { ...entry, group: undefined } : entry;
            const id = idOf(entry?.name);
            try {
                await save(userId, id ? await requireMonitor(userId, id) : newMonitor(userId, input?.type), input, check);
            } catch (e) {
                throw new Error(`Invalid monitor "${entry?.name}": ${e.message}`);
            }
            if (check) {
                result[id ? "updated" : "created"].push(entry.name);
            }
        }
    }
    result.notInFile = existing.filter((entry) => !names.includes(entry.name)).map((entry) => entry.name);
    return result;
}

/**
 * Change a few settings on many monitors.
 * @param {string} userId Owner
 * @param {number[]} ids Monitors
 * @param {{interval: number, group: string, channels: string[], severity: string}} changes Fields to change
 * @returns {Promise<{count: number}>} How many changed
 * @throws {Error} When one is not valid. Those before it are saved.
 */
async function bulkEdit(userId, ids, changes) {
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_MONITORS) {
        throw new Error("Invalid list of monitors");
    }
    const input = {};
    for (const key of ["interval", "group", "channels", "severity"]) {
        if (changes?.[key] !== undefined) {
            input[key] = changes[key];
        }
    }
    for (const id of ids) {
        await updateMonitor(userId, id, input);
    }
    return { count: ids.length };
}

/**
 * Create a website monitor for each address. One that cannot be added does not stop the others.
 * @param {string} userId Owner
 * @param {string[]} addresses Domains or web addresses
 * @param {object} settings Settings for all of them
 * @param {number} settings.interval Seconds between checks
 * @param {?string} settings.group Group they go in
 * @param {boolean} settings.newGroup Create the group when it does not exist
 * @param {string[]} settings.domainExpiry Those of the addresses that also warn before the domain expires
 * @param {boolean} settings.owned Did the user say that the sites are theirs?
 * @returns {Promise<{added: string[], ids: number[], skipped: {address: string, reason: string}[]}>} Result
 * @throws {Error} When the user did not say that the sites are theirs
 */
async function addWebsites(userId, addresses, { interval, group, newGroup = false, domainExpiry = [], owned }) {
    if (owned !== true) {
        throw new Error("Confirm that you own these websites or may monitor them");
    }
    if (!Array.isArray(addresses) || addresses.length === 0 || addresses.length > MAX_WEBSITES) {
        throw new Error(`Invalid list, expected 1 to ${MAX_WEBSITES} addresses`);
    }
    const result = { added: [], ids: [], skipped: [] };
    if (newGroup === true && !(await R.knex("monitor").where({ user_id: userId, type: "group", name: group }).first("id"))) {
        await createMonitor(userId, { type: "group", name: group });
    }
    const known = new Set(await R.knex("monitor").where({ user_id: userId, type: "http" }).pluck("url"));
    for (const address of addresses) {
        try {
            const url = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`);
            if (known.has(url.href)) {
                throw new Error("There is already a monitor for this address");
            }
            const name = `${url.host}${url.pathname === "/" ? "" : url.pathname}`.slice(0, 150);
            const { monitor } = await createMonitor(userId, {
                name,
                url: url.href,
                interval,
                retryInterval: interval,
                group,
                ...(Array.isArray(domainExpiry) && domainExpiry.includes(address) ? { domainExpiry: true } : {}),
            });
            known.add(url.href);
            result.added.push(name);
            result.ids.push(monitor.id);
        } catch (e) {
            result.skipped.push({ address: String(address).slice(0, 200), reason: e.message });
        }
    }
    return result;
}

module.exports = {
    addWebsites,
    applyConfig,
    bulkEdit,
    createMonitor,
    deleteMonitor,
    exportConfig,
    requireMonitor,
    updateMonitor,
};
