const { R } = require("redbean-node");
const { checkLogin } = require("../util-server");
const { log } = require("../../src/util");
const { addOutageNote, getOutage, listOutages } = require("../outages/queries");
const { requestSummary } = require("../outages/summary");
const { normalizePolicy } = require("../outages/policy");

const MAX_PAGE = 100;

/**
 * @param {object} row escalation_policy row
 * @returns {object} Policy for the browser
 */
function publicPolicy(row) {
    return {
        id: row.id,
        name: row.name,
        steps: JSON.parse(row.steps),
        repeatMinutes: row.repeat_minutes,
        quietFrom: row.quiet_from,
        quietTo: row.quiet_to,
        monitors: Number(row.monitors ?? 0),
    };
}

/**
 * Events for the incident pages and the escalation policies.
 * @param {object} socket Socket.io socket
 * @returns {void}
 */
function outageSocketHandler(socket) {
    const handle = (event, work) => {
        socket.on(event, async (...args) => {
            const callback = args.pop();
            if (typeof callback !== "function") {
                return;
            }
            try {
                checkLogin(socket);
                callback({ ok: true, ...(await work(...args)) });
            } catch (e) {
                log.error("outage", `${event}: ${e.message}`);
                callback({ ok: false, msg: e.message });
            }
        });
    };

    handle("getOutages", ({ state, before, search, limit } = {}) =>
        listOutages({
            userId: socket.userID,
            state,
            before,
            search,
            limit: Math.min(Math.max(Number(limit) || 50, 1), MAX_PAGE),
            monitorIds: socket.access?.scope && [...socket.access.scope.monitorIds],
        })
    );
    handle("getOutage", (id) => getOutage(socket.userID, id));
    handle("addOutageNote", async (id, kind, text) => {
        await addOutageNote(socket.userID, id, kind, text, socket.access?.accountId);
        return {};
    });

    handle("askIncidentSummary", async (id) => {
        await requestSummary(socket.userID, id, socket.access?.accountId);
        return {};
    });

    handle("getEscalationPolicies", async () => ({
        policies: (
            await R.knex("escalation_policy as p")
                .where("p.user_id", socket.userID)
                .orderBy("p.name")
                .select(
                    "p.*",
                    R.knex.raw("(SELECT COUNT(*) FROM monitor m WHERE m.escalation_policy_id = p.id) AS monitors")
                )
        ).map(publicPolicy),
    }));
    handle("saveEscalationPolicy", async (input) => {
        const policy = normalizePolicy(input);
        const ids = [...new Set(policy.steps.flatMap((step) => step.notificationIds))];
        const found = await R.knex("notification").where({ user_id: socket.userID }).whereIn("id", ids).select("id");
        if (found.length !== ids.length) {
            throw new Error("A step uses a channel that does not exist");
        }
        const row = {
            name: policy.name,
            steps: JSON.stringify(policy.steps),
            repeat_minutes: policy.repeatMinutes,
            quiet_from: policy.quietFrom,
            quiet_to: policy.quietTo,
        };
        if (input.id) {
            const changed = await R.knex("escalation_policy")
                .where({ id: Number(input.id) || 0, user_id: socket.userID })
                .update(row);
            if (!changed) {
                throw new Error("Policy not found");
            }
            return { id: Number(input.id) };
        }
        const [id] = await R.knex("escalation_policy").insert({ ...row, user_id: socket.userID });
        return { id };
    });
    handle("deleteEscalationPolicy", async (id) => {
        const where = { id: Number(id) || 0, user_id: socket.userID };
        if (!(await R.knex("escalation_policy").where(where).first("id"))) {
            throw new Error("Policy not found");
        }
        await R.knex.transaction(async (trx) => {
            await trx("monitor").where({ escalation_policy_id: where.id }).update({ escalation_policy_id: null });
            await trx("escalation_policy").where(where).delete();
        });
        return {};
    });
}

module.exports = { outageSocketHandler };
