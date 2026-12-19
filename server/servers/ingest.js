const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { toSqlDateTime } = require("../mobile/time");
const { assign, workloadKey } = require("./matching");
const { deriveProjectStatus } = require("./status");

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

/**
 * Create a single-flight ingest queue for agent metric batches.
 * @param {object} options Ingest options
 * @param {(userId: string, serverId: number) => void} options.onChange Called after storing new data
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
        const projects = rawProjects.map((p) => ({
            ...p,
            rules: parseJson(p.rules, []),
        }));

        const prevSnapshot = parseJson(server.snapshot, []);
        const prevMap = new Map();
        for (const w of prevSnapshot) {
            prevMap.set(workloadKey(w), w);
        }

        const prevFacts = parseJson(server.facts, null);
        const effectiveFacts = parsed.facts ?? prevFacts;
        const memTotal = effectiveFacts?.mem_total ?? null;

        const latestIds = R.knex("server_event")
            .where({ server_id: serverId, kind: "status" })
            .whereNotNull("project_id")
            .groupBy("project_id")
            .max("id");
        const latestStatusRows = await R.knex("server_event")
            .whereIn("id", latestIds)
            .select("project_id", "detail");
        const prevStatusByProject = new Map();
        for (const ev of latestStatusRows) {
            const statusWord = String(ev.detail || "").split(":")[0];
            prevStatusByProject.set(ev.project_id, statusWord);
        }

        let currentLastSeq = Number(server.last_seq ?? 0);
        let newestDate = server.last_seen;
        let newestWorkloads = null;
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
                    });
                } else {
                    if (sample.ts < existing.firstTs) {
                        existing.firstTs = sample.ts;
                    }
                    if (sample.ts > existing.lastTs) {
                        existing.lastTs = sample.ts;
                    }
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
                });
            }
            await R.knex.transaction(async (trx) => {
                for (let i = 0; i < workloadRows.length; i += WORKLOAD_UPSERT_CHUNK) {
                    const chunk = workloadRows.slice(i, i + WORKLOAD_UPSERT_CHUNK);
                    await trx("server_workload")
                        .insert(chunk)
                        .onConflict(["server_id", "kind", "name"])
                        .merge(["last_seen", "retired"]);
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
                const assignments = assign(sample.workloads, projects);

                const byProject = new Map();
                for (const p of projects) {
                    byProject.set(p.id, []);
                }
                const unassigned = [];
                const eventsToInsert = [];
                const oomProjects = new Set();

                for (const w of sample.workloads) {
                    const key = workloadKey(w);
                    const projectId = assignments.get(key) ?? null;

                    if (projectId !== null && byProject.has(projectId)) {
                        byProject.get(projectId).push(w);
                    } else {
                        unassigned.push(w);
                    }

                    const prev = prevMap.get(key);
                    if (prev) {
                        if (w.restarts > prev.restarts) {
                            eventsToInsert.push({
                                server_id: serverId,
                                project_id: projectId,
                                ts: sample.ts,
                                kind: "restart",
                                detail: `${w.name} restarted (${w.restarts - prev.restarts}x)`.slice(0, 300),
                            });
                        }
                        if (w.oom_kills > prev.oom_kills) {
                            if (projectId !== null) {
                                oomProjects.add(projectId);
                            }
                            eventsToInsert.push({
                                server_id: serverId,
                                project_id: projectId,
                                ts: sample.ts,
                                kind: "oom",
                                detail: `${w.name} OOM killed (${w.oom_kills - prev.oom_kills}x)`.slice(0, 300),
                            });
                        }
                    }
                    prevMap.set(key, w);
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
                        .where({ server_id: serverId, retired: false })
                        .andWhere("first_seen", "<=", seenAt)
                        .select("kind", "name");
                    const registryAssign = assign(registry, projects);
                    const recentRestarts = await trx("server_event")
                        .where({ server_id: serverId, kind: "restart" })
                        .andWhere("ts", ">=", sample.ts - 600)
                        .whereNotNull("project_id")
                        .groupBy("project_id")
                        .select("project_id")
                        .count({ total: "*" });
                    const restartsByProj = new Map();
                    for (const row of recentRestarts) {
                        restartsByProj.set(row.project_id, Number(row.total));
                    }

                    const statusEvents = [];
                    for (const p of projects) {
                        const matched = (byProject.get(p.id) || []).map((w) => ({
                            key: workloadKey(w),
                            state: w.state,
                        }));
                        const registered = [];
                        for (const r of registry) {
                            const k = workloadKey(r);
                            if (registryAssign.get(k) === p.id) {
                                registered.push(k);
                            }
                        }
                        const derived = deriveProjectStatus({
                            matched,
                            registered,
                            restartsLast10m: restartsByProj.get(p.id) ?? 0,
                            newOom: oomProjects.has(p.id),
                            serverSilent: false,
                            hasMatchedEver: matched.length > 0 || registered.length > 0,
                        });
                        const prevStatus = prevStatusByProject.get(p.id);
                        if (prevStatus !== derived.status) {
                            prevStatusByProject.set(p.id, derived.status);
                            statusEvents.push({
                                server_id: serverId,
                                project_id: p.id,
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
        }

        const updates = {};
        if (acceptedAnySample) {
            updates.last_seen = newestDate;
            updates.last_seq = currentLastSeq;
            updates.snapshot = JSON.stringify(newestWorkloads);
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
            onChange(server.user_id, serverId);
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
