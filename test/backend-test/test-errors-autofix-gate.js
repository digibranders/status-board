const { describe, test } = require("node:test");
const assert = require("node:assert");

const { classifyForAutofix } = require("../../server/errors/autofix-gate");

const APP_FRAME = { filename: "app/pay.js", abs_path: "/srv/app/pay.js", in_app: true };

/**
 * @param {object} overrides Fields of the event to replace
 * @returns {object} Normalised event that is a code bug unless overridden
 */
const event = (overrides = {}) => ({
    level: "error",
    environment: "production",
    message: "",
    exceptions: [{ type: "TypeError", value: "x is undefined", frames: [APP_FRAME] }],
    ...overrides,
});

const thrown = (type, value, frames = [APP_FRAME]) => ({ exceptions: [{ type, value, frames }] });

describe("classifyForAutofix", () => {
    test("rule 1: a warning is low_level", () => {
        const result = classifyForAutofix(event({ level: "warning" }));
        assert.strictEqual(result.verdict, "skip");
        assert.strictEqual(result.category, "low_level");
    });

    test("rule 1: error and fatal are not low_level", () => {
        assert.strictEqual(classifyForAutofix(event({ level: "error" })).verdict, "fix");
        assert.strictEqual(classifyForAutofix(event({ level: "fatal" })).verdict, "fix");
    });

    test("rule 2: a refused connection is infra", () => {
        const result = classifyForAutofix(event(thrown("Error", "connect ECONNREFUSED 127.0.0.1:5432")));
        assert.strictEqual(result.verdict, "skip");
        assert.strictEqual(result.category, "infra");
    });

    test("rule 2: a 503 and a failed fetch are infra", () => {
        assert.strictEqual(classifyForAutofix(event(thrown("HttpError", "Request failed with 503"))).category, "infra");
        assert.strictEqual(classifyForAutofix(event(thrown("TypeError", "Failed to fetch"))).category, "infra");
    });

    test("rule 2: only the last exception is read", () => {
        const chained = {
            exceptions: [
                { type: "Error", value: "connect ETIMEDOUT", frames: [APP_FRAME] },
                { type: "TypeError", value: "x is undefined", frames: [APP_FRAME] },
            ],
        };
        assert.strictEqual(classifyForAutofix(event(chained)).verdict, "fix");
    });

    test("rule 3: a chunk load error is client_noise", () => {
        const result = classifyForAutofix(event(thrown("ChunkLoadError", "Loading chunk 42 failed")));
        assert.strictEqual(result.verdict, "skip");
        assert.strictEqual(result.category, "client_noise");
    });

    test("rule 3: a cross-origin script error is client_noise", () => {
        assert.strictEqual(classifyForAutofix(event(thrown("Error", "Script error."))).category, "client_noise");
    });

    test("rule 4: only node_modules frames is third_party", () => {
        const frames = [{ filename: "lib/index.js", abs_path: "/srv/node_modules/lib/index.js", in_app: true }];
        const result = classifyForAutofix(event(thrown("TypeError", "x is undefined", frames)));
        assert.strictEqual(result.verdict, "skip");
        assert.strictEqual(result.category, "third_party");
    });

    test("rule 4: frames marked not in_app and extension frames are third_party", () => {
        const frames = [
            { filename: "a.js", abs_path: "/srv/a.js", in_app: false },
            { filename: "inject.js", abs_path: "chrome-extension://abc/inject.js" },
        ];
        assert.strictEqual(classifyForAutofix(event(thrown("TypeError", "boom", frames))).category, "third_party");
    });

    test("rule 4: one app frame among third-party frames is enough", () => {
        const frames = [
            { filename: "lib.js", abs_path: "/srv/node_modules/lib.js", in_app: true },
            { filename: "pay.js", abs_path: "/srv/app/pay.js" },
        ];
        assert.strictEqual(classifyForAutofix(event(thrown("TypeError", "boom", frames))).verdict, "fix");
    });

    test("an event with no exception and level error is code_bug only if it has app frames", () => {
        const result = classifyForAutofix(event({ exceptions: [], message: "Something broke" }));
        assert.strictEqual(result.verdict, "skip");
        assert.strictEqual(result.category, "third_party");
    });

    test("rule 5: an app frame and an ordinary error is a code_bug", () => {
        const result = classifyForAutofix(event());
        assert.strictEqual(result.verdict, "fix");
        assert.strictEqual(result.category, "code_bug");
        assert.ok(result.reason.length > 0);
    });

    test("rules apply in order: a warning with a refused connection is low_level", () => {
        const result = classifyForAutofix(event({ level: "warning", ...thrown("Error", "ECONNREFUSED") }));
        assert.strictEqual(result.category, "low_level");
    });
});
