const { UP, PENDING } = require("../../src/util");
const { MonitorType } = require("./monitor-type");
const { R } = require("redbean-node");
const { SILENT_THRESHOLD_SEC, parseSqlDateTime } = require("../servers/time");

class ServerAgentMonitorType extends MonitorType {
    name = "server-agent";
    allowCustomStatus = true;

    /**
     * @inheritdoc
     */
    async check(monitor, heartbeat, _server) {
        const row = await R.knex("server").where({ monitor_id: monitor.id }).first();
        if (!row) {
            throw new Error("Server not found");
        }

        const seenSec = parseSqlDateTime(row.last_seen);
        if (seenSec === null) {
            heartbeat.status = PENDING;
            heartbeat.msg = "Waiting for first report";
            return;
        }

        const ageSec = Math.floor(Date.now() / 1000) - seenSec;
        if (ageSec <= SILENT_THRESHOLD_SEC) {
            heartbeat.status = UP;
            heartbeat.msg = "Agent reporting";
            return;
        }

        const mins = Math.max(1, Math.round(ageSec / 60));
        throw new Error(`Agent silent for ${mins} minute${mins === 1 ? "" : "s"}`);
    }
}

module.exports = {
    ServerAgentMonitorType,
};
