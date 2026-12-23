const { checkLogin } = require("../util-server");
const { log } = require("../../src/util");
const queries = require("../ci/queries");
const runners = require("../ci/runners");
const overview = require("../ci/overview");
const attention = require("../ci/attention");
const aggregates = require("../ci/aggregates");
const workflowRuns = require("../ci/workflow-runs");
const github = require("../ci/github");

/**
 * @param {unknown} value Socket argument
 * @param {string} what Name for the error message
 * @returns {number} The value
 * @throws {Error} When it is not a positive integer
 */
function requireId(value, what) {
    if (!Number.isSafeInteger(value) || value < 1) {
        throw new Error(`Invalid ${what}`);
    }
    return value;
}

/**
 * @param {unknown} input Second argument of saveRunner
 * @returns {{runnerName: string, labels: string | string[]}} Checked settings
 * @throws {Error} When the shape is wrong
 */
function requireRunnerInput(input) {
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
        throw new Error("Invalid runner settings");
    }
    const { runnerName, labels } = input;
    if (typeof runnerName !== "string") {
        throw new Error("Enter the runner name");
    }
    if (typeof labels !== "string" && !(Array.isArray(labels) && labels.every((label) => typeof label === "string"))) {
        throw new Error("Invalid labels");
    }
    return { runnerName, labels };
}

/**
 * @param {unknown} value Socket argument
 * @param {string} what Name for the error message
 * @returns {object} The value
 * @throws {Error} When it is not a plain object
 */
function requireOptions(value, what) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
        throw new Error(`Invalid ${what}`);
    }
    return value;
}

/**
 * @param {unknown} value Socket argument
 * @param {string} what Name for the error message
 * @returns {string} The value
 * @throws {Error} When it is not a non-empty string
 */
function requireName(value, what) {
    if (typeof value !== "string" || value === "") {
        throw new Error(`Invalid ${what}`);
    }
    return value;
}

/**
 * Register socket handlers for runners and CI runs. Every call is scoped to socket.userID.
 * @param {object} socket Socket.io socket
 * @returns {void}
 */
function ciSocketHandler(socket) {
    /**
     * @param {string} event Event name
     * @param {(...args: any[]) => Promise<object>} work Async handler returning reply fields
     * @returns {void}
     */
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
                // An old link to a cleared run is not a fault of the server
                log[e.message.endsWith("not found") ? "debug" : "error"]("ci", `${event}: ${e.message}`);
                callback({ ok: false, msg: e.message });
            }
        });
    };

    handle("getCiSummary", () => queries.getSummary(socket.userID));
    handle("getCiOverview", (options) => overview.getOverview(socket.userID, options, Math.floor(Date.now() / 1000)));
    handle("getCiAttention", async (options) => ({ items: await attention.getAttention(socket.userID, Math.floor(Date.now() / 1000), options) }));
    handle("getCiRepos", (options) => aggregates.getRepos(socket.userID, options, Math.floor(Date.now() / 1000)));
    handle("getCiWorkflows", (options) => aggregates.getWorkflows(socket.userID, options, Math.floor(Date.now() / 1000)));
    handle("getCiRepo", (options) => {
        const { repo, ...range } = requireOptions(options, "repo request");
        return aggregates.getRepo(socket.userID, requireName(repo, "repo"), range, Math.floor(Date.now() / 1000));
    });
    handle("getCiWorkflow", (options) => {
        const { repo, workflowName, jobName, days } = requireOptions(options, "workflow request");
        if (typeof workflowName !== "string") {
            throw new Error("Invalid workflow");
        }
        return aggregates.getWorkflow(
            socket.userID,
            { repo: requireName(repo, "repo"), workflowName, jobName: requireName(jobName, "job"), days },
            Math.floor(Date.now() / 1000)
        );
    });
    handle("getCiCapacity", (options) => aggregates.getCapacity(socket.userID, options, Math.floor(Date.now() / 1000)));
    handle("getCiRuns", (options) => queries.listRuns(socket.userID, options));
    handle("getCiWorkflowRuns", (options) => workflowRuns.listWorkflowRuns(socket.userID, options));
    handle("getCiRun", (runId) => workflowRuns.getRunPage(socket.userID, requireId(runId, "run")));
    handle("getCiRunLive", (runId) => github.getLiveRun(socket.userID, requireId(runId, "run")));
    handle("getCiJobLog", (runId) => github.getJobLog(socket.userID, requireId(runId, "run")));
    handle("getRunnerSetup", (serverId) => runners.getRunnerSetup(socket.userID, requireId(serverId, "server")));
    handle("getRunnerStatus", (serverId) => runners.getRunnerStatus(socket.userID, requireId(serverId, "server")));
    handle("saveRunner", (serverId, input) =>
        runners.saveRunner(socket.userID, requireId(serverId, "server"), requireRunnerInput(input))
    );
    handle("saveRunnerToken", (serverId, token) => {
        if (typeof token !== "string") {
            throw new Error("Invalid token");
        }
        return github.saveGithubToken(socket.userID, requireId(serverId, "server"), token);
    });
    handle("rotateRunnerSecret", (serverId) => runners.rotateWebhookSecret(socket.userID, requireId(serverId, "server")));
}

module.exports = {
    ciSocketHandler,
};
