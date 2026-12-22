const { R } = require("redbean-node");
const { toSqlDateTime } = require("../mobile/time");
const { requireServer } = require("./servers");
const { supported, supportEnd } = require("./support");

/** Services that should never answer the whole internet */
const RISKY_PORTS = {
    21: "FTP",
    23: "Telnet",
    1433: "SQL Server",
    2375: "Docker API",
    3306: "MySQL",
    5432: "PostgreSQL",
    5984: "CouchDB",
    6379: "Redis",
    9200: "Elasticsearch",
    11211: "Memcached",
    27017: "MongoDB",
};
// shortcut: ports from here on are handed out at random, so they are left out; list them when a real service uses one
const FIRST_RANDOM_PORT = 32768;
const WARN_BEFORE_DAYS = 90;
/** A person mistypes a password a few times, a program guesses until it works */
const GUESSED_AFTER_FAILURES = 10;
/** Every public server gets some of these a day */
const MANY_FAILED_LOGINS = 500;
const DAY_MS = 24 * 60 * 60 * 1000;
const STAYS_ACCEPTED = ["port", "password", "attempts"];
const STATES = { accept: "accepted", reopen: "open" };

/**
 * What is not safe on a server.
 * @param {?object} facts Facts from the agent
 * @param {object[]} software Software from the agent
 * @param {number} now Current time, milliseconds
 * @returns {{findings: object[], known: Set<string>}} Findings, and the kinds that could be judged at all
 */
function judge(facts, software, now = Date.now()) {
    const findings = [];
    const known = new Set(["reboot"]);
    if (facts?.reboot_required) {
        findings.push({ kind: "reboot", subject: "", severity: "medium", data: {} });
    }
    if (Number.isInteger(facts?.security_updates)) {
        known.add("updates");
        if (facts.security_updates > 0) {
            const data = { security: facts.security_updates, all: facts.updates ?? facts.security_updates };
            findings.push({ kind: "updates", subject: "", severity: "medium", data });
        }
    }
    if (Array.isArray(facts?.open_ports)) {
        known.add("port");
        for (const port of facts.open_ports.filter((number) => number < FIRST_RANDOM_PORT)) {
            const service = RISKY_PORTS[port] ?? null;
            findings.push({ kind: "port", subject: String(port), severity: service ? "high" : "medium", data: { service } });
        }
    }
    if (facts?.logins) {
        known.add("guessed").add("password").add("attempts");
        const { failed, accepted } = facts.logins;
        const withPassword = accepted.filter(({ method }) => /^(password|keyboard-interactive)/.test(method));
        const guessed = withPassword.filter(({ failures }) => failures >= GUESSED_AFTER_FAILURES);
        for (const { user, ip, failures } of guessed) {
            findings.push({ kind: "guessed", subject: `${user}@${ip}`, severity: "high", data: { user, ip, failures } });
        }
        for (const user of new Set(withPassword.map((login) => login.user))) {
            findings.push({ kind: "password", subject: user, severity: "medium", data: {} });
        }
        if (failed >= MANY_FAILED_LOGINS) {
            findings.push({ kind: "attempts", subject: "", severity: "medium", data: { failed } });
        }
    }
    const support = supported(facts, software).map((item) => ({ ...item, end: supportEnd(item) }));
    if (support.length > 0 && support.every(({ end }) => end !== null)) {
        known.add("support");
    }
    for (const { name, version, end } of support) {
        const days = typeof end === "string" ? Math.floor((Date.parse(end) - now) / DAY_MS) : end === true ? -1 : Infinity;
        if (end !== null && days < WARN_BEFORE_DAYS) {
            findings.push({
                kind: "support",
                subject: `${name} ${version}`.slice(0, 100),
                severity: days < 0 ? "high" : "medium",
                data: { name, version, end: typeof end === "string" ? end : null, ended: days < 0 },
            });
        }
    }
    return { findings, known };
}

/**
 * Store what is wrong now and close what is not any more.
 * @param {number} serverId Server
 * @param {?object} facts Facts from the agent
 * @param {object[]} software Software from the agent
 * @param {{baseline: boolean}} options baseline: these are the first ports seen, so ordinary ones are taken as expected
 * @returns {Promise<void>}
 */
async function syncFindings(serverId, facts, software, { baseline = false } = {}) {
    const { findings, known } = judge(facts, software);
    const seen = toSqlDateTime(new Date());
    const stored = await R.knex("server_finding").where({ server_id: serverId });
    const keyOf = ({ kind, subject }) => `${kind}:${subject}`;
    const byKey = new Map(stored.map((row) => [keyOf(row), row]));

    for (const { kind, subject, severity, data } of findings) {
        const row = byKey.get(keyOf({ kind, subject }));
        const fields = { severity, data: JSON.stringify(data), last_seen: seen };
        if (!row) {
            const state = baseline && kind === "port" && severity !== "high" ? "accepted" : "open";
            await R.knex("server_finding").insert({ ...fields, server_id: serverId, kind, subject, state, first_seen: seen });
        } else {
            const again = row.state === "resolved" ? { state: "open", first_seen: seen } : {};
            await R.knex("server_finding").where({ id: row.id }).update({ ...fields, ...again });
        }
    }

    const current = new Set(findings.map(keyOf));
    const gone = stored.filter(
        // What was accepted for good stays accepted, so a service that restarts or a next sign-in does not raise it again
        (row) =>
            known.has(row.kind) &&
            !current.has(keyOf(row)) &&
            row.state !== "resolved" &&
            !(STAYS_ACCEPTED.includes(row.kind) && row.state === "accepted")
    );
    if (gone.length > 0) {
        await R.knex("server_finding")
            .whereIn("id", gone.map((row) => row.id))
            .update({ state: "resolved" });
    }
}

/**
 * @param {string} userId Owner
 * @param {number} serverId Server
 * @returns {Promise<object[]>} Open and accepted findings, the worst first
 */
async function listFindings(userId, serverId) {
    const server = await requireServer(userId, serverId);
    const rows = await R.knex("server_finding")
        .where({ server_id: server.id })
        .whereNot("state", "resolved")
        .orderByRaw("CASE state WHEN 'open' THEN 0 ELSE 1 END, CASE severity WHEN 'high' THEN 0 ELSE 1 END, kind, id");
    return rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        subject: row.subject,
        severity: row.severity,
        state: row.state,
        data: JSON.parse(row.data),
        firstSeen: row.first_seen,
    }));
}

/**
 * @param {string} userId Owner
 * @param {number} serverId Server
 * @param {number} findingId Finding
 * @param {"accept"|"reopen"} action What to do
 * @returns {Promise<void>}
 * @throws {Error} When the finding or the action does not exist
 */
async function setFinding(userId, serverId, findingId, action) {
    const server = await requireServer(userId, serverId);
    if (!Object.hasOwn(STATES, action)) {
        throw new Error("Invalid action, expected accept or reopen");
    }
    const changed = await R.knex("server_finding")
        .where({ id: Number(findingId) || 0, server_id: server.id })
        .update({ state: STATES[action] });
    if (!changed) {
        throw new Error("Finding not found");
    }
}

module.exports = { judge, listFindings, setFinding, syncFindings };
