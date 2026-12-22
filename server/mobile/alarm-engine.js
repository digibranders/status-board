const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { buildAlertSpec, buildEmergencySpec } = require("./push-payload");
const { isSilenced } = require("./ack");
const { toSqlDateTime } = require("./time");
const { seesMonitor } = require("../team/access");

/** Wait after ring 1, then after ring 2 */
const RING_DELAYS_SECONDS = [60, 120];
/** Wait after ring 3 and every later ring */
const REPEAT_SECONDS = 180;
const GIVE_UP_SECONDS = 30 * 60;
/** How long the app has to confirm a ring before the system notification is sent as a fallback */
const RECEIPT_TIMEOUT_SECONDS = 20;
const MAX_GROUP_DEPTH = 20;

/**
 * @param {string} text A stored time such as "2026-12-03 09:14:02"
 * @returns {number} Milliseconds since the epoch
 */
function parseStoredTime(text) {
    return Date.parse(text.replace(" ", "T") + "Z");
}

/**
 * Build a push for someone limited to some brands.
 * @param {object[]} rows alarm_incident rows
 * @param {import("../team/access").Scope} scope What the person may see
 * @param {(own: object[]) => object} build Builds the push from the rows that are left
 * @returns {?object} Push, or null when none of the rows is theirs
 */
function scoped(rows, scope, build) {
    const own = rows.filter((row) => seesMonitor(scope, row.monitor_id));
    return own.length > 0 ? build(own) : null;
}

/**
 * The alarm engine owns alarm sessions in the database. It is driven by `open`, `resolve` and `onSilenced`, plus a
 * regular `tick` that walks the ring ladder, resends unconfirmed rings and restarts alarms after a snooze.
 * @param {object} deps Dependencies
 * @param {{send: Function}} deps.sender Push sender
 * @param {(userId: string, startedAt: number, now: number) => Promise<?string>} deps.phonesOf Whose phones ring, null for all
 * @param {() => number} deps.now Clock in milliseconds
 * @param {(userId: string, state: object) => void} deps.emitState Called when the alarm state of a user changes
 * @param {(row: object) => Promise<void>} deps.recordDelivery Stores a delivery log row
 * @returns {object} Engine
 */
