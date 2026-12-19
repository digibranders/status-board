const { UP, PENDING } = require("../../src/util");
const { MonitorType } = require("./monitor-type");
const { R } = require("redbean-node");
const { assign, workloadKey } = require("../servers/matching");
const { deriveProjectStatus } = require("../servers/status");
const { isServerSilent } = require("../servers/time");

/**
 * Parse JSON safely with fallback.
 * @param {?string} raw JSON string
 * @param {any} fallback Fallback value
 * @returns {any} Parsed value
 */
function parseJson(raw, fallback) {
    if (!raw) {
        return fallback;
    }
    try {
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

class ServerProjectMonitorType extends MonitorType {
    name = "server-project";
    allowCustomStatus = true;

    /**
     * @inheritdoc
     */
    async check(monitor, heartbeat, _server) {
        const project = await R.knex("server_project").where({ monitor_id: monitor.id }).first();
        if (!project) {
            throw new Error("Project not found");
        }

        const serverRow = await R.knex("server").where({ id: project.server_id }).first();
        if (!serverRow) {
            throw new Error("Server not found");
        }

        const nowSec = Math.floor(Date.now() / 1000);
        const silent = isServerSilent(serverRow.last_seen, nowSec);

        const allRawProjects = await R.knex("server_project")
            .where({ server_id: serverRow.id })
            .orderBy("priority", "asc")
            .orderBy("id", "asc");
        const allProjects = allRawProjects.map((p) => ({
            ...p,
            rules: parseJson(p.rules, []),
        }));

        const snapshot = parseJson(serverRow.snapshot, []);
        const snapAssign = assign(snapshot, allProjects);
        const matched = snapshot
            .filter((w) => snapAssign.get(workloadKey(w)) === project.id)
            .map((w) => ({ key: workloadKey(w), state: w.state }));

        const allRegistry = await R.knex("server_workload")
            .where({ server_id: serverRow.id, job: false })
            .select("kind", "name", "retired");
        const regAssign = assign(allRegistry, allProjects);

        const registered = [];
        let hasMatchedEver = matched.length > 0;
        for (const r of allRegistry) {
            const k = workloadKey(r);
            if (regAssign.get(k) === project.id) {
                hasMatchedEver = true;
                if (!r.retired) {
                    registered.push(k);
                }
            }
        }

        const recentEvents = await R.knex("server_event")
            .where({ server_id: serverRow.id, project_id: project.id })
            .andWhere("ts", ">=", nowSec - 600)
            .select("kind", "ts");
        let restartsLast10m = 0;
        let newOom = false;
        const oomCutoff = Math.max(nowSec - 90, Number(serverRow.last_seq ?? 0) - 60);
        for (const ev of recentEvents) {
            if (ev.kind === "restart") {
                restartsLast10m++;
            } else if (ev.kind === "oom" && ev.ts >= oomCutoff) {
                newOom = true;
            }
        }

        const derived = deriveProjectStatus({
            matched,
            registered,
            restartsLast10m,
            newOom,
            serverSilent: silent,
            hasMatchedEver,
        });

        if (derived.status === "up") {
            heartbeat.status = UP;
            heartbeat.msg = derived.reason;
            return;
        }
        if (derived.status === "degraded" || derived.status === "unknown") {
            heartbeat.status = PENDING;
            heartbeat.msg = derived.reason;
            return;
        }
        throw new Error(derived.reason);
    }
}

module.exports = {
    ServerProjectMonitorType,
};
