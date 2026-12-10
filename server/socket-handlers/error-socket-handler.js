const { checkLogin } = require("../util-server");
const { log } = require("../../src/util");
const projects = require("../errors/projects");
const store = require("../errors/store");

/**
 * Handlers for the error tracking pages. Every call is limited to the projects of the signed-in user.
 * @param {Socket} socket Socket.io instance
 * @returns {void}
 */
function errorSocketHandler(socket) {
    /**
     * @param {string} event Event name
     * @param {(...args: any[]) => Promise<object>} work Does the work and returns the fields to send back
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
                log.error("errors", `${event}: ${e.message}`);
                callback({ ok: false, msg: e.message });
            }
        });
    };

    handle("getErrorProjects", async () => ({ projects: await projects.listProjects(socket.userID) }));
    handle("getErrorProject", async (id) => ({ project: await projects.getProject(socket.userID, id) }));
    handle("addErrorProject", async (input) => ({ project: await projects.createProject(socket.userID, input) }));
    handle("saveErrorProject", async (id, input) => ({
        project: await projects.updateProject(socket.userID, id, input),
    }));
    handle("createErrorUploadToken", async (id) => ({ token: await projects.createUploadToken(socket.userID, id) }));
    handle("resetErrorProjectKey", async (id) => {
        await projects.resetKey(socket.userID, id);
        return {};
    });
    handle("deleteErrorProject", async (id) => {
        await projects.deleteProject(socket.userID, id);
        return {};
    });

    handle("getErrorIssues", async (filter) => ({
        issues: await store.listIssues(socket.userID, filter ?? {}),
        environments: await store.listEnvironments(socket.userID),
    }));
    handle("getErrorIssue", async (id, eventRowId) => store.getIssue(socket.userID, id, eventRowId));
    handle("updateErrorIssues", async (ids, action) => {
        await store.updateIssues(socket.userID, ids, action);
        return {};
    });
    handle("addErrorNote", async (id, text) => {
        await store.addNote(socket.userID, id, text);
        return {};
    });
}

module.exports = {
    errorSocketHandler,
};
