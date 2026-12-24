const { R } = require("redbean-node");
const { requireServer } = require("./servers");
const { assignApps, matchRule, suggest, validateRules, workloadKey } = require("./matching");
const { deriveProjectStatus, combineProjectWithAppsStatus } = require("./status");
const { isServerSilent, parseSqlDateTime } = require("./time");
const { LATEST_AGENT_VERSION } = require("./agent-version");
const { iconConfig } = require("./icon");
const { serverShares } = require("./shares");
const { appScope, appIdFromScope, isAppScope } = require("./scope");

const RANGES = {
    "1h": 3600,
    "6h": 21600,
    "24h": 86400,
    "7d": 604800,
    "30d": 2592000,
    "1y": 31536000,
};

// The text of "serversQuietHint" in src/lang/en.json names this number.
const HOT_PROJECT_MIN_PERCENT = 10;

const SPARK_BUCKETS = 48;
const SPARK_BUCKET_SEC = 1800; // 24h / 48 = 30m

/**
 * Parse a JSON column safely.
 * @param {?string} raw JSON string
 * @param {any} fallback Default value
 * @returns {any} Parsed value
 */
function parseJson(raw, fallback) {
    if (!raw) {
        return fallback;
    }
    try {
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

/**
 * Pick storage resolution for a range key.
 * @param {string} range Range string ("1h"|"6h"|"24h"|"7d"|"30d"|"1y")
 * @returns {0|1|2} Metric resolution (0 raw, 1 five-minute, 2 hourly)
 * @throws {Error} When range is unknown
 */
function pickResolution(range = "24h") {
    if (!(range in RANGES)) {
        throw new Error("Invalid range");
    }
    if (range === "1h" || range === "6h" || range === "24h") {
        return 0;
    }
    if (range === "7d" || range === "30d") {
        return 1;
    }
    return 2;
}

/**
 * Compute server status string from last_seen.
 * @param {object} serverRow Raw server row
 * @param {number} nowSec Current unix seconds
 * @returns {"up"|"down"|"unknown"} Server status
 */
function serverStatus(serverRow, nowSec) {
    const seen = parseSqlDateTime(serverRow.last_seen);
    if (seen === null) {
        return "unknown";
    }
    return isServerSilent(serverRow.last_seen, nowSec) ? "down" : "up";
}

/**
 * Compute a clamped 0..100 percentage, or null when denominator is invalid.
 * @param {?number} numerator Numerator value
 * @param {?number} denominator Denominator value
 * @returns {?number} Rounded percentage (one decimal) or null
 */
function toPercent(numerator, denominator) {
    if (numerator === null || numerator === undefined || !denominator || denominator <= 0) {
        return null;
    }
    const pct = Math.min(100, Math.max(0, (Number(numerator) / Number(denominator)) * 100));
    return Math.round(pct * 10) / 10;
}

/**
 * Aggregate metric rows over the last 24h into 48 buckets.
 * @param {object[]} rows Metric rows sorted or unsorted
 * @param {number} start24h Start timestamp (nowSec - 86400)
 * @param {(row: object) => ?number} extract Value extractor
 * @returns {number[]} Array of 48 numbers
 */
function buildSpark48(rows, start24h, extract) {
    const sums = new Array(SPARK_BUCKETS).fill(0);
    const counts = new Array(SPARK_BUCKETS).fill(0);
    for (const row of rows) {
        const idx = Math.floor((row.ts - start24h) / SPARK_BUCKET_SEC);
        if (idx < 0 || idx >= SPARK_BUCKETS) {
            continue;
        }
        const val = extract(row);
        if (val === null || val === undefined) {
            continue;
        }
        sums[idx] += Number(val);
        counts[idx] += 1;
    }
    return sums.map((sum, i) => (counts[i] > 0 ? Math.round((sum / counts[i]) * 10) / 10 : 0));
}

/**
 * Load all projects for a server along with derived status, matched workloads, and registry state.
 * @param {object} serverRow Raw server row
 * @param {number} nowSec Current unix seconds
 * @returns {Promise<{allProjects: object[], snapshot: object[], registry: object[], derivedMap: Map<number, object>}>} Derived state
 */
async function loadServerProjectsState(serverRow, nowSec) {
    const rawProjects = await R.knex("server_project as sp")
        .leftJoin("error_project as ep", "sp.error_project_id", "ep.id")
        .where("sp.server_id", serverRow.id)
        .orderBy("sp.priority", "asc")
        .orderBy("sp.id", "asc")
        .select("sp.*", "ep.name as error_project_name");

    const rawApps = await R.knex("server_app")
        .where({ server_id: serverRow.id })
        .orderBy("priority", "asc")
        .orderBy("id", "asc");
    const appsByProject = new Map();
    for (const a of rawApps) {
        const appObj = {
            ...a,
            rules: parseJson(a.rules, []),
        };
        if (!appsByProject.has(a.project_id)) {
            appsByProject.set(a.project_id, []);
        }
        appsByProject.get(a.project_id).push(appObj);
    }

    const allProjects = rawProjects.map((p) => ({
        ...p,
        rules: parseJson(p.rules, []),
        apps: appsByProject.get(p.id) || [],
    }));

    const snapshot = parseJson(serverRow.snapshot, []);
    const snapAssign = assignApps(snapshot, allProjects);

    const registry = await R.knex("server_workload")
        .where({ server_id: serverRow.id, job: false })
        .select("kind", "name", "retired");
    const regAssign = assignApps(registry, allProjects);

    const recentEvents = await R.knex("server_event")
        .where({ server_id: serverRow.id })
        .andWhere("ts", ">=", nowSec - 600)
        .whereNotNull("project_id")
        .select("project_id", "app_id", "kind", "ts");

    const silent = isServerSilent(serverRow.last_seen, nowSec);
    const oomCutoff = Math.max(nowSec - 90, Number(serverRow.last_seq ?? 0) - 60);

    const derivedMap = new Map();
    for (const p of allProjects) {
        const matchedWorkloads = snapshot.filter((w) => snapAssign.get(workloadKey(w))?.projectId === p.id);
        const matched = matchedWorkloads.map((w) => ({ key: workloadKey(w), state: w.state }));

        const registered = [];
        let hasMatchedEver = matched.length > 0;
        const retiredSet = new Set();
        const regKeysByApp = new Map();
        const retiredByApp = new Set();
        for (const r of registry) {
            const k = workloadKey(r);
            const assigned = regAssign.get(k);
            if (!assigned || assigned.projectId !== p.id) {
                continue;
            }
            hasMatchedEver = true;
            if (r.retired) {
                retiredSet.add(k);
                if (assigned.appId !== null) {
                    retiredByApp.add(assigned.appId);
                }
            } else {
                registered.push(k);
                if (assigned.appId !== null) {
                    if (!regKeysByApp.has(assigned.appId)) {
                        regKeysByApp.set(assigned.appId, []);
                    }
                    regKeysByApp.get(assigned.appId).push(k);
                }
            }
        }

        let restartsLast10m = 0;
        let newOom = false;
        const appRestarts10m = new Map();
        const appNewOom = new Set();
        for (const ev of recentEvents) {
            if (ev.project_id !== p.id) {
                continue;
            }
            if (ev.kind === "restart") {
                restartsLast10m++;
                if (ev.app_id !== null && ev.app_id !== undefined) {
                    appRestarts10m.set(ev.app_id, (appRestarts10m.get(ev.app_id) ?? 0) + 1);
                }
            } else if (ev.kind === "oom" && ev.ts >= oomCutoff) {
                newOom = true;
                if (ev.app_id !== null && ev.app_id !== undefined) {
                    appNewOom.add(ev.app_id);
                }
            }
        }

        const appStates = [];
        for (const app of p.apps) {
            const appMatchedWorkloads = matchedWorkloads.filter(
                (w) => snapAssign.get(workloadKey(w))?.appId === app.id
            );
            const appMatched = appMatchedWorkloads.map((w) => ({ key: workloadKey(w), state: w.state }));
            const appReg = regKeysByApp.get(app.id) || [];
            const appDerived = deriveProjectStatus({
                matched: appMatched,
                registered: appReg,
                restartsLast10m: appRestarts10m.get(app.id) ?? 0,
                newOom: appNewOom.has(app.id),
                serverSilent: silent,
                hasMatchedEver: appMatched.length > 0 || appReg.length > 0 || retiredByApp.has(app.id),
            });
            appStates.push({
                app,
                derived: appDerived,
                matchedWorkloads: appMatchedWorkloads,
            });
        }

        const ownDerived = deriveProjectStatus({
            matched,
            registered,
            restartsLast10m,
            newOom,
            serverSilent: silent,
            hasMatchedEver,
        });
        const derived = combineProjectWithAppsStatus(
            ownDerived,
            appStates.map((s) => ({ id: s.app.id, name: s.app.name, ...s.derived })),
            silent
        );

        derivedMap.set(p.id, {
            derived,
            ownDerived,
            matchedWorkloads,
            registered,
            retiredSet,
            apps: appStates,
        });
    }

    return { allProjects, snapshot, snapAssign, registry, derivedMap };
}

/**
 * The 1-minute load as a share of the cores. Over 100 means work is waiting for a free core.
 * @param {?number} load1 1-minute load average
 * @param {?number} cpuCount Number of host CPUs
 * @returns {?number} Percent with one decimal, not capped at 100; null when either input is missing
 */
function loadPercent(load1, cpuCount) {
    if (load1 === null || load1 === undefined || !(cpuCount > 0)) {
        return null;
    }
    return Math.round(Math.max(0, Number(load1) / cpuCount) * 1000) / 10;
}

/**
 * Fetch the fleet overview for a user.
 * @param {string} userId Owner user ID
 * @param {number} nowSec Current unix seconds
 * @param {{kind?: string}} options `kind` is "all", "servers" or "runners"; anything else, including a non-object, is "all"
 * @returns {Promise<{servers: object[], totals: object}>} Fleet overview
 */
async function getFleet(userId, nowSec = Math.floor(Date.now() / 1000), options = {}) {
    const kind = options?.kind === "servers" || options?.kind === "runners" ? options.kind : "all";
    const allRows = await R.knex("server").where({ user_id: userId }).orderBy("name", "asc");
    const serverRows = allRows.filter(
        (s) => kind === "all" || (kind === "runners") === (s.runner_name !== null && s.runner_name !== undefined)
    );
    const start24h = nowSec - RANGES["24h"];

    const resultServers = [];
    let online = 0;
    let projectsDown = 0;
    let busiest = null;

    for (const s of serverRows) {
        const facts = parseJson(s.facts, null);
        const cpuCount = Number(facts?.cpu_count ?? 0);
        const status = serverStatus(s, nowSec);
        if (status === "up") {
            online++;
        }

        const latestHost = await R.knex("server_metric")
            .where({ server_id: s.id, scope: 0, res: 0 })
            .orderBy("ts", "desc")
            .first();

        const sparkRows = await R.knex("server_metric")
            .where({ server_id: s.id, scope: 0, res: 0 })
            .andWhere("ts", ">=", start24h)
            .orderBy("ts", "asc")
            .select("ts", "cpu", "mem", "mem_total");

        const memTotal = latestHost?.mem_total ?? facts?.mem_total ?? null;
        const cpuPercent = latestHost && cpuCount > 0 ? toPercent(latestHost.cpu, cpuCount * 1000) : null;
        const memPercent = latestHost && memTotal > 0 ? toPercent(latestHost.mem, memTotal) : null;
        const diskPercent =
            latestHost && latestHost.disk_total > 0 ? toPercent(latestHost.disk_used, latestHost.disk_total) : null;

        const cpuSpark = buildSpark48(sparkRows, start24h, (r) =>
            cpuCount > 0 ? toPercent(r.cpu, cpuCount * 1000) : 0
        );
        const memSpark = buildSpark48(sparkRows, start24h, (r) => {
            const mt = r.mem_total ?? facts?.mem_total ?? 0;
            return mt > 0 ? toPercent(r.mem, mt) : 0;
        });

        const { allProjects, derivedMap } = await loadServerProjectsState(s, nowSec);
        const projChips = [];
        for (const p of allProjects) {
            const { derived, apps: appStates } = derivedMap.get(p.id);
            if (derived.status === "down") {
                projectsDown++;
            }
            projChips.push({
                id: p.id,
                name: p.name,
                iconUrl: p.icon_url ?? null,
                status: derived.status,
                reason: derived.reason,
                appCount: appStates.length,
                appsNeedingAttention: appStates.filter((a) => a.derived.status !== "up").length,
            });

            if (cpuCount > 0) {
                const lastHour = await R.knex("server_metric")
                    .where({ server_id: s.id, scope: p.id, res: 0 })
                    .andWhere("ts", ">=", nowSec - RANGES["1h"])
                    .avg({ cpu: "cpu" })
                    .first();
                const pCpuPct = toPercent(lastHour?.cpu, cpuCount * 1000);
                if (pCpuPct !== null && (!busiest || pCpuPct > busiest.cpuPercent)) {
                    busiest = {
                        serverId: s.id,
                        serverName: s.name,
                        projectId: p.id,
                        projectName: p.name,
                        cpuPercent: pCpuPct,
                    };
                }
            }
        }

        resultServers.push({
            id: s.id,
            name: s.name,
            status,
            lastSeen: parseSqlDateTime(s.last_seen),
            agentVersion: s.agent_version || "",
            cpuPercent,
            memPercent,
            diskPercent,
            // A silent agent leaves an old sample, which must not read as the live load
            loadPercent: status === "down" ? null : loadPercent(latestHost?.load1, cpuCount),
            cpuSpark,
            memSpark,
            projects: projChips,
            runner: s.runner_name !== null && s.runner_name !== undefined,
        });
    }

    const isHot = busiest !== null && busiest.cpuPercent >= HOT_PROJECT_MIN_PERCENT;

    return {
        servers: resultServers,
        totals: {
            online,
            total: serverRows.length,
            projectsDown,
            hottest: isHot ? busiest : null,
            quiet: busiest !== null && !isHot,
        },
    };
}

/**
 * Fetch full details for a single server.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {number} nowSec Current unix seconds
 * @returns {Promise<object>} Server detail object matching UI contract
 */
async function getServerDetail(userId, serverId, nowSec = Math.floor(Date.now() / 1000)) {
    const row = await requireServer(userId, serverId);
    return {
        id: row.id,
        name: row.name,
        status: serverStatus(row, nowSec),
        lastSeen: parseSqlDateTime(row.last_seen),
        agentVersion: row.agent_version || "",
        latestAgentVersion: LATEST_AGENT_VERSION,
        monitorId: row.monitor_id ?? null,
        facts: parseJson(row.facts, null),
        software: parseJson(row.software, []),
        runnerName: row.runner_name ?? null,
        ciRunCount: Number((await R.knex("ci_run").where({ server_id: row.id }).count({ n: "*" }).first())?.n ?? 0),
    };
}

/**
 * Fetch a time series for one scope (0 host, -1 unassigned, or project id).
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {{scope: number, range: string}} opts Query options
 * @param {number} nowSec Current unix seconds
 * @returns {Promise<{resolution: 0|1|2, points: object[]}>} Series response
 * @throws {Error} When scope project does not belong to server
 */
async function getSeries(userId, serverId, { scope = 0, range = "24h" } = {}, nowSec = Math.floor(Date.now() / 1000)) {
    const server = await requireServer(userId, serverId);
    const resolution = pickResolution(range);
    const numScope = Number(scope);
    if (!Number.isInteger(numScope)) {
        throw new Error("Invalid scope");
    }
    if (numScope !== 0 && numScope !== -1 && numScope <= 0 && !isAppScope(numScope)) {
        throw new Error("Invalid scope");
    }
    if (numScope > 0) {
        const proj = await R.knex("server_project").where({ id: numScope, server_id: server.id }).first("id");
        if (!proj) {
            throw new Error("Project not found");
        }
    } else if (isAppScope(numScope)) {
        const appRow = await R.knex("server_app")
            .where({ id: appIdFromScope(numScope), server_id: server.id })
            .first("id");
        if (!appRow) {
            throw new Error("App not found");
        }
    }

    const cutoff = nowSec - RANGES[range];
    const rows = await R.knex("server_metric")
        .where({ server_id: server.id, scope: numScope, res: resolution })
        .andWhere("ts", ">=", cutoff)
        .orderBy("ts", "asc");

    return {
        resolution,
        points: rows.map((r) => ({
            ts: r.ts,
            cpu: r.cpu ?? null,
            mem: r.mem ?? null,
            memTotal: r.mem_total ?? null,
            ioRead: r.io_read ?? null,
            ioWrite: r.io_write ?? null,
            netRx: r.net_rx ?? null,
            netTx: r.net_tx ?? null,
            load1: r.load1 ?? null,
            diskUsed: r.disk_used ?? null,
            diskTotal: r.disk_total ?? null,
        })),
    };
}

/**
 * Index metric rows into per-scope timestamp->value maps and return sorted unique timestamps.
 * @param {object[]} rows Metric rows
 * @param {"cpu"|"mem"} metric Metric column
 * @returns {{timestamps: number[], byScope: Map<number, Map<number, number>>}} Indexed metric series
 */
function indexStackedRows(rows, metric) {
    const tsSet = new Set();
    const byScope = new Map();
    for (const r of rows) {
        tsSet.add(r.ts);
        if (!byScope.has(r.scope)) {
            byScope.set(r.scope, new Map());
        }
        byScope.get(r.scope).set(r.ts, Number(r[metric] ?? 0));
    }
    return {
        timestamps: Array.from(tsSet).sort((a, b) => a - b),
        byScope,
    };
}

/**
 * Resolve server capacity totals for stacked chart replies.
 * @param {object} server Server database row
 * @returns {Promise<{cpuMillicores: ?number, memBytes: ?number}>} Capacity totals
 */
async function readServerCapacity(server) {
    const facts = parseJson(server.facts, null);
    const latestHost = await R.knex("server_metric")
        .where({ server_id: server.id, scope: 0, res: 0 })
        .orderBy("ts", "desc")
        .first("mem_total");
    const cpuCount = Number(facts?.cpu_count ?? 0);
    const memTotal = Number(facts?.mem_total ?? latestHost?.mem_total ?? 0);
    return {
        cpuMillicores: cpuCount > 0 ? cpuCount * 1000 : null,
        memBytes: memTotal > 0 ? memTotal : null,
    };
}

/**
 * Fetch stacked per-project or per-app series (top 7 + Other + optional Unassigned) and host/project total line.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {{range?: string, metric?: "cpu"|"mem", by?: "project"|"app", projectId?: number}} opts Query options
 * @param {number} nowSec Current unix seconds
 * @returns {Promise<{resolution: 0|1|2, series: object[], host: object[], capacity: object}>} Stacked series response
 * @throws {Error} When metric, mode, or project is invalid
 */
async function getStacked(
    userId,
    serverId,
    { range = "24h", metric = "cpu", by = "project", projectId = null } = {},
    nowSec = Math.floor(Date.now() / 1000)
) {
    if (metric !== "cpu" && metric !== "mem") {
        throw new Error("Invalid metric");
    }
    if (by !== "project" && by !== "app") {
        throw new Error("Invalid stacked mode");
    }
    const server = await requireServer(userId, serverId);
    const resolution = pickResolution(range);
    const cutoff = nowSec - RANGES[range];
    const capacity = await readServerCapacity(server);

    if (by === "app") {
        const pid = Number(projectId) || 0;
        const project = await R.knex("server_project")
            .where({ id: pid, server_id: server.id })
            .first("id", "name");
        if (!project) {
            throw new Error("Project not found");
        }
        const appRows = await R.knex("server_app")
            .where({ server_id: server.id, project_id: project.id })
            .select("id", "name");
        const appNameById = new Map(appRows.map((a) => [a.id, a.name]));
        const allowedScopes = [project.id, ...appRows.map((a) => appScope(a.id))];

        const rows = await R.knex("server_metric")
            .where({ server_id: server.id, res: resolution })
            .whereIn("scope", allowedScopes)
            .andWhere("ts", ">=", cutoff)
            .orderBy("ts", "asc")
            .select("scope", "ts", metric);

        const { timestamps, byScope } = indexStackedRows(rows, metric);
        const projMap = byScope.get(project.id) ?? new Map();
        const host = timestamps.map((ts) => ({ ts, value: projMap.get(ts) ?? 0 }));

        const appEntries = [];
        for (const [scopeId, pointsMap] of byScope.entries()) {
            if (!isAppScope(scopeId)) {
                continue;
            }
            const id = appIdFromScope(scopeId);
            let area = 0;
            for (const val of pointsMap.values()) {
                area += val;
            }
            appEntries.push({
                scope: scopeId,
                appId: id,
                name: appNameById.get(id) || `App #${id}`,
                area,
                pointsMap,
            });
        }
        appEntries.sort((a, b) => (b.area !== a.area ? b.area - a.area : a.appId - b.appId));

        const top7 = appEntries.slice(0, 7);
        const rest = appEntries.slice(7);
        const series = top7.map((entry) => ({
            scope: entry.scope,
            name: entry.name,
            iconUrl: null,
            points: timestamps.map((ts) => ({ ts, value: entry.pointsMap.get(ts) ?? 0 })),
        }));

        const otherPoints = timestamps.map((ts) => {
            const projVal = projMap.get(ts) ?? 0;
            let shown = 0;
            for (const entry of top7) {
                shown += entry.pointsMap.get(ts) ?? 0;
            }
            return { ts, value: Math.max(0, projVal - shown) };
        });
        if (rest.length > 0 || otherPoints.some((p) => p.value > 0)) {
            series.push({
                scope: -2,
                name: "Other",
                iconUrl: null,
                points: otherPoints,
            });
        }

        return { resolution, series, host, capacity };
    }

    const projectRows = await R.knex("server_project").where({ server_id: server.id }).select("id", "name", "icon_url");
    const nameById = new Map(projectRows.map((p) => [p.id, p.name]));
    const iconById = new Map(projectRows.map((p) => [p.id, p.icon_url ?? null]));

    const rows = await R.knex("server_metric")
        .where({ server_id: server.id, res: resolution })
        .andWhere("ts", ">=", cutoff)
        .andWhere((qb) => qb.where("scope", ">=", 0).orWhere("scope", -1))
        .orderBy("ts", "asc")
        .select("scope", "ts", metric);

    const { timestamps, byScope } = indexStackedRows(rows, metric);
    const hostMap = byScope.get(0) ?? new Map();
    const host = timestamps.map((ts) => ({ ts, value: hostMap.get(ts) ?? 0 }));

    const projectEntries = [];
    for (const [scopeId, pointsMap] of byScope.entries()) {
        if (scopeId <= 0) {
            continue;
        }
        let area = 0;
        for (const val of pointsMap.values()) {
            area += val;
        }
        projectEntries.push({
            scope: scopeId,
            name: nameById.get(scopeId) || `Project #${scopeId}`,
            area,
            pointsMap,
        });
    }
    projectEntries.sort((a, b) => (b.area !== a.area ? b.area - a.area : a.scope - b.scope));

    const top7 = projectEntries.slice(0, 7);
    const rest = projectEntries.slice(7);

    const series = top7.map((entry) => ({
        scope: entry.scope,
        name: entry.name,
        iconUrl: iconById.get(entry.scope) ?? null,
        points: timestamps.map((ts) => ({ ts, value: entry.pointsMap.get(ts) ?? 0 })),
    }));

    if (rest.length > 0) {
        series.push({
            scope: -2,
            name: "Other",
            iconUrl: null,
            points: timestamps.map((ts) => {
                let value = 0;
                for (const entry of rest) {
                    value += entry.pointsMap.get(ts) ?? 0;
                }
                return { ts, value };
            }),
        });
    }

    const unassignedMap = byScope.get(-1) ?? new Map();
    series.push({
        scope: -1,
        name: "Unassigned",
        iconUrl: null,
        points: timestamps.map((ts) => ({ ts, value: unassignedMap.get(ts) ?? 0 })),
    });

    return {
        resolution,
        series,
        host,
        capacity,
    };
}

/**
 * Format app summaries and computed Other remainder for a project.
 * @param {object} params Summary inputs
 * @param {object[]} params.appStates Derived app states for this project
 * @param {object[]} params.matchedWorkloads Snapshot workloads matched to this project
 * @param {number} params.projCpu Project latest CPU in millicores
 * @param {number} params.projMem Project latest memory in bytes
 * @param {number} params.start24h 24h window start unix seconds
 * @param {Map<number, object[]>} params.byScopeRows 24h metric rows keyed by scope
 * @param {(scope: number) => Promise<?object>} params.latestOf Latest raw metric row lookup
 * @param {Map<number, {restarts: number, oom: number}>} params.appCounts24h 24h event counts keyed by app ID
 * @param {number} params.cpuCount Host CPU count
 * @param {number} params.memTotal Host total memory bytes
 * @param {number} params.hostCpu Latest host CPU millicores
 * @param {number} params.hostMem Latest host memory bytes in use
 * @returns {Promise<{apps: object[], other: ?object}>} Apps array and nullable Other object
 */
async function buildProjectAppsAndOther({
    appStates,
    matchedWorkloads,
    projCpu,
    projMem,
    start24h,
    byScopeRows,
    latestOf,
    appCounts24h,
    cpuCount,
    memTotal,
    hostCpu,
    hostMem,
}) {
    if (!appStates || appStates.length === 0) {
        return { apps: [], other: null };
    }

    const apps = [];
    let sumAppsCpu = 0;
    let sumAppsMem = 0;
    let sumAppsWorkloads = 0;

    for (const state of appStates) {
        const { app, derived, matchedWorkloads: appMatched } = state;
        const scope = appScope(app.id);
        const latest = await latestOf(scope);
        const cpu = Number(latest?.cpu ?? 0);
        const mem = Number(latest?.mem ?? 0);
        sumAppsCpu += cpu;
        sumAppsMem += mem;
        sumAppsWorkloads += appMatched.length;
        const evCounts = appCounts24h.get(app.id) ?? { restarts: 0, oom: 0 };

        apps.push({
            id: app.id,
            name: app.name,
            url: app.url ?? null,
            priority: Number(app.priority ?? 0),
            status: derived.status,
            reason: derived.reason,
            rules: app.rules,
            cpu,
            mem,
            ...serverShares({ cpu, mem, cpuCount, memTotal, hostCpu, hostMem }),
            spark: buildSpark48(byScopeRows.get(scope) || [], start24h, (r) => r.cpu),
            restarts24h: evCounts.restarts,
            oom24h: evCounts.oom,
            workloadCount: appMatched.length,
            instanceCount: appMatched.length,
        });
    }

    const otherCpu = Math.max(0, projCpu - sumAppsCpu);
    const otherMem = Math.max(0, projMem - sumAppsMem);
    const otherShares = serverShares({ cpu: otherCpu, mem: otherMem, cpuCount, memTotal, hostCpu, hostMem });
    const other = {
        cpu: otherCpu,
        mem: otherMem,
        cpuServerPct: otherShares.cpuServerPct,
        memServerPct: otherShares.memServerPct,
        workloadCount: Math.max(0, matchedWorkloads.length - sumAppsWorkloads),
    };

    return { apps, other };
}

/**
 * Fetch projects tab summary for a server.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {number} nowSec Current unix seconds
 * @returns {Promise<{projects: object[], unassigned: object, hostCpu: number, hostCpuCount: number}>} Projects summary
 */
async function getServerProjects(userId, serverId, nowSec = Math.floor(Date.now() / 1000)) {
    const serverRow = await requireServer(userId, serverId);
    const facts = parseJson(serverRow.facts, null);
    const start24h = nowSec - RANGES["24h"];

    const { allProjects, snapshot, snapAssign, derivedMap } = await loadServerProjectsState(serverRow, nowSec);

    const metricRows24h = await R.knex("server_metric")
        .where({ server_id: serverRow.id, res: 0 })
        .andWhere("ts", ">=", start24h)
        .orderBy("ts", "asc")
        .select("scope", "ts", "cpu", "mem");

    const byScopeRows = new Map();
    for (const row of metricRows24h) {
        if (!byScopeRows.has(row.scope)) {
            byScopeRows.set(row.scope, []);
        }
        byScopeRows.get(row.scope).push(row);
    }

    const eventRows24h = await R.knex("server_event")
        .where({ server_id: serverRow.id })
        .andWhere("ts", ">=", start24h)
        .whereIn("kind", ["restart", "oom"])
        .whereNotNull("project_id")
        .select("project_id", "app_id", "kind");

    const counts24h = new Map();
    const appCounts24h = new Map();
    for (const ev of eventRows24h) {
        if (!counts24h.has(ev.project_id)) {
            counts24h.set(ev.project_id, { restarts: 0, oom: 0 });
        }
        const entry = counts24h.get(ev.project_id);
        if (ev.kind === "restart") {
            entry.restarts++;
        } else {
            entry.oom++;
        }
        if (ev.app_id !== null && ev.app_id !== undefined) {
            if (!appCounts24h.has(ev.app_id)) {
                appCounts24h.set(ev.app_id, { restarts: 0, oom: 0 });
            }
            const appEntry = appCounts24h.get(ev.app_id);
            if (ev.kind === "restart") {
                appEntry.restarts++;
            } else {
                appEntry.oom++;
            }
        }
    }

    const latestOf = async (scope) => {
        const list = byScopeRows.get(scope);
        if (list && list.length > 0) {
            return list[list.length - 1];
        }
        return (
            (await R.knex("server_metric")
                .where({ server_id: serverRow.id, scope, res: 0 })
                .orderBy("ts", "desc")
                .first("cpu", "mem", "mem_total")) ?? null
        );
    };

    const unassignedLatest = await latestOf(-1);
    const unassignedCount = snapshot.filter((w) => (snapAssign.get(workloadKey(w))?.projectId ?? null) === null).length;
    const hostLatest = await latestOf(0);
    const hostCpu = Number(hostLatest?.cpu ?? 0);
    const hostMem = Number(hostLatest?.mem ?? 0);
    const hostCpuCount = Number(facts?.cpu_count ?? 0);
    const hostMemTotal = Number(facts?.mem_total ?? hostLatest?.mem_total ?? 0);

    const projectSummaries = [];
    for (const p of allProjects) {
        const { derived, matchedWorkloads, apps: appStates } = derivedMap.get(p.id);
        const latest = await latestOf(p.id);
        const evCounts = counts24h.get(p.id) ?? { restarts: 0, oom: 0 };
        const cpu = Number(latest?.cpu ?? 0);
        const mem = Number(latest?.mem ?? 0);
        const { apps, other } = await buildProjectAppsAndOther({
            appStates,
            matchedWorkloads,
            projCpu: cpu,
            projMem: mem,
            start24h,
            byScopeRows,
            latestOf,
            appCounts24h,
            cpuCount: hostCpuCount,
            memTotal: hostMemTotal,
            hostCpu,
            hostMem,
        });
        projectSummaries.push({
            id: p.id,
            name: p.name,
            iconUrl: p.icon_url ?? null,
            priority: Number(p.priority ?? 0),
            status: derived.status,
            reason: derived.reason,
            rules: p.rules,
            monitorId: p.monitor_id ?? null,
            errorProjectId: p.error_project_id ?? null,
            errorProjectName: p.error_project_name ?? null,
            cpu,
            mem,
            ...serverShares({ cpu, mem, cpuCount: hostCpuCount, memTotal: hostMemTotal, hostCpu, hostMem }),
            appCount: apps.length,
            apps,
            other,
            spark: buildSpark48(byScopeRows.get(p.id) || [], start24h, (r) => r.cpu),
            restarts24h: evCounts.restarts,
            oom24h: evCounts.oom,
        });
    }

    const unassignedCpu = Number(unassignedLatest?.cpu ?? 0);
    const unassignedMem = Number(unassignedLatest?.mem ?? 0);

    return {
        projects: projectSummaries,
        iconBaseUrl: iconConfig().baseUrl,
        unassigned: {
            cpu: unassignedCpu,
            mem: unassignedMem,
            ...serverShares({
                cpu: unassignedCpu,
                mem: unassignedMem,
                cpuCount: hostCpuCount,
                memTotal: hostMemTotal,
                hostCpu,
                hostMem,
            }),
            spark: buildSpark48(byScopeRows.get(-1) || [], start24h, (r) => r.cpu),
            workloadCount: unassignedCount,
        },
        hostCpu,
        hostMem,
        hostCpuCount,
        hostMemTotal,
    };
}

/**
 * Fetch project detail status, event timeline, and workloads table.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {number} projectId Project ID
 * @param {number} nowSec Current unix seconds
 * @returns {Promise<{project: object, events: object[], workloads: object[]}>} Project events response
 * @throws {Error} When project is not found on the server
 */
async function getServerProjectEvents(userId, serverId, projectId, nowSec = Math.floor(Date.now() / 1000)) {
    const serverRow = await requireServer(userId, serverId);
    const pid = Number(projectId) || 0;
    const { allProjects, registry, snapAssign, derivedMap } = await loadServerProjectsState(serverRow, nowSec);
    const project = allProjects.find((p) => p.id === pid);
    if (!project) {
        throw new Error("Project not found");
    }

    const { derived, matchedWorkloads, retiredSet, apps: appStates } = derivedMap.get(project.id);

    const eventRows = await R.knex("server_event")
        .where({ server_id: serverRow.id, project_id: project.id })
        .orderBy("ts", "desc")
        .orderBy("id", "desc")
        .limit(200)
        .select("id", "ts", "kind", "detail", "app_id");

    const latestStatusEvent = eventRows.find((e) => e.kind === "status" && (e.app_id === null || e.app_id === undefined))
        || eventRows.find((e) => e.kind === "status");
    const since = latestStatusEvent ? latestStatusEvent.ts : parseSqlDateTime(project.created_date) ?? nowSec;
    const events = eventRows.map((e) => ({
        id: e.id,
        ts: e.ts,
        kind: e.kind,
        detail: e.detail,
        appId: e.app_id ?? null,
    }));

    const facts = parseJson(serverRow.facts, null);
    const hostLatest = await R.knex("server_metric")
        .where({ server_id: serverRow.id, scope: 0, res: 0 })
        .orderBy("ts", "desc")
        .first("cpu", "mem", "mem_total");
    const projLatest = await R.knex("server_metric")
        .where({ server_id: serverRow.id, scope: project.id, res: 0 })
        .orderBy("ts", "desc")
        .first("cpu", "mem");
    const cpuCount = Number(facts?.cpu_count ?? 0);
    const memTotal = Number(facts?.mem_total ?? hostLatest?.mem_total ?? 0);
    const hostCpu = Number(hostLatest?.cpu ?? 0);
    const hostMem = Number(hostLatest?.mem ?? 0);
    const projCpu = Number(projLatest?.cpu ?? 0);
    const projMem = Number(projLatest?.mem ?? 0);

    const start24h = nowSec - RANGES["24h"];
    const scopesToLoad = [project.id, ...project.apps.map((a) => appScope(a.id))];
    const projMetricRows24h = await R.knex("server_metric")
        .where({ server_id: serverRow.id, res: 0 })
        .whereIn("scope", scopesToLoad)
        .andWhere("ts", ">=", start24h)
        .orderBy("ts", "asc")
        .select("scope", "ts", "cpu", "mem");
    const byScopeRows = new Map();
    for (const row of projMetricRows24h) {
        if (!byScopeRows.has(row.scope)) {
            byScopeRows.set(row.scope, []);
        }
        byScopeRows.get(row.scope).push(row);
    }

    const appEventRows24h = await R.knex("server_event")
        .where({ server_id: serverRow.id, project_id: project.id })
        .andWhere("ts", ">=", start24h)
        .whereIn("kind", ["restart", "oom"])
        .whereNotNull("app_id")
        .select("app_id", "kind");
    const appCounts24h = new Map();
    for (const ev of appEventRows24h) {
        if (!appCounts24h.has(ev.app_id)) {
            appCounts24h.set(ev.app_id, { restarts: 0, oom: 0 });
        }
        const entry = appCounts24h.get(ev.app_id);
        if (ev.kind === "restart") {
            entry.restarts++;
        } else {
            entry.oom++;
        }
    }

    const latestOf = async (scope) => {
        const list = byScopeRows.get(scope);
        if (list && list.length > 0) {
            return list[list.length - 1];
        }
        return (
            (await R.knex("server_metric")
                .where({ server_id: serverRow.id, scope, res: 0 })
                .orderBy("ts", "desc")
                .first("cpu", "mem")) ?? null
        );
    };

    const { apps, other } = await buildProjectAppsAndOther({
        appStates,
        matchedWorkloads,
        projCpu,
        projMem,
        start24h,
        byScopeRows,
        latestOf,
        appCounts24h,
        cpuCount,
        memTotal,
        hostCpu,
        hostMem,
    });

    const liveByKey = new Map();
    const workloads = matchedWorkloads.map((w) => {
        const key = workloadKey(w);
        liveByKey.set(key, true);
        const cpu = Number(w.cpu_millicores ?? 0);
        const mem = Number(w.mem_bytes ?? 0);
        const pct = serverShares({ cpu, mem, cpuCount, memTotal, hostCpu, hostMem });
        return {
            key,
            kind: w.kind,
            name: w.name,
            user: w.user || "",
            state: w.state,
            cpu,
            mem,
            cpuServerPct: pct.cpuServerPct,
            memServerPct: pct.memServerPct,
            required: !retiredSet.has(key),
            appId: snapAssign.get(key)?.appId ?? null,
        };
    });

    // Include missing required registry workloads so the user can see or retire them
    const regAssign = assignApps(registry, allProjects);
    for (const r of registry) {
        const key = workloadKey(r);
        const regAssigned = regAssign.get(key);
        if (regAssigned?.projectId === project.id && !liveByKey.has(key) && !r.retired) {
            workloads.push({
                key,
                kind: r.kind,
                name: r.name,
                user: "",
                state: "stopped",
                cpu: 0,
                mem: 0,
                cpuServerPct: cpuCount > 0 ? 0 : null,
                memServerPct: memTotal > 0 ? 0 : null,
                required: true,
                appId: regAssigned.appId ?? null,
            });
        }
    }

    return {
        project: {
            id: project.id,
            name: project.name,
            iconUrl: project.icon_url ?? null,
            status: derived.status,
            reason: derived.reason,
            since,
            monitorId: project.monitor_id ?? null,
            errorProjectId: project.error_project_id ?? null,
            errorProjectName: project.error_project_name ?? null,
            rules: project.rules,
            ...serverShares({
                cpu: projCpu,
                mem: projMem,
                cpuCount,
                memTotal,
                hostCpu,
                hostMem,
            }),
        },
        apps,
        other,
        events,
        workloads,
    };
}

/**
 * Suggest candidate projects from unassigned workloads in the latest snapshot.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @returns {Promise<{suggestions: object[]}>} Suggestions response
 */
async function suggestServerProjects(userId, serverId) {
    const serverRow = await requireServer(userId, serverId);
    const snapshot = parseJson(serverRow.snapshot, []);
    const rawProjects = await R.knex("server_project")
        .where({ server_id: serverRow.id })
        .orderBy("priority", "asc")
        .orderBy("id", "asc");
    const rawApps = await R.knex("server_app")
        .where({ server_id: serverRow.id })
        .orderBy("priority", "asc")
        .orderBy("id", "asc");
    const appsByProject = new Map();
    for (const a of rawApps) {
        if (!appsByProject.has(a.project_id)) {
            appsByProject.set(a.project_id, []);
        }
        appsByProject.get(a.project_id).push({
            ...a,
            rules: parseJson(a.rules, []),
        });
    }
    const existing = rawProjects.map((p) => ({
        ...p,
        rules: parseJson(p.rules, []),
        apps: appsByProject.get(p.id) || [],
    }));
    return {
        suggestions: suggest(snapshot, existing),
    };
}

/**
 * Preview which current snapshot workloads match a candidate rule set without saving.
 * @param {string} userId Owner user ID
 * @param {number} serverId Server ID
 * @param {object[]} rules Candidate rules
 * @returns {Promise<{count: number, names: string[]}>} Match preview
 */
async function previewServerRules(userId, serverId, rules) {
    const serverRow = await requireServer(userId, serverId);
    if (!Array.isArray(rules) || rules.length === 0) {
        return { count: 0, names: [] };
    }
    const valid = validateRules(rules);
    const snapshot = parseJson(serverRow.snapshot, []);
    const matched = snapshot.filter((w) => valid.some((r) => matchRule(r, w)));
    return {
        count: matched.length,
        names: matched.slice(0, 50).map((w) => w.name),
    };
}

module.exports = {
    RANGES,
    pickResolution,
    getFleet,
    loadPercent,
    getServerDetail,
    getSeries,
    getStacked,
    getServerProjects,
    getServerProjectEvents,
    suggestServerProjects,
    previewServerRules,
};
