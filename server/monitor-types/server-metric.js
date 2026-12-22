const { R } = require("redbean-node");
const { MonitorType } = require("./monitor-type");
const { PENDING, UP } = require("../../src/util");
const { optionsOf } = require("../monitors/options");
const { isServerSilent } = require("../servers/time");
const { isOver, measure } = require("../servers/limits");

/** Goes down when a value of a server, such as its disk use, passes a limit */
class ServerMetricMonitorType extends MonitorType {
    name = "server-metric";
    allowCustomStatus = true;

    /**
     * @inheritdoc
     */
    async check(monitor, heartbeat, _server) {
        const options = optionsOf(monitor);
        const server = await R.knex("server").where({ id: options.serverId ?? 0, user_id: monitor.user_id }).first();
        if (!server) {
            throw new Error("Server not found");
        }
        const silent = isServerSilent(server.last_seen, Math.floor(Date.now() / 1000));
        const { value, text } = silent ? { value: null, text: "The agent is silent" } : await measure(server, options);
        // The monitor of the server itself alerts when the agent is silent
        if (value === null) {
            heartbeat.status = PENDING;
            heartbeat.msg = text;
            return;
        }
        if (isOver(options.metric, value, options.limit)) {
            throw new Error(options.metric === "findings" ? text : `${text} (limit ${options.limit})`);
        }
        heartbeat.status = UP;
        heartbeat.msg = text;
    }
}

module.exports = { ServerMetricMonitorType };
