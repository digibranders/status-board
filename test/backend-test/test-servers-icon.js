const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const projects = require("../../server/servers/projects");
const metrics = require("../../server/servers/metrics");
const { iconConfig, validateIconUrl } = require("../../server/servers/icon");

const testDb = new TestDB("./data/test-servers-icon");

describe("project icons validation and integration", () => {
    let serverRow;

    before(async () => {
        await testDb.create();
        for (const id of ["alice", "bob"]) {
            await R.knex("better_auth_user").insert({
                id,
                name: id,
                email: `${id}@example.com`,
                emailVerified: false,
                createdAt: new Date(),
                updatedAt: new Date(),
            });
        }
        const created = await servers.createServer("alice", { name: "icon-box" });
        serverRow = created.server;
    });

    after(async () => {
        await testDb.destroy();
    });

    test("accepts a cdn.oyechats.com https png under the prefix", () => {
        assert.strictEqual(
            validateIconUrl("https://cdn.oyechats.com/status-board/icons/api.png"),
            "https://cdn.oyechats.com/status-board/icons/api.png"
        );
        assert.strictEqual(
            validateIconUrl("  https://CDN.OYECHATS.COM/status-board/icons/app.webp  "),
            "https://cdn.oyechats.com/status-board/icons/app.webp"
        );
        assert.strictEqual(
            validateIconUrl("https://cdn.oyechats.com/status-board/icons/app.jpg"),
            "https://cdn.oyechats.com/status-board/icons/app.jpg"
        );
        assert.strictEqual(
            validateIconUrl("https://cdn.oyechats.com/status-board/icons/app.jpeg"),
            "https://cdn.oyechats.com/status-board/icons/app.jpeg"
        );
        assert.strictEqual(
            validateIconUrl("https://cdn.oyechats.com/status-board/icons/app.svg"),
            "https://cdn.oyechats.com/status-board/icons/app.svg"
        );
    });

    test("rejects http", () => {
        assert.throws(
            () => validateIconUrl("http://cdn.oyechats.com/status-board/icons/api.png"),
            { message: "Icon URL is not allowed" }
        );
    });

    test("rejects another host and a lookalike host such as cdn.oyechats.com.evil.example", () => {
        for (const bad of [
            "https://evil.example/status-board/icons/api.png",
            "https://cdn.oyechats.com.evil.example/status-board/icons/api.png",
            "https://sub.cdn.oyechats.com/status-board/icons/api.png",
            "https://evil.example/cdn.oyechats.com/status-board/icons/api.png",
        ]) {
            assert.throws(() => validateIconUrl(bad), { message: "Icon URL is not allowed" });
        }
    });

    test("rejects userinfo, port, query and fragment", () => {
        for (const bad of [
            "https://user:pass@cdn.oyechats.com/status-board/icons/api.png",
            "https://user@cdn.oyechats.com/status-board/icons/api.png",
            "https://cdn.oyechats.com:8443/status-board/icons/api.png",
            "https://cdn.oyechats.com:443/status-board/icons/api.png",
            "https://cdn.oyechats.com/status-board/icons/api.png?v=1",
            "https://cdn.oyechats.com/status-board/icons/api.png#frag",
            `https://cdn.oyechats.com/status-board/icons/${"a".repeat(470)}.png`,
        ]) {
            assert.throws(() => validateIconUrl(bad), { message: "Icon URL is not allowed" });
        }
    });

    test("rejects a path outside the prefix and path traversal such as /status-board/icons/../x.png", () => {
        for (const bad of [
            "https://cdn.oyechats.com/other/icons/api.png",
            "https://cdn.oyechats.com/status-board/icons/../x.png",
            "https://cdn.oyechats.com/status-board/icons/%2e%2e/x.png",
            "https://cdn.oyechats.com/status-board/icons/.png",
            "https://cdn.oyechats.com/status-board/icons/",
        ]) {
            assert.throws(() => validateIconUrl(bad), { message: "Icon URL is not allowed" });
        }
    });

    test("rejects other extensions such as .html and .js", () => {
        for (const bad of [
            "https://cdn.oyechats.com/status-board/icons/api.html",
            "https://cdn.oyechats.com/status-board/icons/api.js",
            "https://cdn.oyechats.com/status-board/icons/api",
        ]) {
            assert.throws(() => validateIconUrl(bad), { message: "Icon URL is not allowed" });
        }
    });

    test("empty string and null clear the icon", () => {
        assert.strictEqual(validateIconUrl(""), null);
        assert.strictEqual(validateIconUrl("   "), null);
        assert.strictEqual(validateIconUrl(null), null);
        assert.strictEqual(validateIconUrl(undefined), null);
    });

    test("SB_ICON_HOSTS adds a second host", () => {
        const cfg = iconConfig({
            SB_ICON_HOSTS: "cdn.oyechats.com, assets.example.org ",
            SB_ICON_PATH_PREFIX: "/custom-icons/",
        });
        assert.deepStrictEqual(cfg.hosts, ["cdn.oyechats.com", "assets.example.org"]);
        assert.strictEqual(cfg.pathPrefix, "/custom-icons/");
        assert.strictEqual(cfg.baseUrl, "https://cdn.oyechats.com/custom-icons/");

        assert.strictEqual(
            validateIconUrl("https://assets.example.org/custom-icons/app.png", cfg),
            "https://assets.example.org/custom-icons/app.png"
        );
        assert.throws(
            () => validateIconUrl("https://other.example.org/custom-icons/app.png", cfg),
            { message: "Icon URL is not allowed" }
        );
    });

    test("saveProject stores and returns iconUrl and a bad URL leaves the old value unchanged", async () => {
        const validUrl = "https://cdn.oyechats.com/status-board/icons/web.png";
        const created = await projects.createProject("alice", serverRow.id, {
            name: "web",
            rules: [{ type: "unit", pattern: "web-*" }],
            iconUrl: validUrl,
        });
        assert.strictEqual(created.iconUrl, validUrl);

        await assert.rejects(
            () =>
                projects.saveProject("alice", serverRow.id, {
                    id: created.id,
                    name: "web",
                    rules: [{ type: "unit", pattern: "web-*" }],
                    iconUrl: "http://cdn.oyechats.com/status-board/icons/web.png",
                }),
            { message: "Icon URL is not allowed" }
        );

        const listAfterBad = await projects.listProjects("alice", serverRow.id);
        const found = listAfterBad.find((p) => p.id === created.id);
        assert.strictEqual(found.iconUrl, validUrl);

        const cleared = await projects.saveProject("alice", serverRow.id, {
            id: created.id,
            name: "web",
            rules: [{ type: "unit", pattern: "web-*" }],
            iconUrl: "",
        });
        assert.strictEqual(cleared.iconUrl, null);
    });

    test("another user cannot set an icon on someone else's project", async () => {
        const created = await projects.createProject("alice", serverRow.id, {
            name: "private-app",
            rules: [{ type: "unit", pattern: "private-*" }],
        });

        await assert.rejects(
            () =>
                projects.saveProject("bob", serverRow.id, {
                    id: created.id,
                    name: "private-app",
                    rules: [{ type: "unit", pattern: "private-*" }],
                    iconUrl: "https://cdn.oyechats.com/status-board/icons/pwn.png",
                }),
            { message: "Server not found" }
        );
    });

    test("getServerProjects returns iconBaseUrl and metric replies carry iconUrl", async () => {
        const iconUrl = "https://cdn.oyechats.com/status-board/icons/api.png";
        const proj = await projects.createProject("alice", serverRow.id, {
            name: "api",
            rules: [{ type: "unit", pattern: "api-*" }],
            iconUrl,
        });

        const nowSec = Math.floor(Date.now() / 1000);
        await R.knex("server_metric").insert([
            { server_id: serverRow.id, scope: 0, res: 0, ts: nowSec, cpu: 100, mem: 1000, io_read: 0, io_write: 0 },
            { server_id: serverRow.id, scope: proj.id, res: 0, ts: nowSec, cpu: 50, mem: 500, io_read: 0, io_write: 0 },
            { server_id: serverRow.id, scope: -1, res: 0, ts: nowSec, cpu: 20, mem: 200, io_read: 0, io_write: 0 },
        ]);

        const listReply = await metrics.getServerProjects("alice", serverRow.id, nowSec);
        assert.strictEqual(listReply.iconBaseUrl, iconConfig().baseUrl);
        const listProj = listReply.projects.find((p) => p.id === proj.id);
        assert.strictEqual(listProj.iconUrl, iconUrl);

        const fleet = await metrics.getFleet("alice", nowSec);
        const fleetSrv = fleet.servers.find((s) => s.id === serverRow.id);
        const fleetProj = fleetSrv.projects.find((p) => p.id === proj.id);
        assert.strictEqual(fleetProj.iconUrl, iconUrl);

        const stacked = await metrics.getStacked("alice", serverRow.id, { range: "1h", metric: "cpu" }, nowSec);
        const projSeries = stacked.series.find((s) => s.scope === proj.id);
        assert.strictEqual(projSeries.iconUrl, iconUrl);
        const unassSeries = stacked.series.find((s) => s.scope === -1);
        assert.strictEqual(unassSeries.iconUrl, null);

        const eventsReply = await metrics.getServerProjectEvents("alice", serverRow.id, proj.id, nowSec);
        assert.strictEqual(eventsReply.project.iconUrl, iconUrl);
    });
});