function createAlarmEngine({
    sender,
    phonesOf = async () => null,
    now = Date.now,
    emitState = () => {},
    recordDelivery = async () => {},
}) {
    /** @type {Map<string, Promise<unknown>>} Tail of the work queued for each user */
    const locks = new Map();
    let ticking = false;

    /**
     * Run work for a user after the work already queued for that user, so two critical monitors failing in the same
     * instant cannot create two sessions.
     * @param {string} userId User
     * @param {() => Promise<*>} work Work to run
     * @returns {Promise<*>} Result of the work
     */
    function withLock(userId, work) {
        const run = (locks.get(userId) ?? Promise.resolve()).then(work);
        const tail = run.catch(() => undefined);
        locks.set(userId, tail);
        tail.then(() => {
            if (locks.get(userId) === tail) {
                locks.delete(userId);
            }
        });
        return run;
    }

    /** @returns {string} The current time as the database stores it */
    const nowSql = () => toSqlDateTime(new Date(now()));

    /**
     * Subquery for the newest heartbeat of the incident's monitor, when it came after the incident opened and has one
     * of the given statuses. Heartbeats at or before `opened_at` are ignored, because the heartbeat that caused the
     * incident is stored after the push provider runs.
     * @param {number[]} statuses Heartbeat statuses to match
     * @returns {function(this: import("knex").Knex.QueryBuilder): void} Builder callback for whereExists and whereNotExists
     */
    function latestLaterHeartbeat(statuses) {
        return function () {
            this.select(R.knex.raw("1"))
                .from("heartbeat as h")
                .whereRaw("h.monitor_id = i.monitor_id")
                .whereRaw("h.time > i.opened_at")
                .whereIn("h.status", statuses)
                .whereRaw("h.time = (select max(h2.time) from heartbeat as h2 where h2.monitor_id = i.monitor_id)");
        };
    }

    /**
     * @param {?string} userId Restrict to one user, or null for all users
     * @returns {import("knex").Knex.QueryBuilder} Query for open incidents that are not muted, acknowledged or snoozed,
     *   and whose monitor is neither paused nor in maintenance, because neither sends an "up" to end the alarm
     */
    function activeMembersQuery(userId) {
        const query = R.knex("alarm_incident as i")
            .join("monitor as m", "m.id", "i.monitor_id")
            .leftJoin("incident_ack as a", "a.incident_key", "i.incident_key")
            .where("m.active", true)
            .whereNotExists(latestLaterHeartbeat([1, 3]))
            .whereNull("i.resolved_at")
            .whereNull("i.muted_at")
            .whereNull("a.acked_at")
            .where((q) => q.whereNull("a.snoozed_until").orWhere("a.snoozed_until", "<=", nowSql()));
        if (userId !== null) {
            query.where("i.user_id", userId);
        }
        return query;
    }

    /**
     * A monitor in a paused group gets no heartbeats but keeps its own active flag, so the query cannot see it.
     * @param {number} monitorId Monitor id
     * @returns {Promise<boolean>} True when a group above the monitor is paused
     */
    async function hasPausedAncestor(monitorId) {
        let current = await R.knex("monitor").where({ id: monitorId }).first("parent");
        // The depth limit stops a corrupt parent cycle from looping forever
        for (let depth = 0; depth < MAX_GROUP_DEPTH && current?.parent; depth++) {
            current = await R.knex("monitor").where({ id: current.parent }).first("active", "parent");
            if (current && !current.active) {
                return true;
            }
        }
        return false;
    }

    /**
     * @param {string} userId User
     * @returns {Promise<object[]>} Incidents that should keep ringing, oldest first
     */
    async function activeMembers(userId) {
        const rows = await activeMembersQuery(userId).orderBy("i.id").select("i.*");
        const members = [];
        for (const row of rows) {
            if (!(await hasPausedAncestor(row.monitor_id))) {
                members.push(row);
            }
        }
        return members;
    }

    /**
     * @param {string} userId User
     * @returns {Promise<?object>} The session that has not ended, if any
     */
    async function activeSession(userId) {
        return (await R.knex("alarm_session").where({ user_id: userId }).whereNull("ended_at").first()) ?? null;
    }

    /**
     * @param {string} userId User
     * @returns {Promise<object[]>} Every unresolved incident of the user
     */
    function openIncidents(userId) {
        return R.knex("alarm_incident").where({ user_id: userId }).whereNull("resolved_at").orderBy("id");
    }

    /**
     * @param {object[]} rows Incident rows
     * @returns {{incidentKey: string, monitorId: number, monitorName: string, cause: string}[]} Incidents for the spec builder
     */
    function toSpecIncidents(rows) {
        return rows.map((row) => ({
            incidentKey: row.incident_key,
            monitorId: row.monitor_id,
            monitorName: row.monitor_name,
            cause: row.cause ?? "",
        }));
    }

    /**
     * @param {object} session Session row
     * @param {object[]} members Incidents in the alarm
     * @param {number} stage Stage of the ring
     * @returns {object} Ringing emergency spec
     */
    function ringSpec(session, members, stage) {
        return buildEmergencySpec({
            sessionId: session.id,
            stage,
            state: "ringing",
            ring: true,
            incidents: toSpecIncidents(members),
            startedAt: parseStoredTime(session.started_at),
            now: now(),
        });
    }

    /**
     * Send a ring, remember which devices got it and schedule the next one.
     * @param {object} session Session row
     * @param {object[]} members Incidents in the alarm
     * @param {number} stage Stage of the ring
     * @returns {Promise<{total: number, delivered: number, firstError: ?string, results: object[]}>} Send outcome, never throws
     */
    async function ring(session, members, stage) {
        let delivery;
        try {
            delivery = await sender.send(session.user_id, ringSpec(session, members, stage), {
                onlyAccount: await phonesOf(session.user_id, parseStoredTime(session.started_at), now()),
                forScope: (scope) => scoped(members, scope, (own) => ringSpec(session, own, stage)),
            });
        } catch (e) {
            delivery = { total: 0, delivered: 0, firstError: e.message, results: [] };
        }

        const sentAt = nowSql();
        for (const result of delivery.results.filter((r) => r.ok)) {
            await R.knex("alarm_ring").insert({
                session_id: session.id,
                device_id: result.deviceId,
                stage,
                form: result.platform === "ios" ? "apns" : "data",
                sent_at: sentAt,
            });
        }

        const delay = RING_DELAYS_SECONDS[stage - 1] ?? REPEAT_SECONDS;
        await R.knex("alarm_session")
            .where({ id: session.id })
            .update({ stage, next_ring_at: toSqlDateTime(new Date(now() + delay * 1000)) });
        return delivery;
    }

    /**
     * Update the alarm notification in place without a sound. Errors are logged, not thrown.
     * @param {object} session Session row
     * @param {"ringing"|"acknowledged"|"snoozed"|"gave_up"} state State to show
     * @returns {Promise<void>}
     */
    async function quietUpdate(session, state) {
        try {
            const incidents = await openIncidents(session.user_id);
            if (incidents.length === 0) {
                return;
            }
            const build = (shown) =>
                buildEmergencySpec({
                    sessionId: session.id,
                    stage: session.stage,
                    state,
                    ring: false,
                    incidents: toSpecIncidents(shown),
                    startedAt: parseStoredTime(session.started_at),
                    now: now(),
                });
            await sender.send(session.user_id, build(incidents), {
                onlyAccount: await phonesOf(session.user_id, parseStoredTime(session.started_at), now()),
                forScope: (scope) => scoped(incidents, scope, build),
            });
        } catch (e) {
            log.error("alarm", `Cannot update the alarm notification: ${e.message}`);
        }
    }

    /**
     * @param {object} session Session row
     * @param {string} reason Why it ended
     * @returns {Promise<void>}
     */
    async function endSession(session, reason) {
        await R.knex("alarm_session")
            .where({ id: session.id })
            .update({ ended_at: nowSql(), end_reason: reason, next_ring_at: null });
    }

    /**
     * Start a session for a user and ring stage 1.
     * @param {string} userId User
     * @param {?number} notificationId Channel the alarm came from
     * @returns {Promise<{total: number, delivered: number, firstError: ?string, results: object[]}>} Send outcome
     */
    async function startSession(userId, notificationId) {
        const [id] = await R.knex("alarm_session").insert({
            user_id: userId,
            notification_id: notificationId ?? null,
            started_at: nowSql(),
            stage: 1,
        });
        const session = await R.knex("alarm_session").where({ id }).first();
        return ring(session, await activeMembers(userId), 1);
    }

    /**
     * @param {string} userId User
     * @returns {Promise<void>}
     */
    async function emit(userId) {
        try {
            emitState(userId, await getState(userId));
        } catch (e) {
            log.error("alarm", `Cannot publish the alarm state: ${e.message}`);
        }
    }

    /**
     * An outage of a critical monitor has started.
     * @param {object} input Input
     * @param {string} input.userId Owner of the monitor
     * @param {?number} input.notificationId Channel the alarm came from
     * @param {number} input.monitorId Monitor id
     * @param {string} input.monitorName Monitor name
     * @param {string} input.incidentKey Incident key
     * @param {string} input.cause Why it is down
     * @returns {Promise<{status: "known"|"silenced"|"joined"|"rang", delivery?: object}>} What happened
     */
    function open({ userId, notificationId, monitorId, monitorName, incidentKey, cause }) {
        return withLock(userId, async () => {
            const existing = await R.knex("alarm_incident")
                .whereNull("resolved_at")
                .where((q) => q.where({ incident_key: incidentKey }).orWhere({ monitor_id: monitorId }))
                .first();
            if (existing || (await R.knex("alarm_incident").where({ incident_key: incidentKey }).first())) {
                return { status: "known" };
            }
            await R.knex("alarm_incident").insert({
                user_id: userId,
                monitor_id: monitorId,
                incident_key: incidentKey,
                monitor_name: monitorName,
                cause,
                opened_at: nowSql(),
            });

            if (await isSilenced(incidentKey, new Date(now()))) {
                return { status: "silenced" };
            }

            const session = await activeSession(userId);
            if (session) {
                await quietUpdate(session, "ringing");
                await emit(userId);
                return { status: "joined" };
            }

            const delivery = await startSession(userId, notificationId);
            await emit(userId);
            return { status: "rang", delivery };
        });
    }

    /**
     * Mark incidents resolved and end or update the session to match.
     * @param {string} userId Owner
     * @param {number[]} rowIds Incident rows to close
     * @returns {Promise<?string>} Tag of the alarm notification a recovery should replace, or null while others remain open
     */
    async function closeIncidents(userId, rowIds) {
        await R.knex("alarm_incident").whereIn("id", rowIds).update({ resolved_at: nowSql() });

        if ((await openIncidents(userId)).length === 0) {
            const newest = await R.knex("alarm_session").where({ user_id: userId }).orderBy("id", "desc").first();
            if (!newest) {
                return null;
            }
            if (!newest.ended_at) {
                await endSession(newest, "recovered");
            }
            return `alarm-${newest.id}`;
        }

        const session = await activeSession(userId);
        if (session) {
            if ((await activeMembers(userId)).length === 0) {
                await endSession(session, "acknowledged");
            } else {
                await quietUpdate(session, "ringing");
            }
        }
        return null;
    }

    /**
     * An outage has ended. Closes every open incident of the monitor, whatever key it was opened under, because the
     * key built on "up" can differ from the one built on "down".
     * @param {object} input Input
     * @param {string} input.incidentKey Incident key of the recovery
     * @param {number} input.monitorId Monitor id, 0 or missing to match by key only
     * @returns {Promise<{wasAlarm: boolean, replaceTag: ?string}>} Whether the outage was part of an alarm, and the tag of the alarm notification a recovery should replace
     */
    async function resolve({ incidentKey, monitorId }) {
        const matching = () =>
            R.knex("alarm_incident")
                .whereNull("resolved_at")
                .where((q) => {
                    q.where({ incident_key: incidentKey });
                    if (monitorId) {
                        q.orWhere({ monitor_id: monitorId });
                    }
                });
        const found = await matching().first();
        if (!found) {
            return { wasAlarm: false, replaceTag: null };
        }
        return withLock(found.user_id, async () => {
            const rows = await matching().where({ user_id: found.user_id });
            if (rows.length === 0) {
                return { wasAlarm: false, replaceTag: null };
            }
            const replaceTag = await closeIncidents(found.user_id, rows.map((row) => row.id));
            await emit(found.user_id);
            return { wasAlarm: true, replaceTag };
        });
    }

    /**
     * Call after an acknowledgement or snooze was stored.
     * @param {string} userId User who acknowledged or snoozed
     * @returns {Promise<void>}
     */
    function onSilenced(userId) {
        return withLock(userId, async () => {
            const session = await activeSession(userId);
            if (session) {
                if ((await activeMembers(userId)).length === 0) {
                    const snoozed = await R.knex("alarm_incident as i")
                        .join("incident_ack as a", "a.incident_key", "i.incident_key")
                        .where("i.user_id", userId)
                        .whereNull("i.resolved_at")
                        .whereNull("a.acked_at")
                        .where("a.snoozed_until", ">", nowSql())
                        .first("i.id");
                    const reason = snoozed ? "snoozed" : "acknowledged";
                    await endSession(session, reason);
                    await quietUpdate(session, reason);
                } else {
                    await quietUpdate(session, "ringing");
                }
            }
            await emit(userId);
        });
    }

    /**
     * Close incidents whose monitor came back up without anyone announcing it, such as after maintenance, and replace
     * the alarm notification with a recovery.
     * @returns {Promise<void>}
     */
    async function runRecoveries() {
        const recovered = (userId) => {
            const query = R.knex("alarm_incident as i").whereNull("i.resolved_at").whereExists(latestLaterHeartbeat([1]));
            return userId === null ? query : query.where("i.user_id", userId);
        };
        const users = await recovered(null).distinct("i.user_id");

        for (const { user_id: userId } of users) {
            try {
                await withLock(userId, async () => {
                    const rows = await recovered(userId).select("i.*");
                    if (rows.length === 0) {
                        return;
                    }
                    const replaceTag = await closeIncidents(userId, rows.map((row) => row.id));
                    for (const row of rows) {
                        try {
                            const downSeconds = Math.floor((now() - parseStoredTime(row.opened_at)) / 1000);
                            const spec = buildAlertSpec(
                                {
                                    type: "recovery",
                                    kind: "up",
                                    severity: "critical",
                                    monitorId: row.monitor_id,
                                    monitorName: row.monitor_name,
                                    incidentKey: row.incident_key,
                                    cause: "",
                                    downSeconds,
                                },
                                replaceTag ? { tag: replaceTag } : {}
                            );
                            await sender.send(userId, spec, {
                                forScope: (scope) => scoped([row], scope, () => spec),
                            });
                        } catch (e) {
                            log.error("alarm", `Cannot send the recovery: ${e.message}`);
                        }
                    }
                    await emit(userId);
                });
            } catch (e) {
                log.error("alarm", `Cannot close recovered incidents for ${userId}: ${e.message}`);
            }
        }
    }

    /**
     * Ring the next stage, or end, for every session that is due.
     * @returns {Promise<void>}
     */
    async function runDueRings() {
        const due = await R.knex("alarm_session").whereNull("ended_at").where("next_ring_at", "<=", nowSql());
        for (const { id, user_id: userId } of due) {
            try {
                await withLock(userId, async () => {
                    const session = await R.knex("alarm_session").where({ id }).first();
                    if (!session || session.ended_at) {
                        return;
                    }
                    const members = await activeMembers(userId);
                    if (members.length === 0) {
                        await endSession(session, "cleared");
                    } else if (now() - parseStoredTime(session.started_at) >= GIVE_UP_SECONDS * 1000) {
                        await R.knex("alarm_incident")
                            .whereIn("id", members.map((member) => member.id))
                            .update({ muted_at: nowSql() });
                        await endSession(session, "gave_up");
                        await quietUpdate(session, "gave_up");
                    } else {
                        const delivery = await ring(session, members, session.stage + 1);
                        if (session.notification_id !== null) {
                            for (const member of members) {
                                await recordDelivery({
                                    result: {
                                        notificationId: session.notification_id,
                                        name: "Phone push",
                                        status: delivery.delivered > 0 ? "ok" : "error",
                                        error: delivery.firstError,
                                        latencyMs: 0,
                                    },
                                    monitorId: member.monitor_id,
                                    incidentKey: member.incident_key,
                                    kind: "down",
                                });
                            }
                        }
                    }
                    await emit(userId);
                });
            } catch (e) {
                log.error("alarm", `Cannot ring session ${id}: ${e.message}`);
            }
        }
    }

    /**
     * Resend rings the app did not confirm as a system notification, once per ring.
     * @returns {Promise<void>}
     */
    async function runFallbacks() {
        const cutoff = toSqlDateTime(new Date(now() - RECEIPT_TIMEOUT_SECONDS * 1000));
        const pending = await R.knex("alarm_ring as r")
            .join("alarm_session as s", "s.id", "r.session_id")
            .where("r.form", "data")
            .whereNull("r.received_at")
            .whereNull("r.fallback_at")
            .where("r.sent_at", "<=", cutoff)
            .whereNull("s.ended_at")
            .whereRaw("r.stage = s.stage")
            .select("r.id", "s.user_id");

        for (const { id, user_id: userId } of pending) {
            try {
                await withLock(userId, async () => {
                    const row = await R.knex("alarm_ring").where({ id }).first();
                    const session = row && (await R.knex("alarm_session").where({ id: row.session_id }).first());
                    if (!row || row.received_at || row.fallback_at || !session || session.ended_at || session.stage !== row.stage) {
                        return;
                    }
                    const members = await activeMembers(userId);
                    if (members.length > 0) {
                        try {
                            await sender.send(userId, ringSpec(session, members, session.stage), {
                                androidForm: "system",
                                forScope: (scope) =>
                                    scoped(members, scope, (own) => ringSpec(session, own, session.stage)),
                                deviceIds: [row.device_id],
                            });
                        } catch (e) {
                            log.error("alarm", `Cannot send the fallback ring: ${e.message}`);
                        }
                    }
                    await R.knex("alarm_ring").where({ id }).update({ fallback_at: nowSql() });
                });
            } catch (e) {
                log.error("alarm", `Cannot check ring ${id}: ${e.message}`);
            }
        }
    }

    /**
     * Start an alarm for users that have a ringing incident but no session, which is what restarts it after a snooze.
     * @returns {Promise<void>}
     */
    async function runWakeUps() {
        const users = await activeMembersQuery(null)
            .whereNotExists(function () {
                this.select(R.knex.raw("1"))
                    .from("alarm_session as s")
                    .whereRaw("s.user_id = i.user_id")
                    .whereNull("s.ended_at");
            })
            .distinct("i.user_id");

        for (const { user_id: userId } of users) {
            try {
                await withLock(userId, async () => {
                    if ((await activeSession(userId)) || (await activeMembers(userId)).length === 0) {
                        return;
                    }
                    const previous = await R.knex("alarm_session").where({ user_id: userId }).orderBy("id", "desc").first();
                    await startSession(userId, previous?.notification_id ?? null);
                    await emit(userId);
                });
            } catch (e) {
                log.error("alarm", `Cannot restart the alarm for ${userId}: ${e.message}`);
            }
        }
    }

    /**
     * Do the periodic work. Never throws, and does nothing while the previous tick is still running.
     * @returns {Promise<void>}
     */
    async function tick() {
        if (ticking) {
            return;
        }
        ticking = true;
        try {
            for (const [name, part] of [
                ["recoveries", runRecoveries],
                ["rings", runDueRings],
                ["fallbacks", runFallbacks],
                ["wake-ups", runWakeUps],
            ]) {
                try {
                    await part();
                } catch (e) {
                    log.error("alarm", `Tick part "${name}" failed: ${e.message}`);
                }
            }
        } finally {
            ticking = false;
        }
    }

    /**
     * The app calls this when it received a ring, so the fallback is not sent.
     * @param {object} input Input
     * @param {string} input.userId Caller
     * @param {number} input.deviceId Device that received the ring
     * @param {number} input.sessionId Session of the ring
     * @param {number} input.stage Stage of the ring
     * @returns {Promise<boolean>} True when a ring was marked as received
     */
    async function receipt({ userId, deviceId, sessionId, stage }) {
        const device = await R.knex("mobile_device").where({ id: deviceId, user_id: userId }).first("id");
        if (!device) {
            return false;
        }
        const changed = await R.knex("alarm_ring")
            .where({ session_id: sessionId, device_id: deviceId, stage })
            .whereNull("received_at")
            .update({ received_at: nowSql() });
        return changed > 0;
    }

    /**
     * @param {string} userId User
     * @param {number} sessionId Session the caller is acting on
     * @returns {Promise<string[]>} Keys of the incidents still ringing, or none when the session is not the active one
     */
    async function activeIncidentKeys(userId, sessionId) {
        const session = await activeSession(userId);
        if (!session || session.id !== sessionId) {
            return [];
        }
        return (await activeMembers(userId)).map((row) => row.incident_key);
    }

    /**
     * @param {string} userId User
     * @returns {Promise<object>} The active session and every open incident of the user
     */
    async function getState(userId) {
        const session = await activeSession(userId);
        const activeIds = new Set((await activeMembers(userId)).map((row) => row.id));
        const rows = await R.knex("alarm_incident as i")
            .leftJoin("incident_ack as a", "a.incident_key", "i.incident_key")
            .where("i.user_id", userId)
            .whereNull("i.resolved_at")
            .orderBy("i.id")
            .select("i.*", "a.acked_at", "a.snoozed_until");

        return {
            session: session
                ? { id: session.id, stage: session.stage, startedAt: session.started_at, nextRingAt: session.next_ring_at }
                : null,
            incidents: rows.map((row) => ({
                incidentKey: row.incident_key,
                monitorId: row.monitor_id,
                monitorName: row.monitor_name,
                cause: row.cause,
                openedAt: row.opened_at,
                ackedAt: row.acked_at ?? null,
                snoozedUntil: row.snoozed_until ?? null,
                ringing: Boolean(session) && activeIds.has(row.id),
            })),
        };
    }

    return { open, resolve, onSilenced, tick, receipt, activeIncidentKeys, getState };
}

module.exports = {
    GIVE_UP_SECONDS,
    RECEIPT_TIMEOUT_SECONDS,
    REPEAT_SECONDS,
    RING_DELAYS_SECONDS,
    createAlarmEngine,
};
