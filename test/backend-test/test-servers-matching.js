const { describe, test } = require("node:test");
const assert = require("node:assert");

const { workloadKey, matchRule, assign, validateRules, suggest } = require("../../server/servers/matching");

describe("project rules and suggestions", () => {
    test("first matching project wins and counts once", () => {
        const workloads = [
            { kind: "systemd", name: "fynix-api.service", user: "fynix", labels: {} },
            { kind: "systemd", name: "nginx.service", user: "www-data", labels: {} },
        ];
        const projects = [
            { id: 20, priority: 2, rules: [{ type: "unit", pattern: "*" }] },
            { id: 10, priority: 1, rules: [{ type: "unit", pattern: "fynix-*" }] },
        ];
        const assigned = assign(workloads, projects);
        assert.strictEqual(assigned.get("systemd:fynix-api.service"), 10);
        assert.strictEqual(assigned.get("systemd:nginx.service"), 20);
        assert.strictEqual(assigned.size, 2);
    });

    test("a star pattern captures everything and leaves nothing unassigned", () => {
        const workloads = [
            { kind: "systemd", name: "a.service", user: "root", labels: {} },
            { kind: "docker", name: "web", user: "root", labels: {} },
            { kind: "process", name: "pm2", user: "ubuntu", labels: {} },
        ];
        const projects = [
            {
                id: 1,
                priority: 1,
                rules: [
                    { type: "unit", pattern: "*" },
                    { type: "container", pattern: "*" },
                    { type: "command", pattern: "*" },
                ],
            },
        ];
        const assigned = assign(workloads, projects);
        for (const w of workloads) {
            assert.strictEqual(assigned.get(workloadKey(w)), 1);
        }
    });

    test("unit pattern fynix-* matches fynix-api.service", () => {
        const rule = { type: "unit", pattern: "fynix-*" };
        assert.strictEqual(matchRule(rule, { kind: "systemd", name: "fynix-api.service" }), true);
        assert.strictEqual(matchRule(rule, { kind: "systemd", name: "other.service" }), false);
        assert.strictEqual(matchRule(rule, { kind: "docker", name: "fynix-api.service" }), false);
        // Regex metacharacters in pattern must be escaped literally
        assert.strictEqual(matchRule({ type: "unit", pattern: "a.b" }, { kind: "systemd", name: "axb" }), false);
    });

    test("compose rule uses the compose label", () => {
        const rule = { type: "compose", pattern: "oyechats" };
        assert.strictEqual(
            matchRule(rule, {
                kind: "docker",
                name: "oyechats-web",
                labels: { "com.docker.compose.project": "oyechats" },
            }),
            true
        );
        assert.strictEqual(matchRule(rule, { kind: "docker", name: "oyechats", labels: {} }), false);
    });

    test("validateRules rejects empty lists", () => {
        assert.throws(() => validateRules([]), { message: "Rules must not be empty" });
        assert.throws(() => validateRules(null), { message: "Rules must not be empty" });
        assert.throws(() => validateRules([{ type: "unknown", pattern: "*" }]));
        assert.throws(() => validateRules([{ type: "unit", pattern: "   " }]));
        assert.throws(() => validateRules(Array.from({ length: 21 }, () => ({ type: "unit", pattern: "*" }))));
    });

    test("suggest groups firstfold-app firstfold-app2 firstfold-website@3000 under firstfold", () => {
        const workloads = [
            { kind: "systemd", name: "firstfold-app.service", user: "ff", labels: {} },
            { kind: "systemd", name: "firstfold-app2.service", user: "ff", labels: {} },
            { kind: "systemd", name: "firstfold-website@3000.service", user: "ff", labels: {} },
            { kind: "docker", name: "web", user: "root", labels: { "com.docker.compose.project": "oyechats" } },
            { kind: "process", name: "node index.js", user: "worker", labels: {} },
            { kind: "process", name: "node cron.js", user: "worker", labels: {} },
        ];
        const suggestions = suggest(workloads, []);
        const ff = suggestions.find((s) => s.name === "firstfold");
        assert.ok(ff, "expected firstfold suggestion");
        assert.deepStrictEqual(ff.workloadKeys, [
            "systemd:firstfold-app.service",
            "systemd:firstfold-app2.service",
            "systemd:firstfold-website@3000.service",
        ]);
        const oye = suggestions.find((s) => s.name === "oyechats");
        assert.ok(oye, "expected compose suggestion");
        const worker = suggestions.find((s) => s.name === "worker");
        assert.ok(worker, "expected user suggestion");
    });

    test("suggest skips groups an existing project already matches", () => {
        const workloads = [
            { kind: "systemd", name: "firstfold-app.service", user: "ff", labels: {} },
            { kind: "systemd", name: "firstfold-app2.service", user: "ff", labels: {} },
            { kind: "systemd", name: "firstfold-website@3000.service", user: "ff", labels: {} },
        ];
        const existing = [{ id: 1, priority: 1, rules: [{ type: "unit", pattern: "firstfold-*" }] }];
        const suggestions = suggest(workloads, existing);
        assert.strictEqual(suggestions.length, 0);
    });
});
