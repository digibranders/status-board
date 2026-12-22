const { checkLogin } = require("../util-server");
const { log } = require("../../src/util");
const { StatusboardServer } = require("../statusboard-server");
const servers = require("../servers/servers");
const projects = require("../servers/projects");
const apps = require("../servers/apps");
const metrics = require("../servers/metrics");
const { listFindings, setFinding } = require("../servers/posture");
const { listMarkers } = require("../markers");

/**
 * Push a newly created monitor into the connected client's monitor list if the server is running.
 * @param {object} socket Socket.io socket
 * @param {?number} monitorId Monitor ID
 * @returns {Promise<void>}
 */
async function notifyMonitorList(socket, monitorId) {
    if (!monitorId || !StatusboardServer.instance) {
        return;
    }
    await StatusboardServer.instance.sendUpdateMonitorIntoList(socket, monitorId);
}

/**
 * Register socket handlers for server and per-project monitoring.
 * Every call is scoped to socket.userID.
 * @param {object} socket Socket.io socket
 * @param {object} hooks Lifecycle hooks
 * @param {(userId: string, monitorId: number) => Promise<void>} hooks.startMonitor Monitor start hook
 * @returns {void}
 */
function serverSocketHandler(socket, hooks = {}) {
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
                log.error("servers", `${event}: ${e.message}`);
                callback({ ok: false, msg: e.message });
            }
        });
    };

    handle("getFleet", (options) => metrics.getFleet(socket.userID, undefined, options));
    handle("getServer", async (serverId) => ({
        server: await metrics.getServerDetail(socket.userID, serverId),
    }));
    handle("getServerSeries", (serverId, opts) => metrics.getSeries(socket.userID, serverId, opts));
    handle("getServerStacked", (serverId, opts) => metrics.getStacked(socket.userID, serverId, opts));
    handle("getServerProjects", (serverId) => metrics.getServerProjects(socket.userID, serverId));
    handle("getServerProjectEvents", (serverId, projectId) =>
        metrics.getServerProjectEvents(socket.userID, serverId, projectId)
    );
    handle("getServerFindings", async (serverId) => ({ findings: await listFindings(socket.userID, serverId) }));
    handle("setServerFinding", async (serverId, findingId, action) => {
        await setFinding(socket.userID, serverId, findingId, action);
        return {};
    });
    handle("getMarkers", async (what, from) => ({ markers: await listMarkers(socket.userID, what ?? {}, from) }));
    handle("suggestServerProjects", (serverId) => metrics.suggestServerProjects(socket.userID, serverId));
    handle("previewServerRules", (serverId, rules) => metrics.previewServerRules(socket.userID, serverId, rules));

    handle("addServer", async (input) => {
        const { server, token } = await servers.createServer(socket.userID, input, hooks);
        await notifyMonitorList(socket, server.monitorId);
        return {
            server: { id: server.id, name: server.name },
            token,
        };
    });

    handle("renameServer", async (serverId, name) => ({
        server: await servers.renameServer(socket.userID, serverId, name),
    }));

    handle("rotateServerToken", async (serverId) => ({
        token: await servers.rotateToken(socket.userID, serverId),
    }));

    handle("deleteServer", async (serverId) => {
        await servers.deleteServer(socket.userID, serverId);
        return {};
    });

    handle("saveServerProject", async (serverId, input) => {
        const isNew = !input?.id;
        const proj = await projects.saveProject(socket.userID, serverId, input, hooks);
        if (isNew) {
            await notifyMonitorList(socket, proj.monitorId);
        }
        return {
            project: { id: proj.id },
        };
    });

    handle("deleteServerProject", async (serverId, projectId) => {
        await projects.deleteProject(socket.userID, serverId, projectId);
        return {};
    });

    handle("reorderServerProjects", async (serverId, ids) => {
        await projects.reorderProjects(socket.userID, serverId, ids);
        return {};
    });

    handle("retireServerWorkload", async (serverId, key) => {
        await projects.retireWorkload(socket.userID, serverId, key);
        return {};
    });

    handle("saveServerApp", async (serverId, projectId, input) => {
        const app = await apps.saveApp(socket.userID, serverId, projectId, input);
        return {
            app: { id: app.id },
        };
    });

    handle("deleteServerApp", async (serverId, projectId, appId) => {
        await apps.deleteApp(socket.userID, serverId, projectId, appId);
        return {};
    });

    handle("reorderServerApps", async (serverId, projectId, ids) => {
        await apps.reorderApps(socket.userID, serverId, projectId, ids);
        return {};
    });
}

module.exports = {
    serverSocketHandler,
};
