const { describe, test } = require("node:test");
const assert = require("node:assert");

const {
    formatBytes,
    formatRate,
    formatPercent,
    formatPct,
    pctBarWidth,
    formatDuration,
    cpuPercent,
    seriesColor,
    toChartData,
    summarise,
    fleetAttention,
    serverTone,
    loadTone,
    loadPercent,
    installCommand,
    shareOfHost,
    sortProjects,
    groupSoftware,
    describeRule,
    rulesValid,
    groupEventsByDay,
    projectSlug,
    suggestedIconUrl,
    iconInitial,
    looksLikeIconUrl,
    iconColor,
    isAppScope,
    appIdFromScope,
    filterByApp,
    appName,
    appsToShow,
    appRulesValid,
    canSaveProject,
    looksLikeAppUrl,
    moveItem,
} = require("../../src/util-servers");

describe("servers utilities", () => {
    test("formatBytes formats bytes into readable units", () => {
        assert.strictEqual(formatBytes(0), "0 B");
        assert.strictEqual(formatBytes(512), "512 B");
        assert.strictEqual(formatBytes(1536 * 1024 * 1024), "1.5 GB");
    });

    test("formatRate formats bytes per second", () => {
        assert.strictEqual(formatRate(0), "0 B/s");
        assert.strictEqual(formatRate(1.2 * 1024 * 1024), "1.2 MB/s");
    });

    test("formatPercent shows one decimal below 10 and whole numbers above", () => {
        assert.strictEqual(formatPercent(0.04), "0.0%");
        assert.strictEqual(formatPercent(5.55), "5.5%");
        assert.strictEqual(formatPercent(12.34), "12%");
    });

    test("formatPct formats server share percentages with null and tiny value handling", () => {
        assert.strictEqual(formatPct(null), "-");
        assert.strictEqual(formatPct(undefined), "-");
        assert.strictEqual(formatPct(NaN), "-");
        assert.strictEqual(formatPct(0), "0%");
        assert.strictEqual(formatPct(0.04), "<0.1%");
        assert.strictEqual(formatPct(12.5), "12.5%");
        assert.strictEqual(formatPct(100), "100%");
    });

    test("pctBarWidth returns 0 for null/invalid and clamps to 0..100", () => {
        assert.strictEqual(pctBarWidth(null), 0);
        assert.strictEqual(pctBarWidth(undefined), 0);
        assert.strictEqual(pctBarWidth(NaN), 0);
        assert.strictEqual(pctBarWidth(-5), 0);
        assert.strictEqual(pctBarWidth(0), 0);
        assert.strictEqual(pctBarWidth(42.5), 42.5);
        assert.strictEqual(pctBarWidth(120), 100);
    });

    test("formatDuration formats seconds into compact units", () => {
        assert.strictEqual(formatDuration(93784), "1d 2h");
        assert.strictEqual(formatDuration(3660), "1h 1m");
        assert.strictEqual(formatDuration(45), "45s");
    });

    test("cpuPercent converts millicores to percentage of host CPUs", () => {
        assert.strictEqual(cpuPercent(2000, 4), 50);
        assert.strictEqual(cpuPercent(500, 0), 0);
    });

    test("seriesColor wraps at 8 and uses tertiary text for -1", () => {
        assert.strictEqual(seriesColor(0), "var(--series-1)");
        assert.strictEqual(seriesColor(7), "var(--series-8)");
        assert.strictEqual(seriesColor(8), "var(--series-1)");
        assert.strictEqual(seriesColor(-1), "var(--text-tertiary)");
    });

    test("toChartData builds sorted union timestamps and preserves stack order", () => {
        const result = toChartData([
            {
                name: "web",
                color: "#4f7cff",
                points: [
                    { ts: 3000, value: 30 },
                    { ts: 1000, value: 10 },
                ],
            },
            {
                name: "api",
                color: "#2dd4bf",
                points: [
                    { ts: 2000, value: 25 },
                    { ts: 3000, value: 40 },
                ],
            },
            {
                name: "Other",
                color: "#8b93a1",
                points: [
                    { ts: 1000, value: 5 },
                    { ts: 2000, value: 8 },
                    { ts: 3000, value: 0 },
                ],
            },
        ]);

        assert.deepStrictEqual(result.labels, [ 1000, 2000, 3000 ]);
        assert.strictEqual(result.datasets.length, 3);
        assert.deepStrictEqual(result.datasets.map((d) => d.label), [ "web", "api", "Other" ]);
        assert.deepStrictEqual(result.datasets[0].data, [ 10, null, 30 ]);
        assert.deepStrictEqual(result.datasets[1].data, [ null, 25, 40 ]);
        assert.deepStrictEqual(result.datasets[2].data, [ 5, 8, 0 ]);
        assert.strictEqual(result.datasets[0].borderColor, "#4f7cff");
        assert.strictEqual(result.datasets[0].fill, "origin");
        assert.strictEqual(result.datasets[1].fill, "-1");
        assert.strictEqual(result.datasets[0].stack, "usage");
        assert.strictEqual(result.datasets[1].stack, "usage");
        assert.strictEqual(result.datasets[2].stack, "usage");
    });

    test("toChartData handles empty series", () => {
        assert.deepStrictEqual(toChartData([]), { labels: [],
            datasets: [] });
        assert.deepStrictEqual(toChartData(null), { labels: [],
            datasets: [] });
    });

    test("summarise returns min, max and latest numbers", () => {
        const result = summarise([
            { ts: 2000, value: 80 },
            { ts: 1000, value: 3 },
            { ts: 3000, value: 42 },
            { ts: 2500, value: null },
        ]);
        assert.deepStrictEqual(result, { min: 3,
            max: 80,
            latest: 42 });
    });

    test("summarise returns null for empty or invalid points", () => {
        assert.strictEqual(summarise([]), null);
        assert.strictEqual(summarise(null), null);
        assert.strictEqual(summarise([ { ts: 1000, value: null }, { ts: 2000, value: NaN } ]), null);
    });

    test("fleetAttention orders servers down, then projects down, then projects degraded", () => {
        const fleet = {
            servers: [
                {
                    id: 1,
                    name: "web-1",
                    status: "up",
                    projects: [
                        { id: 10, name: "worker", status: "degraded", reason: "4 restarts in 10m" },
                        { id: 11, name: "api", status: "down", reason: "unit failed" },
                        { id: 12, name: "cron", status: "up", reason: "" },
                    ],
                },
                {
                    id: 2,
                    name: "db-1",
                    status: "down",
                    projects: [
                        { id: 20, name: "postgres", status: "down", reason: "missing" },
                        { id: 21, name: "backup", status: "degraded", reason: "oom" },
                    ],
                },
                {
                    id: 3,
                    name: "edge-1",
                    status: "degraded",
                    projects: [
                        { id: 30, name: "proxy", status: "degraded", reason: "high restarts" },
                    ],
                },
            ],
            totals: { online: 2, total: 3, projectsDown: 1, hottest: null },
        };

        assert.deepStrictEqual(fleetAttention(fleet), [
            { type: "server", severity: "down", serverId: 2, serverName: "db-1" },
            { type: "project", severity: "down", serverId: 1, serverName: "web-1", projectId: 11, projectName: "api", reason: "unit failed" },
            { type: "project", severity: "degraded", serverId: 1, serverName: "web-1", projectId: 10, projectName: "worker", reason: "4 restarts in 10m" },
            { type: "project", severity: "degraded", serverId: 3, serverName: "edge-1", projectId: 30, projectName: "proxy", reason: "high restarts" },
        ]);
    });

    test("fleetAttention carries iconUrl through for project items", () => {
        const fleet = {
            servers: [
                {
                    id: 1,
                    name: "web-1",
                    status: "up",
                    projects: [
                        {
                            id: 11,
                            name: "api",
                            status: "down",
                            reason: "unit failed",
                            iconUrl: "https://cdn.oyechats.com/status-board/icons/api.png",
                        },
                        {
                            id: 12,
                            name: "worker",
                            status: "degraded",
                            reason: "4 restarts in 10m",
                            iconUrl: null,
                        },
                    ],
                },
            ],
            totals: { online: 1, total: 1, projectsDown: 1, hottest: null },
        };

        assert.deepStrictEqual(fleetAttention(fleet), [
            {
                type: "project",
                severity: "down",
                serverId: 1,
                serverName: "web-1",
                projectId: 11,
                projectName: "api",
                reason: "unit failed",
                iconUrl: "https://cdn.oyechats.com/status-board/icons/api.png",
            },
            {
                type: "project",
                severity: "degraded",
                serverId: 1,
                serverName: "web-1",
                projectId: 12,
                projectName: "worker",
                reason: "4 restarts in 10m",
            },
        ]);
    });

    test("fleetAttention returns empty array when everything is up or input is missing", () => {
        assert.deepStrictEqual(fleetAttention({
            servers: [
                { id: 1, name: "web-1", status: "up", projects: [ { id: 10, name: "site", status: "up" } ] },
            ],
            totals: { online: 1, total: 1, projectsDown: 0, hottest: null },
        }), []);
        assert.deepStrictEqual(fleetAttention(null), []);
        assert.deepStrictEqual(fleetAttention({}), []);
    });

    test("loadTone warns from 70 and is down from 100", () => {
        assert.strictEqual(loadTone(null), "ok");
        assert.strictEqual(loadTone(69.9), "ok");
        assert.strictEqual(loadTone(70), "warn");
        assert.strictEqual(loadTone(99.9), "warn");
        assert.strictEqual(loadTone(100), "down");
        assert.strictEqual(loadTone(250), "down");
    });

    test("loadPercent divides the load by the cores and may pass 100", () => {
        assert.strictEqual(loadPercent(2, 4), 50);
        assert.strictEqual(loadPercent(6, 4), 150);
        assert.strictEqual(loadPercent(0, 4), 0);
        assert.strictEqual(loadPercent(null, 4), null);
        assert.strictEqual(loadPercent(1, 0), null);
        assert.strictEqual(loadPercent(1, undefined), null);
    });

    test("serverTone maps thresholds inclusively at 80 and 95", () => {
        assert.strictEqual(serverTone(0), "ok");
        assert.strictEqual(serverTone(79.9), "ok");
        assert.strictEqual(serverTone(80), "warn");
        assert.strictEqual(serverTone(94.9), "warn");
        assert.strictEqual(serverTone(95), "down");
        assert.strictEqual(serverTone(100), "down");
        assert.strictEqual(serverTone(null), "ok");
    });

    test("installCommand builds curl command with stripped base URL and encoded token", () => {
        const cmd = installCommand({
            baseUrl: "https://status.example.com///",
            token: "abc+def/123=",
            docker: false,
        });
        assert.strictEqual(
            cmd,
            "curl -fsSL https://status.example.com/agent/install.sh?token=abc%2Bdef%2F123%3D | sudo sh"
        );
        assert.strictEqual(cmd.split("abc%2Bdef%2F123%3D").length - 1, 1);
    });

    test("installCommand adds docker socket env var when docker is true", () => {
        const cmd = installCommand({
            baseUrl: "https://status.example.com/",
            token: "tok_123",
            docker: true,
        });
        assert.strictEqual(
            cmd,
            "curl -fsSL https://status.example.com/agent/install.sh?token=tok_123 | sudo SB_DOCKER_SOCKET=/var/run/docker.sock sh"
        );
        assert.strictEqual(cmd.split("tok_123").length - 1, 1);
    });

    test("shareOfHost returns percentage capped at 100 and 0 for invalid hostCpu", () => {
        assert.strictEqual(shareOfHost(500, 2000), 25);
        assert.strictEqual(shareOfHost(2500, 2000), 100);
        assert.strictEqual(shareOfHost(500, 0), 0);
        assert.strictEqual(shareOfHost(500, -100), 0);
        assert.strictEqual(shareOfHost(500, NaN), 0);
        assert.strictEqual(shareOfHost(null, 2000), 0);
        assert.strictEqual(shareOfHost(-10, 2000), 0);
    });

    test("sortProjects sorts by share descending, breaks ties by name, and returns a new array", () => {
        const input = [
            { id: 1, name: "zeta", cpu: 500 },
            { id: 2, name: "beta", cpu: 1000 },
            { id: 3, name: "alpha", cpu: 1000 },
            { id: 4, name: "idle", cpu: 0 },
        ];
        const sorted = sortProjects(input, 2000);
        assert.notStrictEqual(sorted, input);
        assert.deepStrictEqual(sorted.map((p) => p.name), [ "alpha", "beta", "zeta", "idle" ]);
        assert.deepStrictEqual(input.map((p) => p.name), [ "zeta", "beta", "alpha", "idle" ]);
        assert.deepStrictEqual(sortProjects(null, 2000), []);
    });

    test("groupSoftware splits runtime packages and docker images", () => {
        const result = groupSoftware([
            { name: "node", version: "20.11.0", source: "binary" },
            { name: "postgres:16", version: "16.2", source: "docker-image" },
            { name: "nginx", version: "1.24.0", source: "dpkg" },
            null,
            { name: "redis:7", version: "7.2", source: "docker-image" },
            { name: "custom", version: "1.0", source: "unknown" },
        ]);

        assert.deepStrictEqual(result, {
            runtimes: [
                { name: "nginx", version: "1.24.0", source: "dpkg" },
                { name: "node", version: "20.11.0", source: "binary" },
            ],
            containers: [
                { name: "postgres:16", version: "16.2", source: "docker-image" },
                { name: "redis:7", version: "7.2", source: "docker-image" },
            ],
        });
        assert.deepStrictEqual(groupSoftware(null), {
            runtimes: [],
            containers: [],
        });
    });

    test("describeRule formats each rule type and returns pattern for unknown type", () => {
        assert.strictEqual(describeRule({ type: "unit", pattern: "fynix-*" }), "Systemd unit matches fynix-*");
        assert.strictEqual(describeRule({ type: "container", pattern: "web-*" }), "Container name matches web-*");
        assert.strictEqual(describeRule({ type: "compose", pattern: "shop" }), "Compose project is shop");
        assert.strictEqual(describeRule({ type: "user", pattern: "deploy" }), "Linux user is deploy");
        assert.strictEqual(describeRule({ type: "command", pattern: "*node*" }), "Command matches *node*");
        assert.strictEqual(describeRule({ type: "mystery", pattern: "abc-*" }), "abc-*");
        assert.strictEqual(describeRule(null), "");
    });

    test("describeRule leaves hostile HTML strings unchanged as plain text", () => {
        const hostile = "<img src=x onerror=alert(1)>";
        assert.strictEqual(
            describeRule({ type: "unit", pattern: hostile }),
            `Systemd unit matches ${hostile}`
        );
        assert.strictEqual(
            describeRule({ type: "unknown", pattern: hostile }),
            hostile
        );
    });

    test("rulesValid validates type, non-empty trimmed pattern, array, and max 20 rules", () => {
        assert.strictEqual(rulesValid([]), false);
        assert.strictEqual(rulesValid(null), false);
        assert.strictEqual(rulesValid("unit"), false);
        assert.strictEqual(rulesValid([ { type: "unit", pattern: "   " } ]), false);
        assert.strictEqual(rulesValid([ { type: "unit", pattern: "" } ]), false);
        assert.strictEqual(rulesValid([ { type: "other", pattern: "foo" } ]), false);
        assert.strictEqual(rulesValid([ null ]), false);
        assert.strictEqual(
            rulesValid(Array.from({ length: 21 }, (_, i) => ({ type: "unit", pattern: `svc-${i}` }))),
            false
        );
        assert.strictEqual(
            rulesValid(Array.from({ length: 20 }, (_, i) => ({ type: "unit", pattern: `svc-${i}` }))),
            true
        );
        assert.strictEqual(rulesValid([ { type: "unit", pattern: "fynix-*" } ]), true);
    });

    test("groupEventsByDay groups events newest first under local day labels keeping order", () => {
        const now = new Date(2026, 11, 19, 14, 0, 0); // Sat 19 Dec 2026 local
        const todayLate = Math.floor(new Date(2026, 11, 19, 12, 30, 0).getTime() / 1000);
        const todayEarly = Math.floor(new Date(2026, 11, 19, 8, 15, 0).getTime() / 1000);
        const yesterday = Math.floor(new Date(2026, 11, 18, 22, 0, 0).getTime() / 1000);
        const olderDate = new Date(2026, 11, 14, 9, 0, 0); // Mon 14 Dec 2026 local
        const older = Math.floor(olderDate.getTime() / 1000);

        const events = [
            { id: 1, ts: todayEarly, kind: "restart", detail: "first today" },
            { id: 2, ts: older, kind: "status", detail: "older event" },
            { id: 3, ts: todayLate, kind: "oom", detail: "latest today" },
            { id: 4, ts: yesterday, kind: "agent_down", detail: "yesterday event" },
        ];

        const groups = groupEventsByDay(events, now.getTime());
        assert.strictEqual(groups.length, 3);
        assert.strictEqual(groups[0].label, "Today");
        assert.deepStrictEqual(groups[0].events.map((e) => e.id), [ 3, 1 ]);
        assert.strictEqual(groups[1].label, "Yesterday");
        assert.deepStrictEqual(groups[1].events.map((e) => e.id), [ 4 ]);
        assert.strictEqual(groups[2].label, "Mon 14 Dec");
        assert.deepStrictEqual(groups[2].events.map((e) => e.id), [ 2 ]);
        assert.deepStrictEqual(groupEventsByDay([], now.getTime()), []);
        assert.deepStrictEqual(groupEventsByDay(null, now.getTime()), []);
    });

    test("projectSlug lowercases and collapses non-alphanumeric runs to hyphens", () => {
        assert.strictEqual(projectSlug("Social publisher"), "social-publisher");
        assert.strictEqual(projectSlug("  Statusboard! "), "statusboard");
        assert.strictEqual(projectSlug(""), "");
    });

    test("suggestedIconUrl builds png address under baseUrl", () => {
        assert.strictEqual(
            suggestedIconUrl("https://cdn.oyechats.com/status-board/icons/", "Statusboard"),
            "https://cdn.oyechats.com/status-board/icons/statusboard.png"
        );
    });

    test("iconInitial returns first upper-case letter or digit, or question mark", () => {
        assert.strictEqual(iconInitial("fynix"), "F");
        assert.strictEqual(iconInitial("9lives"), "9");
        assert.strictEqual(iconInitial(""), "?");
    });

    test("looksLikeIconUrl accepts https image URLs and rejects invalid inputs", () => {
        assert.strictEqual(looksLikeIconUrl("http://x/a.png"), false);
        assert.strictEqual(looksLikeIconUrl("https://cdn.oyechats.com/status-board/icons/a.svg"), true);
        assert.strictEqual(looksLikeIconUrl("https://x/a.html"), false);
        assert.strictEqual(looksLikeIconUrl(null), false);
        assert.strictEqual(looksLikeIconUrl(123), false);
    });

    test("iconColor maps names stably into series colors 1 to 8", () => {
        const first = iconColor("Statusboard");
        const second = iconColor("Statusboard");
        assert.strictEqual(first, second);
        assert.match(first, /^var\(--series-[1-8]\)$/);
        assert.match(iconColor(""), /^var\(--series-[1-8]\)$/);
    });

    test("isAppScope returns true only for scopes <= -3", () => {
        assert.strictEqual(isAppScope(-3), true);
        assert.strictEqual(isAppScope(-10), true);
        assert.strictEqual(isAppScope(-2), false);
        assert.strictEqual(isAppScope(-1), false);
        assert.strictEqual(isAppScope(0), false);
        assert.strictEqual(isAppScope(1), false);
        assert.strictEqual(isAppScope(42), false);
        assert.strictEqual(isAppScope(NaN), false);
        assert.strictEqual(isAppScope(null), false);
        assert.strictEqual(isAppScope("-3"), false);
        assert.strictEqual(isAppScope(-3.5), false);
    });

    test("appIdFromScope converts scope to appId and round trips with -(appId + 2)", () => {
        assert.strictEqual(appIdFromScope(-3), 1);
        assert.strictEqual(appIdFromScope(-4), 2);
        assert.strictEqual(appIdFromScope(-12), 10);
        for (const appId of [ 1, 2, 7, 42, 100 ]) {
            const scope = -(appId + 2);
            assert.strictEqual(isAppScope(scope), true);
            assert.strictEqual(appIdFromScope(scope), appId);
        }
    });

    test("filterByApp handles null/undefined, specific appId, and 'other'", () => {
        const items = [
            { id: 1, appId: 10 },
            { id: 2, appId: 20 },
            { id: 3, appId: null },
            { id: 4, appId: undefined },
            { id: 5, appId: 10 },
        ];
        assert.deepStrictEqual(filterByApp(items, null).map((i) => i.id), [ 1, 2, 3, 4, 5 ]);
        assert.deepStrictEqual(filterByApp(items, undefined).map((i) => i.id), [ 1, 2, 3, 4, 5 ]);
        assert.deepStrictEqual(filterByApp(items, 10).map((i) => i.id), [ 1, 5 ]);
        assert.deepStrictEqual(filterByApp(items, 99), []);
        assert.deepStrictEqual(filterByApp(items, "other").map((i) => i.id), [ 3 ]);
        assert.deepStrictEqual(filterByApp(null, 10), []);
    });

    test("appName returns matching app name or empty string", () => {
        const apps = [
            { id: 1, name: "Admin" },
            { id: 2, name: "Api" },
        ];
        assert.strictEqual(appName(apps, 1), "Admin");
        assert.strictEqual(appName(apps, 2), "Api");
        assert.strictEqual(appName(apps, 99), "");
        assert.strictEqual(appName(apps, null), "");
        assert.strictEqual(appName(null, 1), "");
    });

    test("appsToShow splits list into shown (default max 4) and overflow count", () => {
        const apps = [
            { id: 1, name: "A" },
            { id: 2, name: "B" },
            { id: 3, name: "C" },
            { id: 4, name: "D" },
            { id: 5, name: "E" },
            { id: 6, name: "F" },
        ];
        const resDefault = appsToShow(apps);
        assert.deepStrictEqual(resDefault.shown.map((a) => a.id), [ 1, 2, 3, 4 ]);
        assert.strictEqual(resDefault.more, 2);

        const resExact = appsToShow(apps.slice(0, 4), 4);
        assert.strictEqual(resExact.shown.length, 4);
        assert.strictEqual(resExact.more, 0);

        const resCustom = appsToShow(apps, 2);
        assert.deepStrictEqual(resCustom.shown.map((a) => a.id), [ 1, 2 ]);
        assert.strictEqual(resCustom.more, 4);

        assert.deepStrictEqual(appsToShow(null), { shown: [], more: 0 });
        assert.deepStrictEqual(appsToShow([]), { shown: [], more: 0 });
    });

    test("appRulesValid checks trimmed name length 1 to 100 and rulesValid", () => {
        const validRule = [ { type: "unit", pattern: "fynix-api.service" } ];
        assert.strictEqual(appRulesValid({ name: "Api", rules: validRule }), true);
        assert.strictEqual(appRulesValid({ name: "  Api  ", rules: validRule }), true);
        assert.strictEqual(appRulesValid({ name: "a".repeat(100), rules: validRule }), true);
        assert.strictEqual(appRulesValid({ name: "a".repeat(101), rules: validRule }), false);
        assert.strictEqual(appRulesValid({ name: "   ", rules: validRule }), false);
        assert.strictEqual(appRulesValid({ name: "", rules: validRule }), false);
        assert.strictEqual(appRulesValid({ name: "Api", rules: [] }), false);
        assert.strictEqual(appRulesValid({ name: "Api", rules: [ { type: "unit", pattern: " " } ] }), false);
        assert.strictEqual(appRulesValid(null), false);
    });

    test("canSaveProject requires name and allows empty rules only when all apps are valid", () => {
        const validRule = [ { type: "unit", pattern: "fynix-*" } ];
        const validApp = { name: "Api", rules: [ { type: "unit", pattern: "fynix-api.service" } ] };
        const invalidApp = { name: " ", rules: [ { type: "unit", pattern: "fynix-api.service" } ] };

        assert.strictEqual(canSaveProject({ name: "", rules: validRule, apps: [] }), false);
        assert.strictEqual(canSaveProject({ name: "   ", rules: validRule, apps: [] }), false);
        assert.strictEqual(canSaveProject({ name: "Fynix", rules: [], apps: [] }), false);
        assert.strictEqual(canSaveProject({ name: "Fynix", rules: validRule, apps: [] }), true);
        assert.strictEqual(canSaveProject({ name: "Fynix", rules: validRule }), true);
        assert.strictEqual(canSaveProject({ name: "Fynix", rules: [], apps: [ validApp ] }), true);
        assert.strictEqual(canSaveProject({ name: "Fynix", rules: validRule, apps: [ validApp ] }), true);
        assert.strictEqual(canSaveProject({ name: "Fynix", rules: [ { type: "unit", pattern: "" } ], apps: [ validApp ] }), false);
        assert.strictEqual(canSaveProject({ name: "Fynix", rules: [], apps: [ invalidApp ] }), false);
        assert.strictEqual(canSaveProject({ name: "Fynix", rules: validRule, apps: [ validApp, invalidApp ] }), false);
    });

    test("looksLikeAppUrl allows empty and https without credentials up to 200 chars", () => {
        assert.strictEqual(looksLikeAppUrl(""), true);
        assert.strictEqual(looksLikeAppUrl("   "), true);
        assert.strictEqual(looksLikeAppUrl(null), true);
        assert.strictEqual(looksLikeAppUrl(undefined), true);
        assert.strictEqual(looksLikeAppUrl("https://api.fynix.digital"), true);
        assert.strictEqual(looksLikeAppUrl("https://example.com/@profile/app"), true);
        assert.strictEqual(looksLikeAppUrl("http://api.fynix.digital"), false);
        assert.strictEqual(looksLikeAppUrl("javascript:alert(1)"), false);
        assert.strictEqual(looksLikeAppUrl("https://user:pass@example.com"), false);
        assert.strictEqual(looksLikeAppUrl("https://user@example.com"), false);
        assert.strictEqual(looksLikeAppUrl("https://:pass@example.com"), false);
        assert.strictEqual(looksLikeAppUrl("not a url"), false);
        assert.strictEqual(looksLikeAppUrl(123), false);
        const exact200 = `https://example.com/${"a".repeat(200 - "https://example.com/".length)}`;
        assert.strictEqual(exact200.length, 200);
        assert.strictEqual(looksLikeAppUrl(exact200), true);
        assert.strictEqual(looksLikeAppUrl(`${exact200}b`), false);
    });

    test("moveItem returns a new clamped array without mutating the input", () => {
        const input = [ "a", "b", "c" ];
        const movedDown = moveItem(input, 0, 1);
        assert.deepStrictEqual(movedDown, [ "b", "a", "c" ]);
        assert.notStrictEqual(movedDown, input);
        assert.deepStrictEqual(input, [ "a", "b", "c" ]);

        const movedUp = moveItem(input, 2, -1);
        assert.deepStrictEqual(movedUp, [ "a", "c", "b" ]);
        assert.notStrictEqual(movedUp, input);

        const clampedStart = moveItem(input, 0, -1);
        assert.deepStrictEqual(clampedStart, [ "a", "b", "c" ]);
        assert.notStrictEqual(clampedStart, input);

        const clampedEnd = moveItem(input, 2, 5);
        assert.deepStrictEqual(clampedEnd, [ "a", "b", "c" ]);
        assert.notStrictEqual(clampedEnd, input);

        const movedFar = moveItem(input, 0, 10);
        assert.deepStrictEqual(movedFar, [ "b", "c", "a" ]);
        assert.deepStrictEqual(moveItem(input, 2, -10), [ "c", "a", "b" ]);
        assert.deepStrictEqual(moveItem(null, 0, 1), []);
    });
});
