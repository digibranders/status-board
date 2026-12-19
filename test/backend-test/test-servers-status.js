const { describe, test } = require("node:test");
const assert = require("node:assert");

const { deriveProjectStatus } = require("../../server/servers/status");

describe("project status derivation", () => {
    test("down when a registered workload is missing from the latest sample", () => {
        const res = deriveProjectStatus({
            matched: [{ key: "systemd:api.service", state: "running" }],
            registered: ["systemd:api.service", "systemd:worker.service"],
            restartsLast10m: 0,
            newOom: false,
            serverSilent: false,
            hasMatchedEver: true,
        });
        assert.strictEqual(res.status, "down");
        assert.match(res.reason, /worker\.service/);
    });

    test("down when a matched unit has state failed", () => {
        const res = deriveProjectStatus({
            matched: [{ key: "systemd:api.service", state: "failed" }],
            registered: ["systemd:api.service"],
            restartsLast10m: 0,
            newOom: false,
            serverSilent: false,
            hasMatchedEver: true,
        });
        assert.strictEqual(res.status, "down");
        assert.match(res.reason, /api\.service/);
    });

    test("degraded at 4 restarts in 10 minutes but up at 3", () => {
        const upRes = deriveProjectStatus({
            matched: [{ key: "systemd:api.service", state: "running" }],
            registered: ["systemd:api.service"],
            restartsLast10m: 3,
            newOom: false,
            serverSilent: false,
            hasMatchedEver: true,
        });
        assert.strictEqual(upRes.status, "up");

        const degRes = deriveProjectStatus({
            matched: [{ key: "systemd:api.service", state: "running" }],
            registered: ["systemd:api.service"],
            restartsLast10m: 4,
            newOom: false,
            serverSilent: false,
            hasMatchedEver: true,
        });
        assert.strictEqual(degRes.status, "degraded");
    });

    test("degraded on a new oom kill", () => {
        const res = deriveProjectStatus({
            matched: [{ key: "docker:web", state: "running" }],
            registered: ["docker:web"],
            restartsLast10m: 0,
            newOom: true,
            serverSilent: false,
            hasMatchedEver: true,
        });
        assert.strictEqual(res.status, "degraded");
        assert.match(res.reason, /oom/i);
    });

    test("unknown while the server is silent even if workloads are missing", () => {
        const res = deriveProjectStatus({
            matched: [],
            registered: ["systemd:api.service"],
            restartsLast10m: 10,
            newOom: true,
            serverSilent: true,
            hasMatchedEver: true,
        });
        assert.strictEqual(res.status, "unknown");
        assert.strictEqual(res.reason, "Agent is silent");
    });

    test("unknown when rules never matched", () => {
        const res = deriveProjectStatus({
            matched: [],
            registered: [],
            restartsLast10m: 0,
            newOom: false,
            serverSilent: false,
            hasMatchedEver: false,
        });
        assert.strictEqual(res.status, "unknown");
        assert.strictEqual(res.reason, "No workload has matched yet");
    });

    test("retired workloads are not required", () => {
        const res = deriveProjectStatus({
            matched: [{ key: "systemd:api.service", state: "running" }],
            registered: ["systemd:api.service"],
            restartsLast10m: 0,
            newOom: false,
            serverSilent: false,
            hasMatchedEver: true,
        });
        assert.strictEqual(res.status, "up");
    });
});
