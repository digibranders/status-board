const { checkLogin } = require("../util-server");
const { log } = require("../../src/util");
const { StatusboardServer } = require("../statusboard-server");
const { addMember, editMember, listTeam, removeMember } = require("../team/members");
const { listBrandNames } = require("../team/access");
const { listAudit } = require("../team/audit");
const { getOnCall, saveOnCall } = require("../team/oncall");

/**
 * Events for the Team page and the on-call rota. The gate decides who may use them, see server/team/gate.js.
 * @param {object} socket Socket.io socket
 * @returns {void}
 */
function teamSocketHandler(socket) {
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
                log.error("team", `${event}: ${e.message}`);
                callback({ ok: false, msg: e.message });
            }
        });
    };
    const notSelf = (userId) => {
        if (userId === socket.access?.accountId) {
            throw new Error("You cannot change your own access");
        }
    };

    handle("getTeam", async () => ({
        people: await listTeam(socket.userID),
        brands: await listBrandNames(socket.userID),
        accountId: socket.access?.accountId ?? socket.userID,
    }));
    handle("addTeamMember", async (input) => ({ id: await addMember(socket.userID, input) }));
    handle("editTeamMember", async ({ id, role, brands } = {}) => {
        notSelf(id);
        await editMember(socket.userID, id, { role, brands });
        // Rights are read when a socket connects
        StatusboardServer.getInstance().disconnectAllSocketClients(id);
        return {};
    });
    handle("removeTeamMember", async ({ id } = {}) => {
        notSelf(id);
        await removeMember(socket.userID, id);
        StatusboardServer.getInstance().disconnectAllSocketClients(id);
        return {};
    });
    handle("getOnCall", () => getOnCall(socket.userID));
    handle("setOnCall", async (rota) => {
        await saveOnCall(socket.userID, rota);
        return getOnCall(socket.userID);
    });
    handle("getAuditLog", (before) => listAudit(socket.userID, before));
}

module.exports = { teamSocketHandler };
