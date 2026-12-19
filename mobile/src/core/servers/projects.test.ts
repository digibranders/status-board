import { emptyMonitorState, type MonitorState } from "../store/monitorState";
import { buildAllProjects, filterAllProjects, sortAllProjects } from "./projects";

describe("unified All Projects helpers", () => {
    it("aggregates server, error, uptime and status-page projects while skipping synthetic server monitors", () => {
        const monitorState: MonitorState = {
            ...emptyMonitorState(),
            monitors: {
                1: { id: 1, name: "prod-1", type: "server-agent", active: true, severity: "critical", interval: 60 },
                2: { id: 2, name: "prod-1: API", type: "server-project", active: true, severity: "normal", interval: 60 },
                3: { id: 3, name: "Website", type: "http", active: true, severity: "critical", interval: 60 },
            },
            beats: {
                3: [{ monitorID: 3, status: 0, time: "2026-12-19 10:00:00.000", msg: "502 Bad Gateway", ping: null, important: true }],
            },
        };

        const { projects, servers } = buildAllProjects({
            fleetServers: [
                {
                    id: 10,
                    name: "prod-1",
                    status: "up",
                    lastSeen: 1000,
                    agentVersion: "1.0.0",
                    cpuPercent: 25,
                    memPercent: 50,
                    diskPercent: 40,
                    cpuSpark: [],
                    memSpark: [],
                    projects: [{ id: 20, name: "API", iconUrl: null, status: "up" }],
                },
            ],
            errorProjects: [
                {
                    id: 30,
                    name: "Backend Errors",
                    slug: "backend",
                    publicKey: "pub",
                    hasToken: false,
                    monitorId: null,
                    notificationIds: [],
                    platform: "node",
                    alertMode: "new",
                    unresolved: 3,
                    events: 15,
                    lastSeen: "2026-12-19 10:00:00",
                    trend: [1, 2],
                },
            ],
            monitorState,
            uptime24: { 3: 0.995 },
            statusPages: [{ id: 40, slug: "public", title: "Public Status", published: true }],
        });

        expect(servers).toEqual([{ id: 10, name: "prod-1", status: "up" }]);
        expect(projects.map((p) => p.key)).toEqual(["server:10:20", "errors:30", "uptime:3", "status-page:40"]);
        expect(projects[1]?.status).toBe("degraded");
        expect(projects[2]?.status).toBe("down");
        expect(projects[2]?.uptime24h).toBe(99.5);

        const sorted = sortAllProjects(projects);
        expect(sorted.map((p) => p.key)).toEqual(["uptime:3", "errors:30", "server:10:20", "status-page:40"]);

        expect(filterAllProjects(sorted, { kind: "server", serverId: 10 }).map((p) => p.key)).toEqual(["server:10:20"]);
        expect(filterAllProjects(sorted, { search: "gateway" }).map((p) => p.key)).toEqual(["uptime:3"]);
    });
});
