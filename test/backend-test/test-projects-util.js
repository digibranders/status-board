const { describe, test } = require("node:test");
const assert = require("node:assert");

const {
    buildAllProjects,
    filterAllProjects,
    sortAllProjects,
} = require("../../src/util-projects");

describe("All Projects aggregation and filtering", () => {
    const sampleData = {
        fleetServers: [
            {
                id: 1,
                name: "oyechats-vps",
                status: "up",
                lastSeen: 1700000000,
                projects: [
                    { id: 10, name: "api", status: "up", reason: "All workloads running" },
                ],
            },
            {
                id: 2,
                name: "firstfold-vps",
                status: "down",
                lastSeen: 1699999000,
                projects: [
                    { id: 10, name: "api", status: "unknown", reason: "Agent is silent" },
                    { id: 11, name: "web", status: "down", reason: "Missing: web.service" },
                ],
            },
        ],
        serverDetailsById: new Map([
            [
                1,
                {
                    hostCpu: 1000,
                    hostCpuCount: 4,
                    projects: [
                        {
                            id: 10,
                            name: "api",
                            iconUrl: "https://example.com/api.png",
                            status: "up",
                            reason: "All workloads running",
                            cpu: 400,
                            mem: 512 * 1024 * 1024,
                            spark: [ 100, 200 ],
                            restarts24h: 0,
                            oom24h: 0,
                            monitorId: 101,
                            errorProjectId: 5,
                            errorProjectName: "Oyechats API",
                        },
                    ],
                },
            ],
            // Server 2 omitted from serverDetailsById to simulate partial getServerProjects failure
        ]),
        errorProjects: [
            {
                id: 5,
                name: "Oyechats API",
                slug: "oyechats-api",
                platform: "node",
                unresolved: 3,
                events: 42,
                lastSeen: "2026-12-19 10:00:00",
                monitorId: 201,
                trend: [ 1, 2, 0 ],
            },
        ],
        monitorList: {
            100: { id: 100, name: "oyechats-vps", type: "server-agent", active: true },
            101: { id: 101, name: "oyechats-vps: api", type: "server-project", active: true },
            200: { id: 200, name: "Marketing Group", type: "group", active: true },
            201: { id: 201, name: "Oyechats HTTP", type: "http", active: true, parent: null },
            202: { id: 202, name: "Landing Page", type: "http", active: true, parent: 200 },
            203: { id: 203, name: "Blog", type: "http", active: true, parent: 200 },
        },
        heartbeatList: {
            200: [ { status: 1, msg: "All children up" } ],
            201: [ { status: 0, msg: "502 Bad Gateway" } ],
            202: [ { status: 1 } ],
            203: [ { status: 1 } ],
        },
        uptimeList: {
            "200_24": 0.999,
            "201_24": 0.95,
        },
        statusPageList: {
            1: { id: 1, slug: "default", title: "Public Status", description: "Main status", published: true, icon: "/icon.svg" },
            2: { id: 2, slug: "internal", title: "Internal Draft", description: "", published: false, icon: "/icon.svg" },
        },
    };

    test("buildAllProjects aggregates all 4 product areas without duplicating server monitors or group children", () => {
        const { projects, servers } = buildAllProjects(sampleData);

        assert.strictEqual(servers.length, 2);

        const keys = projects.map((p) => p.key);
        // 3 server projects (1 on server 1, 2 on server 2) + 1 error project + 2 top-level uptime (200 group, 201 standalone) + 2 status pages = 8
        assert.strictEqual(projects.length, 8);
        assert.strictEqual(new Set(keys).size, 8);

        // server-agent (100), server-project (101), and group children (202, 203) must not appear as standalone projects
        assert.strictEqual(keys.includes("uptime:100"), false);
        assert.strictEqual(keys.includes("uptime:101"), false);
        assert.strictEqual(keys.includes("uptime:202"), false);
        assert.strictEqual(keys.includes("uptime:203"), false);

        // Duplicate project name "api" across servers stays distinct with correct server association
        const apiServer1 = projects.find((p) => p.key === "server:1:10");
        const apiServer2 = projects.find((p) => p.key === "server:2:10");
        assert.strictEqual(apiServer1.serverName, "oyechats-vps");
        assert.strictEqual(apiServer1.iconUrl, "https://example.com/api.png");
        assert.strictEqual(apiServer1.metricsAvailable, true);
        assert.strictEqual(apiServer1.cpu, 400);
        assert.strictEqual(apiServer1.errorProjectId, 5);

        assert.strictEqual(apiServer2.serverName, "firstfold-vps");
        assert.strictEqual(apiServer2.metricsAvailable, false);
        assert.strictEqual(apiServer2.cpu, null);
        assert.strictEqual(apiServer2.serverStale, true);

        // Error project links back to server project and linked monitor
        const errProj = projects.find((p) => p.key === "errors:5");
        assert.strictEqual(errProj.linkedServers.length, 1);
        assert.strictEqual(errProj.linkedServers[0].serverId, 1);
        assert.strictEqual(errProj.linkedServers[0].iconUrl, "https://example.com/api.png");
        assert.strictEqual(errProj.status, "down"); // because linked monitor 201 is DOWN

        // Status page preserves its icon path
        const statusPage = projects.find((p) => p.key === "status-page:1");
        assert.strictEqual(statusPage.icon, "/icon.svg");

        // Group monitor summarizes children
        const group = projects.find((p) => p.key === "uptime:200");
        assert.strictEqual(group.childCount, 2);
        assert.strictEqual(group.childUpCount, 2);
        assert.strictEqual(group.uptime24h, 99.9);
    });

    test("filterAllProjects filters by search, kind, serverId, and status", () => {
        const { projects } = buildAllProjects(sampleData);

        // Filter strictly by serverId keeps only projects associated with that server even when names duplicate
        const onServer2 = filterAllProjects(projects, { serverId: "2" });
        assert.deepStrictEqual(
            onServer2.map((p) => p.key),
            [ "server:2:10", "server:2:11" ]
        );

        // Filtering by server 1 includes server 1's project AND the linked error project
        const onServer1 = filterAllProjects(projects, { serverId: "1" });
        assert.deepStrictEqual(
            onServer1.map((p) => p.key),
            [ "server:1:10", "errors:5" ]
        );

        // Search by server name matches its projects
        const byServerName = filterAllProjects(projects, { search: "firstfold" });
        assert.deepStrictEqual(
            byServerName.map((p) => p.key),
            [ "server:2:10", "server:2:11" ]
        );

        // Filter by kind and status
        const downOnly = filterAllProjects(projects, { status: "down" });
        assert.ok(downOnly.every((p) => p.status === "down"));
        assert.ok(downOnly.some((p) => p.key === "server:2:11"));
        assert.ok(downOnly.some((p) => p.key === "uptime:201"));

        const statusPages = filterAllProjects(projects, { kind: "status-page" });
        assert.strictEqual(statusPages.length, 2);
    });

    test("sortAllProjects puts down before degraded before up before unknown", () => {
        const { projects } = buildAllProjects(sampleData);
        const sorted = sortAllProjects(projects);
        const ranks = sorted.map((p) => p.status);
        const order = { down: 0, degraded: 1, up: 2, maintenance: 3, unknown: 4, paused: 5 };
        for (let i = 1; i < ranks.length; i++) {
            assert.ok(order[ranks[i - 1]] <= order[ranks[i]], `Expected ${ranks[i - 1]} before ${ranks[i]}`);
        }
    });
});
