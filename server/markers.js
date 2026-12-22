const { R } = require("redbean-node");
const { parseSqlDateTime } = require("./servers/time");

const MAX_MARKERS = 100;
const EVENT_KINDS = ["reboot", "upgrade"];

/**
 * What changed around a server, monitor or app: deploys, reboots and upgrades, to draw on its charts.
 * @param {string} userId Owner
 * @param {{serverId: ?number, monitorId: ?number}} what One of the two
 * @param {number} from Start, seconds
 * @returns {Promise<{ts: number, kind: "deploy"|"reboot"|"upgrade", text: string}[]>} Oldest first
 */
async function listMarkers(userId, { serverId = null, monitorId = null }, from) {
    const since = Number(from);
    if (!Number.isFinite(since)) {
        throw new Error("Invalid start");
    }
    const owned = R.knex("server as s").where("s.user_id", userId);
    let servers = [];
    let projects = [];
    if (serverId) {
        servers = await owned.where("s.id", Number(serverId) || 0).pluck("s.id");
        projects = await R.knex("server_project")
            .whereIn("server_id", servers)
            .whereNotNull("error_project_id")
            .pluck("error_project_id");
    } else {
        const id = Number(monitorId) || 0;
        projects = await R.knex("error_project").where({ user_id: userId, monitor_id: id }).pluck("id");
        const linked = await owned
            .join("server_project as p", "p.server_id", "s.id")
            .where((q) => q.where("p.monitor_id", id).orWhere("s.monitor_id", id).orWhereIn("p.error_project_id", projects))
            .select("s.id", "p.monitor_id", "p.error_project_id");
        servers = [...new Set(linked.map((row) => row.id))];
        projects.push(...linked.filter((row) => row.monitor_id === id && row.error_project_id).map((row) => row.error_project_id));
    }

    const events = await R.knex("server_event")
        .whereIn("server_id", servers)
        .whereIn("kind", EVENT_KINDS)
        .andWhere("ts", ">=", since)
        .orderBy("ts", "desc")
        .limit(MAX_MARKERS)
        .select("ts", "kind", "detail");
    const releases = await R.knex("error_release as r")
        .join("error_project as p", "p.id", "r.project_id")
        .where("p.user_id", userId)
        .whereIn("p.id", projects)
        .orderByRaw("COALESCE(r.deployed_at, r.first_seen) DESC")
        .limit(MAX_MARKERS)
        .select("p.name", "r.version", "r.deployed_at", "r.first_seen");
    return [
        ...events.map((row) => ({ ts: Number(row.ts), kind: row.kind, text: row.detail })),
        ...releases.map((row) => ({
            ts: parseSqlDateTime(row.deployed_at ?? row.first_seen),
            kind: "deploy",
            text: `${row.name} ${row.version}`,
        })),
    ]
        .filter(({ ts }) => ts >= since)
        .sort((a, b) => a.ts - b.ts)
        .slice(-MAX_MARKERS);
}

module.exports = { listMarkers };
