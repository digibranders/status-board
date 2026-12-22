const crypto = require("node:crypto");
const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { isSilenced } = require("../mobile/ack");
const { toSqlDateTime } = require("../mobile/time");
const { nextStep, quietMinutesLeft } = require("./policy");

/** How long other monitors get to fail too before one shared alert goes out */
const DEFAULT_GROUP_WAIT_SECONDS = 30;
/** An outage joins a group that opened at most this long ago */
const GROUP_WINDOW_MS = 10 * 60 * 1000;
/** Other places can reach it: wait this long, then alert anyway */
const LOCAL_HOLD_MS = 10 * 60 * 1000;
const MAX_LISTED = 15;

/**
 * Decides when an outage is announced, to whom, and as one message or several. Everything it still has to do is in the
 * database, so a restart loses nothing.
 *
 * Alert states: waiting (due at alert_due_at), sent, grouped, silenced (someone acknowledged first) and quiet (it ended,
 * before anyone was told).
 * @param {object} deps Dependencies
 * @param {(monitorId: number, outage: object, channels: object[]) => Promise<void>} deps.sendDown Announce one outage
 * @param {(channels: object[], message: string, meta: object) => Promise<void>} deps.sendText Send a plain message
 * @param {(monitor: object) => Promise<{state: string, places: object[]}>} deps.confirm Ask other locations
 * @param {(monitor: object, places: object[]) => Promise<string>} deps.trace Follow the way to a monitor
 * @param {() => Promise<{groupWaitSeconds: number, confirm: boolean}>} deps.settings Alert settings
 * @param {() => Promise<string>} deps.clock Local time as HH:mm
 * @param {(userId: string) => void} deps.changed Called when something about a user's outages changed
 * @param {() => number} deps.now Clock in milliseconds
 * @returns {object} Engine
 */
