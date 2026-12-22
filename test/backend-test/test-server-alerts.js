const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const { StatusboardServer } = require("../../server/statusboard-server");
const TestDB = require("../mock-testdb");
const { createServer } = require("../../server/servers/servers");
const { createServerIngest } = require("../../server/servers/ingest");
const { parsePayload } = require("../../server/servers/payload");
const { listFindings, setFinding } = require("../../server/servers/posture");
const { refreshSupport, supportEnd, supported } = require("../../server/servers/support");
const { daysUntilFull, measure } = require("../../server/servers/limits");
const { cleanOptions } = require("../../server/monitors/options");
const { listMarkers } = require("../../server/markers");
const { toSqlDateTime } = require("../../server/mobile/time");
const { Settings } = require("../../server/settings");

const testDb = new TestDB("./data/test-server-alerts");
const GB = 1024 ** 3;

describe("server alerts, findings and markers", () => {
    let server;
    let now = Math.floor(Date.now() / 1000) - 600;
    const ingest = createServerIngest();

    /**
     * Send a report as the agent does.
     * @param {object} facts Facts that differ from a healthy server
     * @param {object} sample Extra fields of the sample
     * @param {object[]} software Software
     * @returns {Promise<void>}
     */
    async function report(facts = {}, sample = {}, software = [{ name: "node", version: "20.1.0", source: "binary" }]) {
        now += 30;
        const parsed = parsePayload({
            v: 1,
            agent_version: "0.2.0",
            sent_at: now,
            facts: {
                os: "Ubuntu 24.04.1 LTS",
                kernel: "6.8.0-45",
                cpu_count: 4,
                mem_total: 16 * GB,
                uptime_s: now - 1000000,
                swap_total: 2 * GB,
                updates: 0,
                security_updates: 0,
                open_ports: [22, 443],
                ...facts,
            },
            software,
            samples: [
                {
                    ts: now,
                    host: { cpu_millicores: 3800, mem_used: 4 * GB, swap_used: GB, disk: [{ mount: "/", used: 10, total: 100 }, { mount: "/data", used: 95, total: 100 }] },
                    workloads: [],
                    ...sample,
                },
            ],
        });
        ingest.accept(server, parsed);
        await ingest.drain();
    }

    before(async () => {
        await testDb.create();
        for (const id of ["user-a", "user-b"]) {
            await R.knex("better_auth_user").insert({ id, name: id, email: `${id}@example.com`, emailVerified: 0, createdAt: toSqlDateTime(new Date()), updatedAt: toSqlDateTime(new Date()) });
        }
        const created = await createServer("user-a", { name: "VPS" });
        server = await R.knex("server").where({ id: created.server.id }).first();
    });

    after(async () => {
        Settings.stopCacheCleaner();
        await testDb.destroy();
    });

    test("the first ports are taken as expected, except a database that is open", async () => {
        await report({ open_ports: [22, 443, 5432, 40000] });
        const findings = await listFindings("user-a", server.id);
        assert.deepStrictEqual(
            findings.map(({ subject, state, severity }) => [subject, state, severity]),
            [["5432", "open", "high"], ["22", "accepted", "medium"], ["443", "accepted", "medium"]]
        );
        await assert.rejects(listFindings("user-b", server.id), /not found/i);
    });

    test("a new port is raised, stays accepted once accepted, and a fixed problem closes", async () => {
        await report({ open_ports: [22, 443, 8080], security_updates: 3, updates: 9 });
        let findings = await listFindings("user-a", server.id);
        const port = findings.find(({ subject }) => subject === "8080");
        assert.strictEqual(port.state, "open");
        assert.ok(!findings.some(({ subject }) => subject === "5432"));
        assert.deepStrictEqual(findings.find(({ kind }) => kind === "updates").data, { security: 3, all: 9 });

        await assert.rejects(setFinding("user-b", server.id, port.id, "accept"), /not found/i);
        await assert.rejects(setFinding("user-a", server.id, port.id, "constructor"), /Invalid action/);
        await setFinding("user-a", server.id, port.id, "accept");
        await report({ open_ports: [22, 443] });
        await report({ open_ports: [22, 443, 8080] });
        findings = await listFindings("user-a", server.id);
        assert.strictEqual(findings.find(({ subject }) => subject === "8080").state, "accepted");
        assert.ok(!findings.some(({ kind }) => kind === "updates"));
    });

    test("an old agent that does not send ports closes nothing", async () => {
        await report({ open_ports: [22, 6379] });
        await report({ open_ports: undefined });
        assert.ok((await listFindings("user-a", server.id)).some(({ subject, state }) => subject === "6379" && state === "open"));
        await report({ open_ports: [22] });
    });

    test("a guessed password is urgent, and an agent that may not read the log closes nothing", async () => {
        const login = { user: "root", ip: "203.0.113.9", method: "password", failures: 40 };
        await report({ logins: { failed: 600, accepted: [login, { ...login, user: "deploy", method: "publickey" }] } });
        const mine = async () =>
            (await listFindings("user-a", server.id))
                .filter(({ kind }) => ["guessed", "password", "attempts"].includes(kind))
                .map(({ kind, subject, severity, state }) => [kind, subject, severity, state]);
        const all = [
            ["guessed", "root@203.0.113.9", "high", "open"],
            ["attempts", "", "medium", "open"],
            ["password", "root", "medium", "open"],
        ];
        assert.deepStrictEqual(await mine(), all);
        await report({});
        assert.deepStrictEqual(await mine(), all);

        const password = (await listFindings("user-a", server.id)).find(({ kind }) => kind === "password");
        await setFinding("user-a", server.id, password.id, "accept");
        await report({ logins: { failed: 3, accepted: [] } });
        await report({ logins: { failed: 3, accepted: [{ ...login, failures: 1 }] } });
        assert.deepStrictEqual(await mine(), [["password", "root", "medium", "accepted"]]);
        await report({ logins: { failed: 0, accepted: [] } });
    });

    test("software without support is found, and only product names leave", async () => {
        const facts = { os: "Ubuntu 24.04.1 LTS" };
        const software = [
            { name: "node", version: "18.20.1", source: "binary" },
            { name: "nginx", version: "1.24.0", source: "binary" },
            { name: "postgres", version: "16-alpine", source: "docker-image" },
            { name: "ghcr.io/x/postgres", version: "9", source: "docker-image" },
        ];
        const items = supported(facts, software);
        assert.deepStrictEqual(items.map(({ product }) => product), ["ubuntu", "nodejs", "postgresql"]);
        const asked = [];
        await refreshSupport(items.map(({ product }) => product), async (url) => {
            asked.push(url);
            const cycles = { ubuntu: ["24.04", "2099-01-01"], nodejs: ["18", "2025-04-30"], postgresql: ["16", false] };
            const [cycle, eol] = cycles[/(\w+)\.json$/.exec(url)[1]];
            return { data: [{ cycle, eol }] };
        });
        assert.deepStrictEqual(asked, ["ubuntu", "nodejs", "postgresql"].map((p) => `https://endoflife.date/api/${p}.json`));
        assert.strictEqual(supportEnd({ product: "nodejs", version: "18.20.1" }), "2025-04-30");
        assert.strictEqual(supportEnd({ product: "nodejs", version: "99.1" }), null);

        await report({}, {}, software);
        const found = (await listFindings("user-a", server.id)).filter(({ kind }) => kind === "support");
        assert.deepStrictEqual(found.map(({ subject, severity }) => [subject, severity]), [["node 18.20.1", "high"]]);
    });

    test("limits: averages, the fullest disk, the forecast and findings", async () => {
        const row = await R.knex("server").where({ id: server.id }).first();
        const at = (metric, minutes = 60) => measure(row, { metric, minutes }, now + 1);
        assert.strictEqual(Math.round((await at("cpu")).value), 95);
        assert.strictEqual(Math.round((await at("memory")).value), 25);
        assert.strictEqual(Math.round((await at("swap")).value), 50);
        assert.deepStrictEqual(await at("disk"), { value: 95, text: "Disk /data is 95.0% full" });
        assert.strictEqual((await at("disk_days")).value, null);
        assert.strictEqual((await at("findings")).value, 1);

        const growing = Array.from({ length: 48 }, (_, i) => ({ ts: i * 3600, used: 50 + i }));
        assert.ok(Math.abs(daysUntilFull(growing, 121) - 1) < 0.01);
        assert.strictEqual(daysUntilFull(growing.map((p) => ({ ...p, used: 50 })), 100), Infinity);
        assert.strictEqual(daysUntilFull(growing.slice(0, 5), 100), null);
    });

    test("the monitor goes down over its limit and stays inside its owner's servers", async () => {
        const type = StatusboardServer.getInstance() && new (require("../../server/monitor-types/server-metric").ServerMetricMonitorType)();
        const options = cleanOptions("server-metric", { serverId: server.id, metric: "disk", limit: "90" });
        const monitor = { user_id: "user-a", check_options: JSON.stringify(options) };
        await R.knex("server").where({ id: server.id }).update({ last_seen: toSqlDateTime(new Date()) });
        await assert.rejects(type.check(monitor, {}), /Disk \/data is 95\.0% full \(limit 90\)/);
        const beat = {};
        await type.check({ ...monitor, check_options: JSON.stringify({ ...options, limit: 99 }) }, beat);
        assert.strictEqual(beat.status, 1);
        await assert.rejects(type.check({ ...monitor, user_id: "user-b" }, {}), /Server not found/);
        await R.knex("server").where({ id: server.id }).update({ last_seen: toSqlDateTime(new Date(0)) });
        await type.check(monitor, beat);
        assert.strictEqual(beat.status, 2);
        assert.throws(() => cleanOptions("server-metric", { serverId: 1, metric: "toString", limit: 5 }), /Invalid metric/);
        assert.throws(() => cleanOptions("server-metric", { serverId: 1, metric: "cpu", limit: 0 }), /Invalid limit/);
    });

    test("reboots and upgrades become markers, and a failed unit keeps its log without secrets", async () => {
        const from = now;
        await report({ uptime_s: 20, kernel: "6.8.0-50" }, { logs: [{ unit: "api.service", lines: ["start", "password=hunter2secret", "exit 1"] }] });
        const markers = await listMarkers("user-a", { serverId: server.id }, from + 1);
        assert.deepStrictEqual(markers.map(({ kind }) => kind).sort(), ["reboot", "upgrade"]);
        assert.match(markers.find(({ kind }) => kind === "upgrade").text, /Linux 6\.8\.0-45 to 6\.8\.0-50/);
        assert.deepStrictEqual(await listMarkers("user-b", { serverId: server.id }, 0), []);
        const failed = await R.knex("server_event").where({ kind: "failed" }).first();
        assert.strictEqual(failed.detail, "api.service failed");
        assert.match(failed.log, /exit 1/);
        assert.doesNotMatch(failed.log, /hunter2secret/);
    });

    test("deploys of a linked app are markers of its server and its monitor", async () => {
        const [errorId] = await R.knex("error_project").insert({ user_id: "user-a", name: "API", slug: "api", public_key: "k".repeat(32), platform: "node" });
        const [monitorId] = await R.knex("monitor").insert({ name: "API", type: "http", user_id: "user-a" });
        await R.knex("error_project").where({ id: errorId }).update({ monitor_id: monitorId });
        await R.knex("server_project").insert({ server_id: server.id, name: "API", rules: "[]", error_project_id: errorId });
        await R.knex("error_release").insert({ project_id: errorId, version: "1.2.3", first_seen: toSqlDateTime(new Date()) });
        for (const what of [{ serverId: server.id }, { monitorId }]) {
            const deploys = (await listMarkers("user-a", what, 0)).filter(({ kind }) => kind === "deploy");
            assert.deepStrictEqual(deploys.map(({ text }) => text), ["API 1.2.3"]);
        }
        assert.deepStrictEqual(await listMarkers("user-b", { monitorId }, 0), []);
    });
});
