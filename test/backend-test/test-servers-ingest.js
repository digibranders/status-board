const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const zlib = require("node:zlib");
const express = require("express");
const { R } = require("redbean-node");

require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const servers = require("../../server/servers/servers");
const { toSqlDateTime } = require("../../server/mobile/time");
const { createServerIngest } = require("../../server/servers/ingest");
const { createServerAgentRouter } = require("../../server/routers/server-agent-router");

const testDb = new TestDB("./data/test-servers-ingest");

describe("agent ingest pipeline and router", () => {
    let httpServer;
    let base;
    let serverRow;
    let token;
    let projectA;
    let projectB;
    const changes = [];
    const ingest = createServerIngest({
        onChange: (userId, serverId) => changes.push({ userId, serverId }),
    });

    /**
     * Post a payload to the ingest router.
     * @param {object} body Payload object
     * @param {object} opts Request options
     * @param {string} opts.authToken Bearer token
     * @param {boolean} opts.gzip Whether to gzip encode
     * @param {?Buffer} opts.rawBytes Optional raw body override
     * @returns {Promise<Response>} Fetch response
     */
    async function postIngest(body, { authToken = token, gzip = true, rawBytes = null } = {}) {
        const buf = rawBytes ?? (gzip ? zlib.gzipSync(JSON.stringify(body)) : Buffer.from(JSON.stringify(body)));
        const headers = {
            "content-type": "application/json",
            ...(gzip ? { "content-encoding": "gzip" } : {}),
            ...(authToken ? { authorization: `Bearer ${authToken}` } : {}),
        };
        const res = await fetch(`${base}/api/agent/v1/ingest`, {
            method: "POST",
            headers,
            body: buf,
        });
        await ingest.drain();
        return res;
    }

    /**
     * Build a valid sample payload at ts.
     * @param {number} ts Timestamp in seconds
     * @param {object[]} workloads Workloads list
     * @param {number} hostCpu Host CPU millicores
     * @returns {object} Payload object
     */
    function makePayload(ts, workloads, hostCpu = 500) {
        return {
            v: 1,
            agent_version: "0.1.0",
            sent_at: ts,
            facts: {
                hostname: "vps-1",
                os: "Ubuntu 24.04",
                kernel: "6.8.0",
                arch: "amd64",
                cpu_count: 4,
                mem_total: 16000000000,
                uptime_s: 3600,
                reboot_required: false,
            },
            samples: [
                {
                    ts,
                    host: {
                        cpu_millicores: hostCpu,
                        load1: 0.4,
                        mem_used: 4000000000,
                        swap_used: 0,
                        disk: [{ mount: "/", used: 10000, total: 50000 }],
                        io_read_bps: 100,
                        io_write_bps: 200,
                        net_rx_bps: 300,
                        net_tx_bps: 400,
                    },
                    workloads,
                },
            ],
            software: [{ name: "nginx", version: "1.24.0", source: "binary" }],
        };
    }

    before(async () => {
        await testDb.create();
        await R.knex("better_auth_user").insert({
            id: "alice",
            name: "alice",
            email: "alice@example.com",
            emailVerified: false,
            createdAt: new Date(),
            updatedAt: new Date(),
        });

        const created = await servers.createServer("alice", { name: "vps-1" });
        serverRow = created.server;
        token = created.token;

        const [paId] = await R.knex("server_project").insert({
            server_id: serverRow.id,
            name: "fynix",
            rules: JSON.stringify([{ type: "unit", pattern: "fynix-*" }]),
            priority: 1,
        });
        const [pbId] = await R.knex("server_project").insert({
            server_id: serverRow.id,
            name: "web",
            rules: JSON.stringify([{ type: "compose", pattern: "oyechats" }]),
            priority: 2,
        });
        projectA = paId;
        projectB = pbId;

        const app = express();
        app.use(createServerAgentRouter({ ingest, requestsPerMinute: 30 }));
        await new Promise((resolve) => (httpServer = app.listen(0, "127.0.0.1", resolve)));
        base = `http://127.0.0.1:${httpServer.address().port}`;
    });

    after(async () => {
        httpServer.close();
        await testDb.destroy();
    });

    test("valid batch returns 202 and writes host and project rows", async () => {
        const now = Math.floor(Date.now() / 1000) - 60;
        const bucket = Math.floor(now / 30) * 30;
        const res = await postIngest(
            makePayload(now, [
                {
                    kind: "systemd",
                    name: "fynix-api.service",
                    user: "fynix",
                    labels: {},
                    state: "running",
                    restarts: 0,
                    oom_kills: 0,
                    cpu_millicores: 120,
                    mem_bytes: 1000,
                    io_read_bps: 10,
                    io_write_bps: 20,
                },
                {
                    kind: "docker",
                    name: "oyechats-web",
                    user: "root",
                    labels: { "com.docker.compose.project": "oyechats" },
                    state: "running",
                    restarts: 0,
                    oom_kills: 0,
                    cpu_millicores: 80,
                    mem_bytes: 2000,
                    io_read_bps: 5,
                    io_write_bps: 5,
                    net_rx_bps: 50,
                    net_tx_bps: 60,
                },
            ])
        );
        assert.strictEqual(res.status, 202);

        const hostMetric = await R.knex("server_metric")
            .where({ server_id: serverRow.id, scope: 0, res: 0, ts: bucket })
            .first();
        assert.strictEqual(hostMetric.cpu, 500);

        const projAMetric = await R.knex("server_metric")
            .where({ server_id: serverRow.id, scope: projectA, res: 0, ts: bucket })
            .first();
        assert.strictEqual(projAMetric.cpu, 120);
        assert.strictEqual(projAMetric.net_rx, null);

        const projBMetric = await R.knex("server_metric")
            .where({ server_id: serverRow.id, scope: projectB, res: 0, ts: bucket })
            .first();
        assert.strictEqual(projBMetric.cpu, 80);
        assert.strictEqual(projBMetric.net_rx, 50);

        assert.ok(changes.some((c) => c.userId === "alice" && c.serverId === serverRow.id));
    });

    test("unknown token returns 401 and writes nothing", async () => {
        const beforeCount = (await R.knex("server_metric").count({ c: "*" }).first()).c;
        const now = Math.floor(Date.now() / 1000);
        const res = await postIngest(makePayload(now, []), { authToken: "sbs_unknown_token_1234567890" });
        assert.strictEqual(res.status, 401);

        const resBadFormat = await postIngest(makePayload(now, []), { authToken: "bad" });
        assert.strictEqual(resBadFormat.status, 401);

        const afterCount = (await R.knex("server_metric").count({ c: "*" }).first()).c;
        assert.strictEqual(afterCount, beforeCount);
    });

    test("the same batch posted twice writes each row once", async () => {
        const ts = Math.floor(Date.now() / 1000) - 30;
        const payload = makePayload(ts, [
            { kind: "systemd", name: "fynix-api.service", state: "running", cpu_millicores: 150, mem_bytes: 500 },
        ]);
        const r1 = await postIngest(payload);
        assert.strictEqual(r1.status, 202);
        const countAfterFirst = (await R.knex("server_metric").where({ server_id: serverRow.id }).count({ c: "*" }).first()).c;

        const r2 = await postIngest(payload);
        assert.strictEqual(r2.status, 202);
        const countAfterSecond = (await R.knex("server_metric").where({ server_id: serverRow.id }).count({ c: "*" }).first()).c;
        assert.strictEqual(countAfterSecond, countAfterFirst);
    });

    test("older samples after newer ones are ignored and last_seen does not move back", async () => {
        const newerTs = Math.floor(Date.now() / 1000);
        await postIngest(makePayload(newerTs, []));
        const rowAfterNew = await R.knex("server").where({ id: serverRow.id }).first();

        const olderTs = newerTs - 120;
        const bucketOld = Math.floor(olderTs / 30) * 30;
        await postIngest(makePayload(olderTs, []));
        const rowAfterOld = await R.knex("server").where({ id: serverRow.id }).first();
        assert.strictEqual(rowAfterOld.last_seq, rowAfterNew.last_seq);
        assert.strictEqual(rowAfterOld.last_seen, rowAfterNew.last_seen);

        const oldRow = await R.knex("server_metric")
            .where({ server_id: serverRow.id, scope: 0, res: 0, ts: bucketOld })
            .first();
        assert.strictEqual(oldRow, undefined);
    });

    test("workloads matching no project are summed into the unassigned scope", async () => {
        const ts = Math.floor(Date.now() / 1000) + 30;
        const bucket = Math.floor(ts / 30) * 30;
        await postIngest(
            makePayload(ts, [
                { kind: "systemd", name: "fynix-api.service", state: "running", cpu_millicores: 100, mem_bytes: 1000 },
                { kind: "systemd", name: "cron.service", state: "running", cpu_millicores: 40, mem_bytes: 500 },
                { kind: "process", name: "backup", state: "running", cpu_millicores: 60, mem_bytes: 700 },
            ])
        );

        const unassigned = await R.knex("server_metric")
            .where({ server_id: serverRow.id, scope: -1, res: 0, ts: bucket })
            .first();
        assert.strictEqual(unassigned.cpu, 100);
        assert.strictEqual(unassigned.mem, 1200);
    });

    test("per-project rows sum correctly across multiple workloads in same project", async () => {
        const ts = Math.floor(Date.now() / 1000) + 60;
        const bucket = Math.floor(ts / 30) * 30;
        await postIngest(
            makePayload(ts, [
                { kind: "systemd", name: "fynix-api.service", state: "running", cpu_millicores: 110, mem_bytes: 1000 },
                { kind: "systemd", name: "fynix-worker.service", state: "running", cpu_millicores: 90, mem_bytes: 2000 },
            ])
        );

        const projA = await R.knex("server_metric")
            .where({ server_id: serverRow.id, scope: projectA, res: 0, ts: bucket })
            .first();
        assert.strictEqual(projA.cpu, 200);
        assert.strictEqual(projA.mem, 3000);
    });

    test("a restart count increase writes a restart event", async () => {
        const ts1 = Math.floor(Date.now() / 1000) + 90;
        await postIngest(
            makePayload(ts1, [
                { kind: "systemd", name: "fynix-api.service", state: "running", restarts: 1, cpu_millicores: 50, mem_bytes: 500 },
            ])
        );

        const ts2 = ts1 + 30;
        await postIngest(
            makePayload(ts2, [
                { kind: "systemd", name: "fynix-api.service", state: "running", restarts: 2, cpu_millicores: 50, mem_bytes: 500 },
            ])
        );

        const events = await R.knex("server_event")
            .where({ server_id: serverRow.id, project_id: projectA, kind: "restart" })
            .orderBy("id", "desc");
        assert.ok(events.length >= 1);
        assert.match(events[0].detail, /fynix-api\.service/);
    });

    test("oversized body returns 413", async () => {
        const big = Buffer.alloc(2 * 1024 * 1024 + 1024, "a");
        const res = await postIngest(null, { gzip: false, rawBytes: big });
        assert.strictEqual(res.status, 413);
    });

    test("34th request in a minute returns 429", async () => {
        const fresh = await servers.createServer("alice", { name: "rate-box" });
        const ts = Math.floor(Date.now() / 1000);
        let lastStatus = 202;
        let retryAfter = null;
        for (let i = 1; i <= 34; i++) {
            const res = await postIngest(makePayload(ts, []), { authToken: fresh.token });
            lastStatus = res.status;
            if (lastStatus === 429) {
                retryAfter = res.headers.get("retry-after");
            }
        }
        assert.strictEqual(lastStatus, 429);
        assert.ok(retryAfter);
    });

    test("status events are emitted only on state transitions", async () => {
        const ts1 = Math.floor(Date.now() / 1000) + 150;
        const upWorkloads = [
            { kind: "systemd", name: "fynix-api.service", state: "running", cpu_millicores: 20, mem_bytes: 100 },
            { kind: "systemd", name: "fynix-worker.service", state: "running", cpu_millicores: 10, mem_bytes: 100 },
        ];
        const r1 = await postIngest(makePayload(ts1, upWorkloads));
        assert.strictEqual(r1.status, 202);
        const before = await R.knex("server_event")
            .where({ server_id: serverRow.id, project_id: projectA, kind: "status" })
            .orderBy("id", "asc");
        const countAfterUp = before.length;
        assert.strictEqual(before[before.length - 1].detail.split(":")[0], "up");

        // Same up status in a new batch must not emit another status event
        const r2 = await postIngest(makePayload(ts1 + 30, upWorkloads));
        assert.strictEqual(r2.status, 202);
        const afterSame = await R.knex("server_event")
            .where({ server_id: serverRow.id, project_id: projectA, kind: "status" });
        assert.strictEqual(afterSame.length, countAfterUp);

        // Transition to failed must emit exactly one down status event
        const r3 = await postIngest(
            makePayload(ts1 + 60, [
                { kind: "systemd", name: "fynix-api.service", state: "failed", cpu_millicores: 0, mem_bytes: 0 },
                { kind: "systemd", name: "fynix-worker.service", state: "running", cpu_millicores: 10, mem_bytes: 100 },
            ])
        );
        assert.strictEqual(r3.status, 202);
        const afterDown = await R.knex("server_event")
            .where({ server_id: serverRow.id, project_id: projectA, kind: "status" })
            .orderBy("id", "asc");
        assert.strictEqual(afterDown.length, countAfterUp + 1);
        assert.strictEqual(afterDown[afterDown.length - 1].detail.split(":")[0], "down");
    });

    test("outage replay payload with 130 samples and 256 workloads upserts one row per workload with newest last_seen", async () => {
        const replay = await servers.createServer("alice", { name: "replay-box" });
        const now = Math.floor(Date.now() / 1000);
        const startTs = now - 130 * 30;
        const workloads = [];
        for (let w = 0; w < 256; w++) {
            workloads.push({
                kind: "systemd",
                name: `svc-${w}.service`,
                state: "running",
                restarts: 0,
                oom_kills: 0,
                cpu_millicores: 10,
                mem_bytes: 1024,
                io_read_bps: 0,
                io_write_bps: 0,
            });
        }
        const samples = [];
        for (let i = 0; i < 130; i++) {
            samples.push({
                ts: startTs + i * 30,
                host: {
                    cpu_millicores: 500,
                    load1: 0.4,
                    mem_used: 4000000000,
                    swap_used: 0,
                    disk: [{ mount: "/", used: 10000, total: 50000 }],
                    io_read_bps: 10,
                    io_write_bps: 20,
                    net_rx_bps: 30,
                    net_tx_bps: 40,
                },
                workloads,
            });
        }
        const newestTs = samples[samples.length - 1].ts;
        const payload = {
            v: 1,
            agent_version: "0.1.0",
            sent_at: now,
            samples,
        };

        const res = await postIngest(payload, { authToken: replay.token, gzip: true });
        assert.strictEqual(res.status, 202);

        const rows = await R.knex("server_workload").where({ server_id: replay.server.id }).select();
        assert.strictEqual(rows.length, 256);
        const expectedLastSeen = toSqlDateTime(new Date(newestTs * 1000));
        const expectedFirstSeen = toSqlDateTime(new Date(startTs * 1000));
        for (const row of rows) {
            assert.strictEqual(row.last_seen, expectedLastSeen);
            assert.strictEqual(row.first_seen, expectedFirstSeen);
        }
    });

    test("retired workload that reappears becomes unretired without emitting an event", async () => {
        const created = await servers.createServer("alice", { name: "unretire-box" });
        const now = Math.floor(Date.now() / 1000);
        const w = { kind: "systemd", name: "worker.service", state: "running", cpu_millicores: 10, mem_bytes: 500 };

        await postIngest({ v: 1, agent_version: "0.1.0", sent_at: now - 60, samples: [{ ts: now - 60, host: { cpu_millicores: 100, load1: 0.1, mem_used: 1000, swap_used: 0, disk: [], io_read_bps: 0, io_write_bps: 0, net_rx_bps: 0, net_tx_bps: 0 }, workloads: [w] }] }, { authToken: created.token });

        await R.knex("server_workload")
            .where({ server_id: created.server.id, kind: "systemd", name: "worker.service" })
            .update({ retired: true });

        const eventsBefore = await R.knex("server_event").where({ server_id: created.server.id }).select();

        const res = await postIngest({ v: 1, agent_version: "0.1.0", sent_at: now, samples: [{ ts: now, host: { cpu_millicores: 100, load1: 0.1, mem_used: 1000, swap_used: 0, disk: [], io_read_bps: 0, io_write_bps: 0, net_rx_bps: 0, net_tx_bps: 0 }, workloads: [w] }] }, { authToken: created.token });
        assert.strictEqual(res.status, 202);

        const row = await R.knex("server_workload")
            .where({ server_id: created.server.id, kind: "systemd", name: "worker.service" })
            .first();
        assert.strictEqual(Boolean(row.retired), false);
        assert.strictEqual(row.last_seen, toSqlDateTime(new Date(now * 1000)));

        const eventsAfter = await R.knex("server_event").where({ server_id: created.server.id }).select();
        assert.strictEqual(eventsAfter.length, eventsBefore.length);
    });

    test("a timer job that finished is not reported missing, a crashed service still is", async () => {
        const created = await servers.createServer("alice", { name: "vps-jobs" });
        const [projectId] = await R.knex("server_project").insert({
            server_id: created.server.id,
            name: "cron",
            rules: JSON.stringify([{ type: "unit", pattern: "cron-*" }]),
            priority: 1,
        });
        const ts = Math.floor(Date.now() / 1000) - 120;
        const api = { kind: "systemd", name: "cron-api.service", state: "running", cpu_millicores: 10, mem_bytes: 100 };
        const job = { kind: "systemd", name: "cron-backup.service", state: "running", job: true, cpu_millicores: 5, mem_bytes: 50 };

        assert.strictEqual((await postIngest(makePayload(ts, [api, job]), { authToken: created.token })).status, 202);
        const stored = await R.knex("server_workload").where({ server_id: created.server.id, name: "cron-backup.service" }).first();
        assert.ok(stored.job, "the job flag is stored");

        // The job has finished: only the service is running now
        assert.strictEqual((await postIngest(makePayload(ts + 30, [api]), { authToken: created.token })).status, 202);
        const afterJob = await R.knex("server_event").where({ server_id: created.server.id, project_id: projectId, kind: "status" }).orderBy("id", "asc");
        assert.ok(afterJob.length > 0);
        assert.ok(
            afterJob.every((ev) => ev.detail.split(":")[0] === "up"),
            `expected only up events, got ${afterJob.map((ev) => ev.detail).join(" | ")}`
        );

        // The real service disappears: this must still be down
        assert.strictEqual((await postIngest(makePayload(ts + 60, []), { authToken: created.token })).status, 202);
        const afterCrash = await R.knex("server_event").where({ server_id: created.server.id, project_id: projectId, kind: "status" }).orderBy("id", "desc").first();
        assert.strictEqual(afterCrash.detail.split(":")[0], "down");
        assert.match(afterCrash.detail, /cron-api/);
        assert.doesNotMatch(afterCrash.detail, /cron-backup/);
    });

    test("a later report without the job flag does not clear a stored job flag", async () => {
        const created = await servers.createServer("alice", { name: "vps-job-sticky" });
        const ts = Math.floor(Date.now() / 1000) - 120;
        const where = { server_id: created.server.id, name: "cron-backup.service" };
        const asJob = { kind: "systemd", name: "cron-backup.service", state: "running", job: true, cpu_millicores: 5, mem_bytes: 50 };
        const noFlag = { kind: "systemd", name: "cron-backup.service", state: "running", cpu_millicores: 5, mem_bytes: 50 };

        assert.strictEqual((await postIngest(makePayload(ts, [asJob]), { authToken: created.token })).status, 202);
        // The agent's systemctl read failed or timed out for this sample, so no job flag arrives
        assert.strictEqual((await postIngest(makePayload(ts + 30, [noFlag]), { authToken: created.token })).status, 202);

        const stored = await R.knex("server_workload").where(where).first();
        assert.ok(stored.job, "the job flag survives a sample that lacks it");
        assert.ok(stored.last_seen, "last_seen is still refreshed");
    });

    test("61st failed token attempt from the same IP in a minute returns 429 with Retry-After", async () => {
        let clockMs = 1700000000000;
        const app = express();
        app.use(createServerAgentRouter({ ingest, now: () => clockMs }));
        const srv = await new Promise((resolve) => {
            const s = app.listen(0, "127.0.0.1", () => resolve(s));
        });
        try {
            const port = srv.address().port;
            const url = `http://127.0.0.1:${port}/api/agent/v1/ingest`;
            const body = Buffer.from(JSON.stringify(makePayload(Math.floor(clockMs / 1000), [])));
            for (let i = 1; i <= 60; i++) {
                const res = await fetch(url, {
                    method: "POST",
                    headers: {
                        "content-type": "application/json",
                        authorization: "Bearer sbs_wrong_token_1234567890",
                    },
                    body,
                });
                assert.strictEqual(res.status, 401, `Expected 401 on attempt ${i}`);
            }

            // A valid token from the same address must still succeed even after 60 bad tokens
            const validAfterBad = await fetch(url, {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    authorization: `Bearer ${token}`,
                },
                body,
            });
            assert.strictEqual(validAfterBad.status, 202);
            await ingest.drain();

            const blocked = await fetch(url, {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    authorization: "Bearer sbs_wrong_token_1234567890",
                },
                body,
            });
            assert.strictEqual(blocked.status, 429);
            assert.ok(blocked.headers.get("retry-after"));

            // Advancing the injected clock to the next minute resets the failed-auth window
            clockMs += 60000;
            const afterReset = await fetch(url, {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    authorization: "Bearer sbs_wrong_token_1234567890",
                },
                body,
            });
            assert.strictEqual(afterReset.status, 401);
        } finally {
            srv.close();
        }
    });
});
