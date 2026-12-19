const { describe, test } = require("node:test");
const assert = require("node:assert");

const {
    PayloadError,
    MAX_SAMPLES,
    MAX_WORKLOADS,
    MAX_NAME,
    MAX_LABELS,
    MAX_LABEL_LEN,
    MAX_SOFTWARE,
    parsePayload,
} = require("../../server/servers/payload");

const NOW = 1700000000;

/**
 * Build a sample fixture for payload tests.
 * @param {number} ts Sample timestamp
 * @param {object[]} workloads Workloads list
 * @returns {object} Sample object
 */
function makeSample(ts, workloads = []) {
    return {
        ts,
        host: {
            cpu_millicores: 200,
            load1: 0.5,
            mem_used: 1024,
            swap_used: 0,
            disk: [{ mount: "/", used: 500, total: 1000 }],
            io_read_bps: 10,
            io_write_bps: 20,
            net_rx_bps: 30,
            net_tx_bps: 40,
        },
        workloads,
    };
}

describe("agent payload validation", () => {
    test("exports expected limits", () => {
        assert.strictEqual(MAX_SAMPLES, 130);
        assert.strictEqual(MAX_WORKLOADS, 256);
        assert.strictEqual(MAX_NAME, 200);
        assert.strictEqual(MAX_LABELS, 20);
        assert.strictEqual(MAX_LABEL_LEN, 200);
        assert.strictEqual(MAX_SOFTWARE, 100);
    });

    test("rejects v other than 1", () => {
        assert.throws(() => parsePayload({ v: 2, samples: [] }, NOW), (err) => {
            return err instanceof PayloadError && err.status === 400;
        });
        assert.throws(() => parsePayload({ samples: [] }, NOW), PayloadError);
    });

    test("drops samples from the future and from over 2 hours ago but keeps the rest", () => {
        const parsed = parsePayload(
            {
                v: 1,
                agent_version: "0.1.0",
                sent_at: NOW,
                samples: [
                    makeSample(NOW + 301),
                    makeSample(NOW - 7201),
                    makeSample(NOW - 30),
                    makeSample(NOW + 60),
                ],
            },
            NOW
        );
        assert.deepStrictEqual(
            parsed.samples.map((s) => s.ts),
            [NOW - 30, NOW + 60]
        );
    });

    test("cuts a 5000 character name to 200", () => {
        const longName = "a".repeat(5000);
        const parsed = parsePayload(
            {
                v: 1,
                samples: [
                    makeSample(NOW, [
                        {
                            kind: "systemd",
                            name: longName,
                            user: "root",
                            labels: {},
                            state: "running",
                            restarts: 0,
                            oom_kills: 0,
                            cpu_millicores: 10,
                            mem_bytes: 100,
                            io_read_bps: 0,
                            io_write_bps: 0,
                            net_rx_bps: null,
                            net_tx_bps: null,
                        },
                    ]),
                ],
            },
            NOW
        );
        assert.strictEqual(parsed.samples[0].workloads[0].name.length, 200);
    });

    test("strips control characters from names and labels", () => {
        const parsed = parsePayload(
            {
                v: 1,
                samples: [
                    makeSample(NOW, [
                        {
                            kind: "docker",
                            name: "web\x00\x07\napp\x1b[31m",
                            user: "root\r\n",
                            labels: {
                                "com.docker.compose.\x00project": "my\x07app\x1f",
                            },
                            state: "running",
                        },
                    ]),
                ],
            },
            NOW
        );
        const w = parsed.samples[0].workloads[0];
        assert.strictEqual(w.name, "webapp[31m");
        assert.strictEqual(w.user, "root");
        assert.strictEqual(w.labels["com.docker.compose.project"], "myapp");
    });

    test("keeps at most 256 workloads per sample", () => {
        const workloads = [];
        for (let i = 0; i < 300; i++) {
            workloads.push({ kind: "systemd", name: `svc-${i}.service`, state: "running" });
        }
        const parsed = parsePayload({ v: 1, samples: [makeSample(NOW, workloads)] }, NOW);
        assert.strictEqual(parsed.samples[0].workloads.length, 256);
    });

    test("treats a negative cpu value as 0", () => {
        const parsed = parsePayload(
            {
                v: 1,
                samples: [
                    {
                        ts: NOW,
                        host: { cpu_millicores: -50, load1: -1, mem_used: -10 },
                        workloads: [{ kind: "systemd", name: "a.service", cpu_millicores: -25, mem_bytes: -5 }],
                    },
                ],
            },
            NOW
        );
        assert.strictEqual(parsed.samples[0].host.cpu_millicores, 0);
        assert.strictEqual(parsed.samples[0].host.load1, 0);
        assert.strictEqual(parsed.samples[0].host.mem_used, 0);
        assert.strictEqual(parsed.samples[0].workloads[0].cpu_millicores, 0);
        assert.strictEqual(parsed.samples[0].workloads[0].mem_bytes, 0);
    });

    test("sorts samples by ts", () => {
        const parsed = parsePayload(
            {
                v: 1,
                samples: [makeSample(NOW - 30), makeSample(NOW - 90), makeSample(NOW - 60)],
            },
            NOW
        );
        assert.deepStrictEqual(
            parsed.samples.map((s) => s.ts),
            [NOW - 90, NOW - 60, NOW - 30]
        );
    });

    test("rejects a body that is not an object", () => {
        for (const bad of [null, undefined, "str", 123, []]) {
            assert.throws(() => parsePayload(bad, NOW), (err) => {
                return err instanceof PayloadError && err.status === 400;
            });
        }
    });
});
