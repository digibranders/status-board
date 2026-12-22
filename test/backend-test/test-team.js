const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { R } = require("redbean-node");
const { Server } = require("socket.io");
const { io: connect } = require("socket.io-client");

require("../../server/better-auth");
require("../../server/statusboard-server");
const TestDB = require("../mock-testdb");
const { Settings } = require("../../server/settings");
const { addMember, editMember, listTeam, removeMember } = require("../../server/team/members");
const { accessOf, adminOwnerOf, forgetScopes, listBrandNames, resolveAccess } = require("../../server/team/access");
const { describeTarget, listAudit } = require("../../server/team/audit");
const { getOnCall, phonesOf, saveOnCall } = require("../../server/team/oncall");
const { deleteView, listViews, saveView } = require("../../server/errors/views");
const { EVENTS, SECRET_FIELDS, cleanAnswer, cleanMessage, guardSocket, joinRooms, relayToTeam } = require("../../server/team/gate");
const { getEnabledDevices, listDevices, registerDevice, removeDevice } = require("../../server/mobile/devices");
const { createPushSender } = require("../../server/mobile/push-sender");
const { auth, getDisableAuthSession } = require("../../server/better-auth");

const testDb = new TestDB("./data/test-team");
const PASSWORD = "a-long-test-password-71";

/**
 * @returns {string[]} Every event a socket handler listens to
 */
