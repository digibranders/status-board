const { R } = require("redbean-node");
const { getWebVitals } = require("../errors/web-vitals");
const { checkLogin } = require("../util-server");
const { log } = require("../../src/util");
const projects = require("../errors/projects");
const store = require("../errors/store");
const rules = require("../errors/rules");
const { listReleases } = require("../errors/triage");
const { getSuspects } = require("../errors/suspects");
const views = require("../errors/views");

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

    const scopedProjects = () => (socket.access?.scope ? [...socket.access.scope.errorProjectIds] : null);

    handle("getErrorProjects", async () => ({ projects: await projects.listProjects(socket.userID, scopedProjects()) }));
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
        issues: await store.listIssues(socket.userID, { ...filter, projectIds: scopedProjects() }),
        environments: scopedProjects() ? [] : await store.listEnvironments(socket.userID),
    }));
    handle("getErrorIssue", async (id, eventRowId) => store.getIssue(socket.userID, id, eventRowId));
    handle("getErrorSuspects", (id) => getSuspects(socket.userID, id));
    handle("updateErrorIssues", async (ids, action, options) => {
        await store.updateIssues(socket.userID, ids, action, options ?? {});
        return {};
    });
    handle("setErrorIssueFields", async (ids, fields) => {
        await store.setIssueFields(socket.userID, ids, fields ?? {});
        return {};
    });
    handle("mergeErrorIssues", async (keepId, otherIds) => {
        await store.mergeIssues(socket.userID, keepId, otherIds);
        return {};
    });
    handle("splitErrorIssue", async (id, aliasId) => {
        await store.splitIssue(socket.userID, id, aliasId);
        return {};
    });
    const accountId = () => socket.access?.accountId ?? socket.userID;
    handle("getErrorViews", async () => ({ views: await views.listViews(accountId()) }));
    handle("saveErrorView", async (input) => {
        await views.saveView(accountId(), input);
        return {};
    });
    handle("deleteErrorView", async (id) => {
        await views.deleteView(accountId(), id);
        return {};
    });
    handle("getErrorPeople", async () => ({
        people: await R.knex("better_auth_user").select("id", "name").orderBy("name"),
    }));
    handle("getErrorReleases", async (projectId) => ({ releases: await listReleases(socket.userID, projectId) }));
    handle("getWebVitals", (projectId, days) => getWebVitals(socket.userID, projectId, days));
    handle("getErrorRules", async (projectId) => ({ rules: await rules.listRules(socket.userID, projectId) }));
    handle("saveErrorRule", async (projectId, rule) => {
        await rules.saveRule(socket.userID, projectId, rule);
        return {};
    });
    handle("deleteErrorRule", async (projectId, ruleId) => {
        await rules.deleteRule(socket.userID, projectId, ruleId);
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