function createOutageEngine({
    sendDown,
    sendText,
    confirm,
    trace = async () => "",
    settings,
    clock,
    changed = () => {},
    now = Date.now,
}) {
    let running = null;
    let again = false;

    const sql = (ms) => toSqlDateTime(new Date(ms));
    const startOf = (outage) => Date.parse(`${outage.started_at.replace(" ", "T")}Z`);

    /**
     * @param {number} outageId Outage
     * @param {string} kind What happened
     * @param {string} body Details
     * @param {?string} userId Who did it, null for Statusboard itself
     * @returns {Promise<void>}
     */
    async function addEvent(outageId, kind, body = "", userId = null) {
        await R.knex("outage_event").insert({
            outage_id: outageId,
            kind,
            body: String(body).slice(0, 10000),
            user_id: userId,
            created_date: sql(now()),
        });
    }

    /**
     * @param {object} monitor Monitor row
     * @returns {Promise<?object>} Its escalation policy, or null
     */
    async function policyOf(monitor) {
        if (!monitor.escalation_policy_id) {
            return null;
        }
        const row = await R.knex("escalation_policy")
            .where({ id: monitor.escalation_policy_id, user_id: monitor.user_id })
            .first();
        return row
            ? {
                  steps: JSON.parse(row.steps),
                  repeatMinutes: row.repeat_minutes,
                  quietFrom: row.quiet_from,
                  quietTo: row.quiet_to,
              }
            : null;
    }

    /**
     * @param {object} monitor Monitor row
     * @param {?object} policy Its policy
     * @param {number} step Step of the policy
     * @returns {Promise<object[]>} Channels to use. A step whose channels were all deleted falls back to the monitor's own.
     */
    async function channelsFor(monitor, policy, step = 0) {
        if (policy) {
            const rows = await R.knex("notification")
                .where({ user_id: monitor.user_id, active: true })
                .whereIn("id", policy.steps[Math.min(step, policy.steps.length - 1)].notificationIds);
            if (rows.length > 0) {
                return rows;
            }
        }
        return R.knex("notification as n")
            .join("monitor_notification as mn", "mn.notification_id", "n.id")
            .where("mn.monitor_id", monitor.id)
            .select("n.*");
    }

    /**
     * @param {number} monitorId Monitor
     * @param {string} kind down or slow
     * @returns {Promise<?object>} The outage that has not ended
     */
    async function findOpen(monitorId, kind = "down") {
        return (
            (await R.knex("outage").where({ monitor_id: monitorId, kind }).whereNull("resolved_at").orderBy("id").first()) ??
            null
        );
    }

    /**
     * Record that a monitor went down and queue its alert.
     * @param {object} monitor Monitor
     * @param {object} input Input
     * @param {string} input.time Time of the failed check
     * @param {string} input.cause Why
     * @param {?object} input.evidence What the check saw
     * @param {"down"|"slow"} input.kind What is wrong
     * @returns {Promise<object>} The outage, the existing one when it was already open
     */
    async function open(monitor, { time, cause, evidence = null, kind = "down" }) {
        const existing = await findOpen(monitor.id, kind);
        if (existing) {
            return existing;
        }
        const severity = kind === "slow" ? "low" : (monitor.severity ?? "normal");
        const { groupWaitSeconds } = await settings();
        const policy = await policyOf(monitor);
        let due = now();
        if (severity !== "critical") {
            due += (groupWaitSeconds ?? DEFAULT_GROUP_WAIT_SECONDS) * 1000;
        }
        if (policy) {
            due = Math.max(due, now() + policy.steps[0].afterMinutes * 60 * 1000);
            if (severity === "low") {
                due = Math.max(due, now() + quietMinutesLeft(policy, await clock()) * 60 * 1000);
            }
        }
        const row = {
            outage_key: `${monitor.id}@${time}`,
            monitor_id: monitor.id,
            kind,
            cause: String(cause ?? ""),
            severity,
            started_at: time,
            evidence: evidence ? JSON.stringify(evidence) : null,
            alert_state: "waiting",
            alert_due_at: sql(due),
        };
        const [id] = await R.knex("outage").insert(row);
        await addEvent(id, "failed", cause);
        changed(monitor.user_id);
        if (severity === "critical") {
            // Not awaited: asking other places takes seconds and must not hold up the next check
            tick();
        }
        return { ...row, id };
    }

    /**
     * Record that a monitor works again.
     * @param {object} monitor Monitor
     * @param {object} input Input
     * @param {string} input.time Time of the good check
     * @param {string} input.message What the check returned
     * @param {"down"|"slow"} input.kind Which kind of outage ends
     * @param {boolean} input.silent Send nothing, not even for a group
     * @returns {Promise<{announce: boolean, outage: ?object, channels: ?object[]}>} Whether the caller should send its
     * normal recovery message, and to which channels. Null channels means the monitor's own.
     */
    async function resolve(monitor, { time, message = "", kind = "down", silent = false }) {
        const outage = await findOpen(monitor.id, kind);
        if (!outage) {
            return { announce: kind === "down", outage: null, channels: null };
        }
        const told = !["waiting", "quiet"].includes(outage.alert_state);
        await R.knex("outage")
            .where({ id: outage.id })
            .update({ resolved_at: time, next_step_at: null, ...(told ? {} : { alert_state: "quiet" }) });
        await addEvent(outage.id, "recovered", message);
        changed(monitor.user_id);

        if (silent) {
            return { announce: false, outage, channels: null };
        }
        if (outage.alert_state === "grouped") {
            await finishGroup(monitor, outage.group_key);
            return { announce: false, outage, channels: null };
        }
        const policy = await policyOf(monitor);
        const used = Math.max(1, outage.next_step);
        const channels = new Map();
        for (let step = 0; policy && step < Math.min(used, policy.steps.length); step++) {
            for (const channel of await channelsFor(monitor, policy, step)) {
                channels.set(channel.id, channel);
            }
        }
        return { announce: told, outage, channels: policy ? [...channels.values()] : null };
    }

    /**
     * Announce the end of a group once its last member is back.
     * @param {object} monitor Any member, for its channels
     * @param {string} groupKey Group
     * @returns {Promise<void>}
     */
    async function finishGroup(monitor, groupKey) {
        const members = await R.knex("outage").where({ group_key: groupKey }).select("resolved_at");
        if (members.some((member) => !member.resolved_at)) {
            return;
        }
        const title = `${members.length} monitors are back up`;
        await sendText(await channelsFor(monitor, await policyOf(monitor)), `✅ ${title}`, {
            kind: "group",
            monitorName: title,
        });
    }

    /**
     * @param {object} outage Outage
     * @param {object} monitor Its monitor
     * @param {object[]} places What other locations saw
     * @returns {Promise<void>} Never rejects
     */
    async function addRoute(outage, monitor, places) {
        try {
            const route = await trace(monitor, places);
            if (route) {
                await addEvent(outage.id, "route", route);
                changed(monitor.user_id);
            }
        } catch (e) {
            log.error("outage", `Cannot store the route: ${e.message}`);
        }
    }

    /**
     * @param {{outage: object, monitor: object}} entry Due outage with its monitor
     * @param {boolean} wanted Whether confirmation is switched on
     * @returns {Promise<boolean>} True when the alert may go out now
     */
    async function confirmed(entry, wanted) {
        const { outage, monitor } = entry;
        if (outage.confirm_state || !wanted || outage.kind !== "down") {
            return true;
        }
        const { state, places } = await confirm(monitor);
        const update = { confirm_state: state };
        if (state === "local") {
            update.alert_due_at = sql(now() + LOCAL_HOLD_MS);
        }
        await R.knex("outage").where({ id: outage.id }).update(update);
        if (state !== "unknown") {
            await addEvent(outage.id, state, JSON.stringify(places));
        }
        if (state === "confirmed") {
            // Not awaited: this takes many seconds and only adds to the incident page
            addRoute(outage, monitor, places);
        }
        return state !== "local";
    }

    /**
     * @param {object} outage Outage that was just announced
     * @param {?object} policy Policy
     * @param {string} state New alert state
     * @param {?string} groupKey Group it was announced with
     * @returns {Promise<void>}
     */
    async function markTold(outage, policy, state, groupKey = null) {
        const next = policy ? nextStep(policy, 1) : null;
        await R.knex("outage")
            .where({ id: outage.id })
            .update({
                alert_state: state,
                group_key: groupKey,
                next_step: 1,
                next_step_at: next ? sql(startOf(outage) + next.minutes * 60 * 1000) : null,
            });
    }

    /**
     * Announce the outages that are due.
     * @returns {Promise<void>}
     */
    async function announceDue() {
        const due = await R.knex("outage")
            .where("alert_state", "waiting")
            .whereNull("resolved_at")
            .where("alert_due_at", "<=", sql(now()))
            .orderBy("id");
        if (due.length === 0) {
            return;
        }
        const { confirm: wanted } = await settings();
        const ready = await Promise.all(
            due.map(async (outage) => {
                const monitor = await R.knex("monitor").where({ id: outage.monitor_id }).first();
                if (!monitor?.active) {
                    // Paused: the alert stays due, so it goes out if the monitor is resumed and still down
                    return null;
                }
                if (await isSilenced(outage.outage_key, new Date(now()))) {
                    await R.knex("outage").where({ id: outage.id }).update({ alert_state: "silenced" });
                    return null;
                }
                if (!(await confirmed({ outage, monitor }, wanted))) {
                    return null;
                }
                // It may have recovered while other places were asked
                const current = await R.knex("outage").where({ id: outage.id }).first();
                return current.resolved_at ? null : { outage: current, monitor, policy: await policyOf(monitor) };
            })
        );

        const batches = new Map();
        for (const entry of ready.filter(Boolean)) {
            const channels = await channelsFor(entry.monitor, entry.policy);
            if (entry.outage.kind === "slow") {
                await markTold(entry.outage, null, "sent");
                await sendText(channels, `🟡 [${entry.monitor.name}] ${entry.outage.cause}`, {
                    kind: "slow",
                    monitorId: entry.monitor.id,
                    monitorName: entry.monitor.name,
                });
            } else if (entry.outage.severity === "critical") {
                // A critical outage is never hidden inside a list
                await announceOne(entry, channels);
            } else {
                // Only monitors that alert the same people may share a message, or a client could see another client's
                const audience = `${entry.monitor.user_id}:${channels
                    .map((channel) => channel.id)
                    .sort((a, b) => a - b)
                    .join(",")}`;
                const batch = batches.get(audience) ?? { audience, channels, entries: [] };
                batch.entries.push(entry);
                batches.set(audience, batch);
            }
            changed(entry.monitor.user_id);
        }
        for (const batch of batches.values()) {
            await announceBatch(batch);
        }
    }

    /**
     * @param {{outage: object, monitor: object, policy: ?object}} entry Outage
     * @param {object[]} channels Channels
     * @returns {Promise<void>}
     */
    async function announceOne({ outage, monitor, policy }, channels) {
        await markTold(outage, policy, "sent");
        await sendDown(monitor.id, outage, channels);
    }

    /**
     * @param {{audience: string, channels: object[], entries: object[]}} batch Outages for the same people
     * @returns {Promise<void>}
     */
    async function announceBatch({ audience, channels, entries }) {
        const prefix = `${crypto.createHash("sha256").update(audience).digest("hex").slice(0, 16)}-`;
        const recent = await R.knex("outage")
            .where("group_key", "like", `${prefix}%`)
            .where("started_at", ">=", sql(now() - GROUP_WINDOW_MS))
            .whereNull("resolved_at")
            .orderBy("id", "desc")
            .first("group_key");
        if (entries.length === 1 && !recent) {
            await announceOne(entries[0], channels);
            return;
        }
        const groupKey = recent?.group_key ?? `${prefix}${entries[0].outage.id}`;
        for (const { outage, policy } of entries) {
            await markTold(outage, policy, "grouped", groupKey);
        }
        const members = await R.knex("outage as o")
            .join("monitor as m", "m.id", "o.monitor_id")
            .where("o.group_key", groupKey)
            .whereNull("o.resolved_at")
            .orderBy("o.id")
            .select("o.id", "o.cause", "m.name");
        const title = members.length === 1 ? `${members[0].name} is down` : `${members.length} monitors are down`;
        const lines = members.slice(0, MAX_LISTED).map((member) => `${member.name}: ${member.cause || "not responding"}`);
        if (members.length > MAX_LISTED) {
            lines.push(`and ${members.length - MAX_LISTED} more`);
        }
        await sendText(channels, `🔴 ${title}\n${lines.join("\n")}`, { kind: "group", monitorName: title });
        for (const { outage } of entries) {
            await addEvent(outage.id, "grouped", title);
        }
    }

    /**
     * Take the next escalation step of outages nobody has acknowledged.
     * @returns {Promise<void>}
     */
    async function escalateDue() {
        const due = await R.knex("outage")
            .whereNull("resolved_at")
            .where("next_step_at", "<=", sql(now()))
            .orderBy("id");
        for (const outage of due) {
            const monitor = await R.knex("monitor").where({ id: outage.monitor_id }).first();
            const policy = monitor?.active ? await policyOf(monitor) : null;
            const step = policy ? nextStep(policy, outage.next_step) : null;
            const ack = await R.knex("incident_ack").where({ incident_key: outage.outage_key }).first();
            if (!step || ack?.acked_at) {
                await R.knex("outage").where({ id: outage.id }).update({ next_step_at: null });
                continue;
            }
            if (ack?.snoozed_until && ack.snoozed_until > sql(now())) {
                await R.knex("outage").where({ id: outage.id }).update({ next_step_at: ack.snoozed_until });
                continue;
            }
            const following = nextStep(policy, outage.next_step + 1);
            await R.knex("outage")
                .where({ id: outage.id })
                .update({
                    next_step: outage.next_step + 1,
                    // Never in the past, or an outage found after a long stop would run all its steps at once
                    next_step_at: following
                        ? sql(Math.max(startOf(outage) + following.minutes * 60 * 1000, now() + 60 * 1000))
                        : null,
                });
            const channels = await channelsFor(monitor, policy, step.step);
            await addEvent(outage.id, "escalated", channels.map((channel) => channel.name).join(", "));
            await sendDown(monitor.id, outage, channels);
            changed(monitor.user_id);
        }
    }

    /**
     * Do everything that is due. Calls that arrive while it runs cause one more round.
     * @returns {Promise<void>} Resolves when the work is done, never rejects
     */
    function tick() {
        if (running) {
            again = true;
            return running;
        }
        running = (async () => {
            do {
                again = false;
                for (const work of [announceDue, escalateDue]) {
                    try {
                        await work();
                    } catch (e) {
                        log.error("outage", `Cannot process alerts: ${e.message}`);
                    }
                }
            } while (again);
            running = null;
        })();
        return running;
    }

    /**
     * @param {number} monitorId Monitor
     * @returns {Promise<boolean>} True when a "still down" reminder of the monitor itself should go out
     */
    async function remindable(monitorId) {
        const outage = await findOpen(monitorId);
        return !outage || (outage.alert_state === "sent" && !outage.next_step_at);
    }

    return { addEvent, findOpen, open, remindable, resolve, tick };
}

module.exports = { createOutageEngine };