function registeredEvents() {
    const folder = path.join(__dirname, "../../server/socket-handlers");
    const files = [path.join(__dirname, "../../server/server.js"), ...fs.readdirSync(folder).map((name) => path.join(folder, name))];
    const names = files.flatMap((file) =>
        [...fs.readFileSync(file, "utf8").matchAll(/(?:socket\.on|\bhandle)\(\s*"(\w+)"/g)].map((match) => match[1])
    );
    return [...new Set(names)];
}

describe("team, roles and brands", () => {
    let ownerId;
    let acme;
    let globex;
    let acmeErrors;
    const ids = {};

    before(async () => {
        await testDb.create();
        const { user } = await auth(true).api.createUser({
            body: { name: "owner", email: "owner@example.com", password: PASSWORD, role: "admin", data: { username: "owner" } },
        });
        ownerId = user.id;
        const addMonitor = async (fields) => (await R.knex("monitor").insert({ type: "http", user_id: ownerId, ...fields }))[0];
        acme = await addMonitor({ name: "Acme Site", url: "https://acme.com" });
        await addMonitor({ name: "Acme API", url: "https://api.acme.com" });
        globex = await addMonitor({ name: "Globex Site", url: "https://globex.com" });
        await addMonitor({ name: "Globex API", url: "https://api.globex.com" });
        [acmeErrors] = await R.knex("error_project").insert({
            user_id: ownerId, name: "Acme Frontend", slug: "acme", public_key: "a".repeat(32), platform: "node",
        });
        const add = (username, role, brands = null) => addMember(ownerId, { name: username, username, password: PASSWORD, role, brands });
        ids.member = await add("mia", "member");
        ids.viewer = await add("vera", "viewer");
        ids.client = await add("carl", "viewer", ["Acme"]);
        ids.oncall = await add("nora", "notify", ["Globex"]);
        ids.admin = await add("ada", "admin", ["Acme"]);
    });

    after(async () => {
        Settings.stopCacheCleaner();
        await testDb.destroy();
    });

    test("every socket event has a role, and none is listed twice", () => {
        const listed = Object.values(EVENTS).flat();
        assert.strictEqual(new Set(listed).size, listed.length);
        const missing = registeredEvents().filter((event) => !listed.includes(event) && event !== "connection");
        assert.deepStrictEqual(missing, []);
    });

    test("the secret fields are the ones the monitor marks as sensitive", () => {
        const source = fs.readFileSync(path.join(__dirname, "../../server/model/monitor.js"), "utf8");
        const block = /if \(includeSensitiveData\) \{([\s\S]*?)\n {12}\};/.exec(source)[1];
        const fields = [...block.matchAll(/^ {16}(\w+):/gm)].map((match) => match[1]);
        assert.deepStrictEqual([...SECRET_FIELDS].sort(), fields.sort());
    });

    test("members need a valid form, and admins are never limited to brands", async () => {
        const input = { name: "X", username: "xavier", password: PASSWORD, role: "viewer", brands: null };
        await assert.rejects(addMember(ownerId, { ...input, role: "owner" }), /Invalid role/);
        await assert.rejects(addMember(ownerId, { ...input, brands: [] }), /at least one brand/);
        await assert.rejects(addMember(ownerId, { ...input, brands: ["Nope"] }), /at least one brand/);
        await assert.rejects(addMember(ownerId, { ...input, password: "short" }), /password needs/);
        await assert.rejects(addMember(ownerId, { ...input, username: "mia" }), /already in use/);
        const team = await listTeam(ownerId);
        assert.strictEqual(team.length, 6);
        assert.strictEqual(team[0].isOwner, true);
        assert.strictEqual(team.find(({ username }) => username === "ada").brands, null);
        assert.deepStrictEqual(await listBrandNames(ownerId), ["Acme", "Globex"]);
    });

    test("access follows the team row, and an account without one has none", async () => {
        const client = await accessOf(ids.client);
        assert.strictEqual(client.ownerId, ownerId);
        assert.ok(client.scope.monitorIds.has(acme) && !client.scope.monitorIds.has(globex));
        assert.deepStrictEqual([...client.scope.errorProjectIds], [acmeErrors]);
        assert.strictEqual(await resolveAccess({ id: "ghost", role: "user" }), null);
        assert.strictEqual((await accessOf(ownerId)).role, "admin");
        assert.strictEqual(await adminOwnerOf(ids.admin), ownerId);
        assert.strictEqual(await adminOwnerOf(ids.member), null);
        assert.strictEqual((await getDisableAuthSession()).user.id, ownerId);
    });

    test("the rota takes people who may react, and alerts everyone when it cannot decide", async () => {
        const start = Date.now() - 1000;
        const save = (members, extra = {}) =>
            saveOnCall(ownerId, { members, startsAt: new Date(start).toISOString(), shiftDays: 1, everyoneAfterMinutes: 5, ...extra });
        await assert.rejects(save([ids.viewer]), /may react/);
        assert.strictEqual(await phonesOf(ownerId, start + 1), null);
        await save([ids.member, ids.oncall]);
        const { people, rota } = await getOnCall(ownerId);
        assert.deepStrictEqual(rota.members, [ids.member, ids.oncall]);
        assert.ok(!people.some(({ id }) => id === ids.viewer) && people.every((person) => !("email" in person)));
        assert.strictEqual(await phonesOf(ownerId, start + 1, start + 1000), ids.member);
        assert.strictEqual(await phonesOf(ownerId, start + 1, start + 6 * 60 * 1000), null);
        assert.strictEqual(await phonesOf("someone-else", start + 1, start + 1000), null);
        await save([]);
    });

    test("saved error views belong to one person", async () => {
        await saveView(ids.member, { name: " Mine ", query: { status: "resolved", nope: "x", hours: 5 } });
        await saveView(ids.member, { name: "Mine", query: { search: "timeout" } });
        await saveView(ids.viewer, { name: "Mine", query: {} });
        const [view, ...rest] = await listViews(ids.member);
        assert.deepStrictEqual([view.name, view.query, rest], ["Mine", { search: "timeout" }, []]);
        await deleteView(ids.viewer, view.id);
        assert.strictEqual((await listViews(ids.member)).length, 1);
        await deleteView(ids.member, view.id);
        assert.strictEqual((await listViews(ids.member)).length, 0);
        await assert.rejects(saveView(ids.member, { name: " " }), /name needs/);
    });

    test("phones belong to the person, and a limited phone only hears about its brand", async () => {
        const phone = (accountId, pushToken) => registerDevice({ userId: ownerId, accountId, platform: "android", pushToken });
        const mine = await phone(ownerId, "token-owner");
        const theirs = await phone(ids.client, "token-client");
        assert.deepStrictEqual((await listDevices(ids.client)).map(({ id }) => id), [theirs.id]);
        assert.strictEqual(await removeDevice(ids.client, mine.id), false);
        assert.strictEqual((await getEnabledDevices(ownerId)).length, 2);

        const sent = [];
        const sender = createPushSender({
            loadServiceAccount: async () => ({}),
            loadApnsConfig: async () => null,
            createFcm: () => ({ send: async (message) => sent.push(message.token ?? message.message?.token) }),
        });
        const spec = require("../../server/mobile/push-payload").buildAlertSpec({
            kind: "down", type: "down", severity: "normal", monitorId: globex, monitorName: "Globex Site", incidentKey: `${globex}@2026-12-22 10:00:00`, cause: "x",
        });
        const result = await sender.send(ownerId, spec, { forScope: (scope) => (scope.monitorIds.has(globex) ? spec : null) });
        assert.strictEqual(result.total, 1);
        assert.deepStrictEqual(sent, ["token-owner"]);
    });

    test("messages lose credentials and other brands", async () => {
        const [viewer, client, member] = await Promise.all([ids.viewer, ids.client, ids.member].map(accessOf));
        const list = { [acme]: { id: acme, name: "Acme", basic_auth_pass: "s3cret", options: {} }, [globex]: { id: globex, name: "Globex" } };
        assert.strictEqual(JSON.stringify(cleanMessage(viewer, "monitorList", [list])).includes("s3cret"), false);
        assert.deepStrictEqual(Object.keys(cleanMessage(client, "monitorList", [list])[0]), [String(acme)]);
        assert.strictEqual(cleanMessage(member, "monitorList", [list])[0][acme].basic_auth_pass, "s3cret");
        assert.strictEqual(cleanMessage(client, "heartbeat", [{ monitorID: globex }]), null);
        assert.strictEqual(cleanMessage(client, "uptime", [globex, 24, 1]), null);
        const channels = [{ id: 1, name: "Mail", config: JSON.stringify({ type: "brevo", name: "Mail", apiKey: "k3y" }) }];
        assert.deepStrictEqual(cleanMessage(viewer, "notificationList", [channels]), [[]]);
        assert.strictEqual(JSON.stringify(cleanMessage(member, "notificationList", [channels])).includes("k3y"), false);
        assert.strictEqual(cleanMessage(member, "cloudflared_token", ["t"]), null);
        const settings = cleanAnswer(member, "getSettings", { ok: true, data: { steamAPIKey: "x", serverTimezone: "UTC" } });
        assert.deepStrictEqual(settings.data, { serverTimezone: "UTC" });
    });

    test("over a real socket: rules, relay and audit log", async () => {
        const httpServer = http.createServer();
        const io = new Server(httpServer);
        relayToTeam(io);
        io.on("connection", async (socket) => {
            const { accountId } = socket.handshake.auth;
            const access = await accessOf(accountId);
            socket.userID = access.ownerId;
            socket.session = { user: { username: accountId } };
            guardSocket(socket, access);
            socket.on("getMonitor", (id, callback) => callback({ ok: true, monitor: { id, bearer_token: "s3cret" } }));
            socket.on("pauseMonitor", (id, callback) => callback({ ok: true }));
            socket.on("setSettings", (data, password, callback) => callback({ ok: true }));
            socket.on("somethingNew", (callback) => callback({ ok: true }));
            socket.on("getFleet", (callback) => callback({ ok: true, servers: ["all"] }));
            joinRooms(socket);
            socket.emit("session", "ready");
        });
        await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
        const sockets = [];
        const signIn = async (accountId) => {
            const socket = connect(`http://127.0.0.1:${httpServer.address().port}`, { auth: { accountId }, forceNew: true });
            sockets.push(socket);
            socket.beats = [];
            socket.on("heartbeat", (beat) => socket.beats.push(beat.monitorID));
            await new Promise((resolve) => socket.once("session", resolve));
            return socket;
        };
        try {
            const [owner, client, member] = [await signIn(ownerId), await signIn(ids.client), await signIn(ids.member)];

            assert.deepStrictEqual((await client.emitWithAck("getMonitor", acme)).monitor, { id: acme, includeSensitiveData: false });
            assert.match((await client.emitWithAck("getMonitor", globex)).msg, /role does not allow/);
            assert.strictEqual((await client.emitWithAck("pauseMonitor", acme)).ok, false);
            assert.deepStrictEqual((await client.emitWithAck("getFleet")).servers, []);
            assert.strictEqual((await member.emitWithAck("pauseMonitor", acme)).ok, true);
            assert.strictEqual((await member.emitWithAck("setSettings", {}, "")).ok, false);
            assert.strictEqual((await member.emitWithAck("somethingNew")).ok, false);
            assert.strictEqual((await owner.emitWithAck("setSettings", {}, "p4ssw0rd")).ok, true);

            io.to(ownerId).emit("heartbeat", { monitorID: globex });
            io.to(ownerId).emit("heartbeat", { monitorID: acme });
            await new Promise((resolve) => setTimeout(resolve, 100));
            assert.deepStrictEqual([owner.beats, client.beats, member.beats], [[globex, acme], [acme], [globex, acme]]);

            const { entries } = await listAudit(ownerId);
            assert.deepStrictEqual(entries.map(({ action, target }) => [action, target]), [["setSettings", ""], ["pauseMonitor", `#${acme}`]]);
            assert.strictEqual((await listAudit("someone-else")).entries.length, 0);
        } finally {
            sockets.forEach((socket) => socket.disconnect());
            await io.close();
        }
    });

    test("the audit log never holds free text that could be a secret", () => {
        assert.strictEqual(describeTarget("saveMobilePushServiceAccount", ['{"private_key":"x"}']), "");
        assert.strictEqual(describeTarget("deleteStatusPage", ["acme"]), "acme");
        assert.strictEqual(describeTarget("editMonitor", [{ id: 4, name: "Site", basic_auth_pass: "x" }]), "Site (#4)");
    });

    test("changed and removed people lose what they had", async () => {
        await editMember(ownerId, ids.client, { role: "viewer", brands: ["Globex"] });
        forgetScopes();
        assert.ok(!(await accessOf(ids.client)).scope.monitorIds.has(acme));
        await assert.rejects(editMember("someone-else", ids.client, { role: "admin" }), /Person not found/);
        await assert.rejects(removeMember(ownerId, ownerId), /Person not found/);
        await removeMember(ownerId, ids.client);
        assert.strictEqual(await R.knex("better_auth_user").where({ id: ids.client }).first(), undefined);
        assert.strictEqual((await getEnabledDevices(ownerId)).length, 1);
    });
});
