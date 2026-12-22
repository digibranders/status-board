const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { toSqlDateTime } = require("../mobile/time");
const { assignApps, workloadKey } = require("./matching");
const { deriveProjectStatus, combineProjectWithAppsStatus } = require("./status");
const { appScope } = require("./scope");
const { syncFindings } = require("./posture");

const MAX_QUEUED = 200;
const MAX_QUEUED_PER_SERVER = 100;
const WORKLOAD_UPSERT_CHUNK = 50;

/**
 * Parse a JSON text column safely.
 * @param {?string} raw JSON string
 * @param {any} fallback Fallback value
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
 * Sum resource metrics across a list of workloads.
 * @param {object[]} list Workloads in one scope
 * @returns {object} Aggregated cpu, mem, io, and nullable net metrics
 */
function sumWorkloads(list) {
    let cpu = 0;
    let mem = 0;
    let ioRead = 0;
    let ioWrite = 0;
    let netRx = 0;
    let netTx = 0;
    let hasNetRx = false;
    let hasNetTx = false;

    for (const w of list) {
        cpu += w.cpu_millicores || 0;
        mem += w.mem_bytes || 0;
        ioRead += w.io_read_bps || 0;
        ioWrite += w.io_write_bps || 0;
        if (w.net_rx_bps !== null && w.net_rx_bps !== undefined) {
            netRx += w.net_rx_bps;
            hasNetRx = true;
        }
        if (w.net_tx_bps !== null && w.net_tx_bps !== undefined) {
            netTx += w.net_tx_bps;
            hasNetTx = true;
        }
    }

    return {
        cpu: Math.round(cpu),
        mem: Math.round(mem),
        io_read: Math.round(ioRead),
        io_write: Math.round(ioWrite),
        net_rx: hasNetRx ? Math.round(netRx) : null,
        net_tx: hasNetTx ? Math.round(netTx) : null,
    };
}

/**
 * Sum mounted disk usage from host.disk array.
 * @param {object[]} disks Disk entries
 * @returns {{used: ?number, total: ?number}} Totals or nulls when absent
 */
function sumDisks(disks) {
    if (!Array.isArray(disks) || disks.length === 0) {
        return { used: null, total: null };
    }
    let used = 0;
    let total = 0;
    for (const d of disks) {
        used += d.used || 0;
        total += d.total || 0;
    }
    return { used, total };
}

// Clocks are corrected by a few seconds now and then, which moves the computed start
const BOOT_TOLERANCE_SEC = 120;

/**
 * What changed on a server between two reports, for the timeline and the charts.
 * @param {?object} before Facts and software of the last report
 * @param {object} after Facts and software of this one
 * @param {number} ts Time of this report, seconds
 * @returns {{ts: number, kind: string, detail: string}[]} Reboots and upgrades
 */
function changesBetween(before, after, ts) {
    const changes = [];
    const booted = after.facts?.booted_at;
    if (booted && before.facts?.booted_at && booted - before.facts.booted_at > BOOT_TOLERANCE_SEC) {
        changes.push({ ts: booted, kind: "reboot", detail: "The server restarted" });
    }
    const versions = [];
    for (const [name, field] of [["Linux", "kernel"], ["", "os"]]) {
        const [old, now] = [before.facts?.[field], after.facts?.[field]];
        if (old && now && old !== now) {
            versions.push(`${name} ${old} to ${now}`.trim());
        }
    }
    const old = new Map((before.software ?? []).filter((s) => s.source === "binary").map((s) => [s.name, s.version]));
    for (const { name, version, source } of after.software ?? []) {
        if (source === "binary" && old.get(name) && old.get(name) !== version) {
            versions.push(`${name} ${old.get(name)} to ${version}`);
        }
    }
    if (versions.length > 0) {
        changes.push({ ts, kind: "upgrade", detail: versions.join(", ").slice(0, 300) });
    }
    return changes;
}

