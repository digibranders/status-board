import {
    appIdFromScope,
    appName,
    appUrlProblem,
    describeRule,
    filterAndSortServers,
    filterByApp,
    fleetAttention,
    formatBytes,
    formatCores,
    formatPct,
    formatPercent,
    formatRate,
    formatServerDuration,
    groupEventsByDay,
    groupSoftware,
    iconInitial,
    installCommand,
    loadAverageText,
    loadPercent,
    loadTone,
    isAppScope,
    looksLikeIconUrl,
    pctBarWidth,
    projectSlug,
    rulesValid,
    safeHttpsUrl,
    serverTone,
    shareOfHost,
    sortProjects,
    suggestedIconUrl,
    summarisePoints,
} from "./format";
import type { FleetReply, FleetServer } from "./types";

describe("server formatting & helpers", () => {
    it("formats bytes, rates, cores, percentages and durations", () => {
        expect(formatBytes(0)).toBe("0 B");
        expect(formatBytes(512)).toBe("512 B");
        expect(formatBytes(1536)).toBe("1.5 KB");
        expect(formatBytes(1024 * 1024 * 2.5)).toBe("2.5 MB");
        expect(formatRate(2048)).toBe("2.0 KB/s");
        expect(formatCores(0)).toBe("0 cores");
        expect(formatCores(500)).toBe("0.50 cores");
        expect(formatCores(1000)).toBe("1 core");
        expect(formatCores(2500)).toBe("2.5 cores");
        expect(formatPercent(3.46)).toBe("3.5%");
        expect(formatPercent(42.4)).toBe("42%");
        expect(formatPct(null)).toBe("-");
        expect(formatPct(0)).toBe("0%");
        expect(formatPct(0.04)).toBe("<0.1%");
        expect(formatPct(99.96)).toBe("100%");
        expect(formatPct(12.34)).toBe("12.3%");
        expect(pctBarWidth(-5)).toBe(0);
        expect(pctBarWidth(120)).toBe(100);
        expect(formatServerDuration(90061)).toBe("1d 1h");
        expect(formatServerDuration(3660)).toBe("1h 1m");
        expect(formatServerDuration(45)).toBe("45s");
    });

    it("maps resource percentage thresholds to tones", () => {
        expect(serverTone(null)).toBe("ok");
        expect(serverTone(79)).toBe("ok");
        expect(serverTone(80)).toBe("warn");
        expect(serverTone(95)).toBe("down");
    });

    it("maps load thresholds to tones and turns a load into a share of the cores", () => {
        expect(loadTone(null)).toBe("ok");
        expect(loadTone(69.9)).toBe("ok");
        expect(loadTone(70)).toBe("warn");
        expect(loadTone(100)).toBe("down");
        expect(loadPercent(2, 4)).toBe(50);
        expect(loadPercent(6, 4)).toBe(150);
        expect(loadPercent(null, 4)).toBeNull();
        expect(loadPercent(1, 0)).toBeNull();
        expect(loadPercent(1, null)).toBeNull();
    });

    it("writes the raw load beside the cores it is spread over", () => {
        expect(loadAverageText(6, 4)).toBe("Load average 6.00 on 4 cores");
        expect(loadAverageText(0.5, 1)).toBe("Load average 0.50 on 1 core");
        expect(loadAverageText(1.234, null)).toBe("Load average 1.23");
        expect(loadAverageText(null, 4)).toBeNull();
    });

    it("orders fleet attention: down servers first, then down projects, then degraded projects, omitting projects on down servers", () => {
        const fleet: FleetReply = {
            totals: { online: 1, total: 2, projectsDown: 1, hottest: null },
            servers: [
                {
                    id: 1,
                    name: "up-srv",
                    status: "up",
                    lastSeen: 100,
                    agentVersion: "1.0.0",
                    cpuPercent: 20,
                    memPercent: 30,
                    diskPercent: 40,
                    cpuSpark: [],
                    memSpark: [],
                    projects: [
                        { id: 10, name: "api", iconUrl: null, status: "degraded", reason: "1 restart" },
                        { id: 11, name: "web", iconUrl: null, status: "down", reason: "service failed" },
                    ],
                },
                {
                    id: 2,
                    name: "dead-srv",
                    status: "down",
                    lastSeen: 50,
                    agentVersion: "1.0.0",
                    cpuPercent: null,
                    memPercent: null,
                    diskPercent: null,
                    cpuSpark: [],
                    memSpark: [],
                    projects: [{ id: 12, name: "hidden", iconUrl: null, status: "down", reason: "host silent" }],
                },
            ],
        };
        expect(fleetAttention(fleet)).toEqual([
            { type: "server", severity: "down", serverId: 2, serverName: "dead-srv" },
            { type: "project", severity: "down", serverId: 1, serverName: "up-srv", projectId: 11, projectName: "web", iconUrl: null, reason: "service failed" },
            { type: "project", severity: "degraded", serverId: 1, serverName: "up-srv", projectId: 10, projectName: "api", iconUrl: null, reason: "1 restart" },
        ]);
    });

    it("filters and sorts servers by status rank and name", () => {
        const servers = [
            { id: 1, name: "zeta", status: "up", projects: [{ id: 1, name: "Billing", iconUrl: null, status: "up" }] },
            { id: 2, name: "alpha", status: "down", projects: [] },
            { id: 3, name: "beta", status: "degraded", projects: [] },
        ] as FleetServer[];
        expect(filterAndSortServers(servers, "", "all").map((s) => s.name)).toEqual(["alpha", "beta", "zeta"]);
        expect(filterAndSortServers(servers, "bill", "all").map((s) => s.name)).toEqual(["zeta"]);
        expect(filterAndSortServers(servers, "", "down").map((s) => s.name)).toEqual(["alpha"]);
    });

    it("builds install commands with optional Docker socket env", () => {
        expect(installCommand({ baseUrl: "https://sb.example.com/", token: "a+b", docker: false })).toBe(
            "curl -fsSL https://sb.example.com/agent/install.sh?token=a%2Bb | sudo sh"
        );
        expect(installCommand({ baseUrl: "https://sb.example.com", token: "tok", docker: true })).toBe(
            "curl -fsSL https://sb.example.com/agent/install.sh?token=tok | sudo SB_DOCKER_SOCKET=/var/run/docker.sock sh"
        );
    });

    it("sorts projects by host CPU share descending and groups software", () => {
        expect(shareOfHost(500, 1000)).toBe(50);
        expect(sortProjects([{ name: "a", cpu: 100 }, { name: "b", cpu: 400 }], 1000).map((p) => p.name)).toEqual(["b", "a"]);
        expect(
            groupSoftware([
                { name: "nginx", version: "1.24", source: "dpkg" },
                { name: "redis:7", version: "7.2", source: "docker-image" },
                { name: "node", version: "20", source: "binary" },
            ])
        ).toEqual({
            runtimes: [
                { name: "nginx", version: "1.24", source: "dpkg" },
                { name: "node", version: "20", source: "binary" },
            ],
            containers: [{ name: "redis:7", version: "7.2", source: "docker-image" }],
        });
    });

    it("validates and describes rules", () => {
        expect(describeRule({ type: "unit", pattern: "caddy*" })).toBe("Systemd unit matches caddy*");
        expect(rulesValid([{ type: "unit", pattern: "caddy*" }])).toBe(true);
        expect(rulesValid([])).toBe(false);
        expect(rulesValid([], { allowEmpty: true })).toBe(true);
        expect(rulesValid([{ type: "unit", pattern: "   " }], { allowEmpty: true })).toBe(false);
        expect(rulesValid([{ type: "unit", pattern: "   " }])).toBe(false);
    });

    it("groups events newest first by Today / Yesterday / formatted date", () => {
        const now = new Date(2026, 11, 19, 15, 0, 0).getTime();
        const todaySec = Math.floor(new Date(2026, 11, 19, 10, 0, 0).getTime() / 1000);
        const yestSec = Math.floor(new Date(2026, 11, 18, 12, 0, 0).getTime() / 1000);
        const olderSec = Math.floor(new Date(2026, 11, 14, 9, 0, 0).getTime() / 1000);
        const grouped = groupEventsByDay(
            [
                { id: 1, ts: olderSec, kind: "restart", detail: "a", appId: null },
                { id: 2, ts: todaySec, kind: "oom", detail: "b", appId: 3 },
                { id: 3, ts: yestSec, kind: "status", detail: "c", appId: null },
            ],
            now
        );
        expect(grouped.map((g) => g.label)).toEqual(["Today", "Yesterday", "Mon 14 Dec"]);
    });

    it("handles project icons, app scopes, URL validation and point summaries", () => {
        expect(projectSlug("OyeChats API!")).toBe("oyechats-api");
        expect(suggestedIconUrl("https://cdn.example.com/icons", "OyeChats API")).toBe("https://cdn.example.com/icons/oyechats-api.png");
        expect(iconInitial("  oyechats")).toBe("O");
        expect(looksLikeIconUrl("https://cdn.example.com/a.png")).toBe(true);
        expect(looksLikeIconUrl("http://cdn.example.com/a.png")).toBe(false);
        expect(safeHttpsUrl("https://app.example.com")).toBe("https://app.example.com/");
        expect(safeHttpsUrl("http://insecure.example.com")).toBeNull();
        expect(safeHttpsUrl("https://user:pass@app.example.com")).toBeNull();
        expect(appUrlProblem("")).toBeNull();
        expect(appUrlProblem("https://user:pass@app.example.com")).toBe("App URL must not include credentials");
        expect(appUrlProblem(`https://app.example.com/${"a".repeat(190)}`)).toBe("App URL must be at most 200 characters");
        expect(isAppScope(-3)).toBe(true);
        expect(isAppScope(-2)).toBe(false);
        expect(appIdFromScope(-5)).toBe(3);
        expect(appName([{ id: 3, name: "worker" }], 3)).toBe("worker");
        expect(filterByApp([{ appId: 3 }, { appId: null }], "other")).toEqual([{ appId: null }]);
        expect(summarisePoints([{ ts: 1, value: 10 }, { ts: 2, value: 30 }, { ts: 3, value: 20 }])).toEqual({
            min: 10,
            max: 30,
            latest: 20,
        });
    });
});