/**
 * Create a single-flight ingest queue for agent metric batches.
 * @param {object} options Ingest options
 * @param {(userId: string, serverId: number, isRunner: boolean) => void} options.onChange Called after storing new data
 * @returns {{accept: (serverRow: object, parsed: object) => boolean, drain: () => Promise<void>}} Queue handle
 */
function createServerIngest({ onChange = () => undefined } = {}) {
    let tail = Promise.resolve();
    let queued = 0;
    const perServer = new Map();

    /**
     * Persist one validated payload for a server.
     * @param {number} serverId Server ID
     * @param {object} parsed Validated payload from parsePayload
     * @returns {Promise<void>}
     */
    async function process(serverId, parsed) {
        const server = await R.knex("server").where({ id: serverId }).first();
        if (!server) {
            return;
        }

        const rawProjects = await R.knex("server_project")
            .where({ server_id: serverId })
            .orderBy("priority", "asc")
            .orderBy("id", "asc");
        const rawApps = await R.knex("server_app")
            .where({ server_id: serverId })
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

        const projects = rawProjects.map((p) => ({
            ...p,
            rules: parseJson(p.rules, []),
            apps: appsByProject.get(p.id) || [],
        }));

        const prevSnapshot = parseJson(server.snapshot, []);
        const prevMap = new Map();
        for (const w of prevSnapshot) {
            prevMap.set(workloadKey(w), w);
        }

        const prevFacts = parseJson(server.facts, null);
        const effectiveFacts = parsed.facts ?? prevFacts;
        const memTotal = effectiveFacts?.mem_total ?? null;

        const latestProjIds = R.knex("server_event")
            .where({ server_id: serverId, kind: "status" })
            .whereNotNull("project_id")
            .whereNull("app_id")
            .groupBy("project_id")
            .max("id");
        const latestProjStatusRows = await R.knex("server_event")
            .whereIn("id", latestProjIds)
            .select("project_id", "detail");
        const prevStatusByProject = new Map();
        for (const ev of latestProjStatusRows) {
            const statusWord = String(ev.detail || "").split(":")[0];
            prevStatusByProject.set(ev.project_id, statusWord);
        }

        const prevStatusByApp = new Map();
        if (rawApps.length > 0) {
            const latestAppIds = R.knex("server_event")
                .where({ server_id: serverId, kind: "status" })
                .whereNotNull("app_id")
                .groupBy("app_id")
                .max("id");
            const latestAppStatusRows = await R.knex("server_event")
                .whereIn("id", latestAppIds)
                .select("app_id", "detail");
            for (const ev of latestAppStatusRows) {
                const statusWord = String(ev.detail || "").split(":")[0];
                prevStatusByApp.set(ev.app_id, statusWord);
            }
        }

        let currentLastSeq = Number(server.last_seq ?? 0);
        let newestDate = server.last_seen;
        let newestWorkloads = null;
        let newestDisks = [];
        let acceptedAnySample = false;

        // Deduplicate workloads across accepted samples in this payload so outage replay executes a few batched upserts
        const workloadBounds = new Map();
        for (const sample of parsed.samples) {
            if (sample.ts <= currentLastSeq) {
                continue;
            }
            for (const w of sample.workloads) {
                const key = workloadKey(w);
                const existing = workloadBounds.get(key);
                if (!existing) {
                    workloadBounds.set(key, {
                        kind: w.kind,
                        name: w.name,
                        firstTs: sample.ts,
                        lastTs: sample.ts,
                        job: w.job === true,
                    });
                } else {
                    if (sample.ts < existing.firstTs) {
                        existing.firstTs = sample.ts;
                    }
                    if (sample.ts > existing.lastTs) {
                        existing.lastTs = sample.ts;
                    }
                    existing.job = existing.job || w.job === true;
                }
            }
        }

        if (workloadBounds.size > 0) {
            const workloadRows = [];
            for (const entry of workloadBounds.values()) {
                workloadRows.push({
                    server_id: serverId,
                    kind: entry.kind,
                    name: entry.name,
                    first_seen: toSqlDateTime(new Date(entry.firstTs * 1000)),
                    last_seen: toSqlDateTime(new Date(entry.lastTs * 1000)),
                    retired: false,
                    job: entry.job,
                });
            }
            // A sample without the job flag (for example when the agent's systemctl read timed out) must not
            // clear a stored one, so rows that are not jobs leave the job column alone on conflict.
            const upsertGroups = [
                { rows: workloadRows.filter((row) => row.job), columns: ["last_seen", "retired", "job"] },
                { rows: workloadRows.filter((row) => !row.job), columns: ["last_seen", "retired"] },
            ];
            await R.knex.transaction(async (trx) => {
                for (const { rows, columns } of upsertGroups) {
                    for (let i = 0; i < rows.length; i += WORKLOAD_UPSERT_CHUNK) {
                        await trx("server_workload")
                            .insert(rows.slice(i, i + WORKLOAD_UPSERT_CHUNK))
                            .onConflict(["server_id", "kind", "name"])
                            .merge(columns);
                    }
                }
            });
        }

        for (const sample of parsed.samples) {
            if (sample.ts <= currentLastSeq) {
                continue;
            }
            acceptedAnySample = true;

            await R.knex.transaction(async (trx) => {
                const bucketTs = Math.floor(sample.ts / 30) * 30;
                const seenAt = toSqlDateTime(new Date(sample.ts * 1000));
                const assignments = assignApps(sample.workloads, projects);

                const byProject = new Map();
                const byApp = new Map();
                for (const p of projects) {
                    byProject.set(p.id, []);
                    for (const app of p.apps) {
                        byApp.set(app.id, []);
                    }
                }
                const unassigned = [];
                const eventsToInsert = [];
                const oomProjects = new Set();
                const oomApps = new Set();

                for (const w of sample.workloads) {
                    const key = workloadKey(w);
                    const assigned = assignments.get(key) || { projectId: null, appId: null };
                    const { projectId, appId } = assigned;

                    if (projectId !== null && byProject.has(projectId)) {
                        byProject.get(projectId).push(w);
                        if (appId !== null && byApp.has(appId)) {
                            byApp.get(appId).push(w);
                        }
                    } else {
                        unassigned.push(w);
                    }

                    const prev = prevMap.get(key);
                    if (prev) {
                        if (w.restarts > prev.restarts) {
                            eventsToInsert.push({
                                server_id: serverId,
                                project_id: projectId,
                                app_id: appId,
                                ts: sample.ts,
                                kind: "restart",
                                detail: `${w.name} restarted (${w.restarts - prev.restarts}x)`.slice(0, 300),
                            });
                        }
                        if (w.oom_kills > prev.oom_kills) {
                            if (projectId !== null) {
                                oomProjects.add(projectId);
                            }
                            if (appId !== null) {
                                oomApps.add(appId);
                            }
                            eventsToInsert.push({
                                server_id: serverId,
                                project_id: projectId,
                                app_id: appId,
                                ts: sample.ts,
                                kind: "oom",
                                detail: `${w.name} OOM killed (${w.oom_kills - prev.oom_kills}x)`.slice(0, 300),
                            });
                        }
                    }
                    prevMap.set(key, w);
                }

                // A unit that failed has no cgroup left, so it is not among the workloads
                const failedUnits = sample.logs.map(({ unit }) => ({ kind: "systemd", name: unit }));
                const failedIn = assignApps(failedUnits, projects);
                for (const { unit, text } of sample.logs) {
                    const owner = failedIn.get(workloadKey({ kind: "systemd", name: unit }));
                    eventsToInsert.push({
                        server_id: serverId,
                        project_id: owner?.projectId ?? null,
                        app_id: owner?.appId ?? null,
                        ts: sample.ts,
                        kind: "failed",
                        detail: `${unit} failed`.slice(0, 300),
                        log: text,
                    });
                }

                const disk = sumDisks(sample.host.disk);
                const metricRows = [
                    {
                        server_id: serverId,
                        scope: 0,
                        res: 0,
                        ts: bucketTs,
                        cpu: sample.host.cpu_millicores,
                        mem: sample.host.mem_used,
                        io_read: Math.round(sample.host.io_read_bps),
                        io_write: Math.round(sample.host.io_write_bps),
                        net_rx: Math.round(sample.host.net_rx_bps),
                        net_tx: Math.round(sample.host.net_tx_bps),
                        load1: sample.host.load1,
                        mem_total: memTotal,
                        swap_used: sample.host.swap_used,
                        disk_used: disk.used,
                        disk_total: disk.total,
                    },
                    {
                        server_id: serverId,
                        scope: -1,
                        res: 0,
                        ts: bucketTs,
                        ...sumWorkloads(unassigned),
                        load1: null,
                        mem_total: null,
                        swap_used: null,
                        disk_used: null,
                        disk_total: null,
                    },
                ];

                for (const p of projects) {
                    const list = byProject.get(p.id) || [];
                    metricRows.push({
                        server_id: serverId,
                        scope: p.id,
                        res: 0,
                        ts: bucketTs,
                        ...sumWorkloads(list),
                        load1: null,
                        mem_total: null,
                        swap_used: null,
                        disk_used: null,
                        disk_total: null,
                    });
                    for (const app of p.apps) {
                        const appList = byApp.get(app.id) || [];
                        metricRows.push({
                            server_id: serverId,
                            scope: appScope(app.id),
                            res: 0,
                            ts: bucketTs,
                            ...sumWorkloads(appList),
                            load1: null,
                            mem_total: null,
                            swap_used: null,
                            disk_used: null,
                            disk_total: null,
                        });
                    }
                }

                await trx("server_metric")
                    .insert(metricRows)
                    .onConflict(["server_id", "scope", "res", "ts"])
                    .ignore();

                if (eventsToInsert.length > 0) {
                    await trx("server_event").insert(eventsToInsert);
                }

                if (projects.length > 0) {
                    const registry = await trx("server_workload")
                        .where({ server_id: serverId, retired: false, job: false })
                        .andWhere("first_seen", "<=", seenAt)
                        .select("kind", "name");
                    const registryAssign = assignApps(registry, projects);
                    const recentRestarts = await trx("server_event")
                        .where({ server_id: serverId, kind: "restart" })
                        .andWhere("ts", ">=", sample.ts - 600)
                        .whereNotNull("project_id")
                        .select("project_id", "app_id");
                    const restartsByProj = new Map();
                    const restartsByApp = new Map();
                    for (const row of recentRestarts) {
                        restartsByProj.set(row.project_id, (restartsByProj.get(row.project_id) ?? 0) + 1);
                        if (row.app_id !== null && row.app_id !== undefined) {
                            restartsByApp.set(row.app_id, (restartsByApp.get(row.app_id) ?? 0) + 1);
                        }
                    }

                    const regByProj = new Map();
                    const regByApp = new Map();
                    for (const r of registry) {
                        const k = workloadKey(r);
                        const regAssigned = registryAssign.get(k);
                        if (!regAssigned || regAssigned.projectId === null) {
                            continue;
                        }
                        if (!regByProj.has(regAssigned.projectId)) {
                            regByProj.set(regAssigned.projectId, []);
                        }
                        regByProj.get(regAssigned.projectId).push(k);
                        if (regAssigned.appId !== null) {
                            if (!regByApp.has(regAssigned.appId)) {
                                regByApp.set(regAssigned.appId, []);
                            }
                            regByApp.get(regAssigned.appId).push(k);
                        }
                    }

                    const statusEvents = [];
                    for (const p of projects) {
                        const appDerivedList = [];
                        for (const app of p.apps) {
                            const appMatched = (byApp.get(app.id) || []).map((w) => ({
                                key: workloadKey(w),
                                state: w.state,
                            }));
                            const appReg = regByApp.get(app.id) || [];
                            const appDerived = deriveProjectStatus({
                                matched: appMatched,
                                registered: appReg,
                                restartsLast10m: restartsByApp.get(app.id) ?? 0,
                                newOom: oomApps.has(app.id),
                                serverSilent: false,
                                hasMatchedEver: appMatched.length > 0 || appReg.length > 0,
                            });
                            appDerivedList.push({
                                id: app.id,
                                name: app.name,
                                ...appDerived,
                            });
                            if (prevStatusByApp.get(app.id) !== appDerived.status) {
                                prevStatusByApp.set(app.id, appDerived.status);
                                statusEvents.push({
                                    server_id: serverId,
                                    project_id: p.id,
                                    app_id: app.id,
                                    ts: sample.ts,
                                    kind: "status",
                                    detail: `${appDerived.status}: ${appDerived.reason}`.slice(0, 300),
                                });
                            }
                        }

                        const matched = (byProject.get(p.id) || []).map((w) => ({
                            key: workloadKey(w),
                            state: w.state,
                        }));
                        const registered = regByProj.get(p.id) || [];
                        const ownDerived = deriveProjectStatus({
                            matched,
                            registered,
                            restartsLast10m: restartsByProj.get(p.id) ?? 0,
                            newOom: oomProjects.has(p.id),
                            serverSilent: false,
                            hasMatchedEver: matched.length > 0 || registered.length > 0,
                        });
                        const derived = combineProjectWithAppsStatus(ownDerived, appDerivedList, false);
                        const prevStatus = prevStatusByProject.get(p.id);
                        if (prevStatus !== derived.status) {
                            prevStatusByProject.set(p.id, derived.status);
                            statusEvents.push({
                                server_id: serverId,
                                project_id: p.id,
                                app_id: null,
                                ts: sample.ts,
                                kind: "status",
                                detail: `${derived.status}: ${derived.reason}`.slice(0, 300),
                            });
                        }
                    }
                    if (statusEvents.length > 0) {
                        await trx("server_event").insert(statusEvents);
                    }
                }
            });

            currentLastSeq = sample.ts;
            newestDate = toSqlDateTime(new Date(sample.ts * 1000));
            newestWorkloads = sample.workloads;
            newestDisks = sample.host.disk;
        }

        const updates = {};
        if (acceptedAnySample) {
            updates.last_seen = newestDate;
            updates.last_seq = currentLastSeq;
            updates.snapshot = JSON.stringify(newestWorkloads);
            updates.disks = JSON.stringify(newestDisks);
        }
        if (parsed.agent_version) {
            updates.agent_version = parsed.agent_version;
        }
        if (parsed.facts) {
            updates.facts = JSON.stringify(parsed.facts);
        }
        if (parsed.software) {
            updates.software = JSON.stringify(parsed.software);
        }

        if (Object.keys(updates).length > 0) {
            await R.knex("server").where({ id: serverId }).update(updates);
            if (parsed.facts) {
                const software = parsed.software ?? parseJson(server.software, []);
                const changes = changesBetween(
                    { facts: prevFacts, software: parseJson(server.software, []) },
                    { facts: parsed.facts, software },
                    parsed.sent_at
                );
                if (changes.length > 0) {
                    await R.knex("server_event").insert(changes.map((change) => ({ ...change, server_id: serverId })));
                }
                await syncFindings(serverId, parsed.facts, software, { baseline: !Array.isArray(prevFacts?.open_ports) });
            }
            onChange(server.user_id, serverId, server.runner_name != null);
        }
    }

    return {
        accept(serverRow, parsed) {
            const waiting = perServer.get(serverRow.id) ?? 0;
            if (queued >= MAX_QUEUED || waiting >= MAX_QUEUED_PER_SERVER) {
                return false;
            }
            queued++;
            perServer.set(serverRow.id, waiting + 1);
            tail = tail
                .then(() => process(serverRow.id, parsed))
                .catch((e) => log.error("servers", `Cannot store server sample: ${e.message}`))
                .finally(() => {
                    queued--;
                    perServer.set(serverRow.id, perServer.get(serverRow.id) - 1);
                });
            return true;
        },
        drain: () => tail,
    };
}

module.exports = {
    createServerIngest,
};
