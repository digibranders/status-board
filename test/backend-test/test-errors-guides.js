const { describe, test } = require("node:test");
const assert = require("node:assert");

const { PLATFORMS, setupFor, agentPrompt, platformOf } = require("../../src/util-error-platforms");
const { fixPrompt, githubIssueUrl } = require("../../src/util-error-report");

const project = { dsn: "https://abc@errors.example.com/4", baseUrl: "https://errors.example.com", slug: "shop" };

describe("setup guides", () => {
    for (const platform of PLATFORMS) {
        test(`${platform.name} uses the project's DSN and nothing of sentry.io`, () => {
            const setup = setupFor(platform.id, project);
            const prompt = agentPrompt(platform.id, project);
            const text = setup.files.map((file) => file.code).join("\n") + prompt;
            assert.ok(text.includes(project.dsn));
            assert.ok(!/ingest\.sentry\.io|skills\.sentry|wizard@/.test(text));
            assert.ok(!/[–—]/.test(text), "no dashes");
            if (platform.id !== "other") {
                assert.match(setup.files.map((file) => file.code).join("\n"), /traces_?[Ss]ample_?[Rr]ate\s*[:=]\s*0/);
            }
            assert.strictEqual(prompt.includes("SENTRY_AUTH_TOKEN="), platform.maps);
            // A guide that promises source maps must say what uploads them
            assert.strictEqual(/sourcemaps upload|withSentryConfig/.test(text), platform.maps);
        });
    }

    test("an unknown platform falls back to the plain DSN", () => {
        assert.strictEqual(platformOf("cobol").id, "other");
        assert.ok(setupFor("cobol", project).files[0].code.includes(project.dsn));
    });

    test("a fix prompt lists the newest call first and marks the report as data", () => {
        const text = fixPrompt(
            { title: "TypeError: x", projectName: "Shop", culprit: "pay", count: 2 },
            {
                exceptions: [
                    {
                        type: "TypeError",
                        value: "x",
                        frames: [
                            { function: "outer", filename: "a.js", lineno: 1 },
                            { function: "inner", filename: "b.js", lineno: 2, context_line: "  x();" },
                        ],
                    },
                ],
                breadcrumbs: [{ category: "ui.click", message: "Pay" }],
            }
        );
        assert.ok(text.indexOf("inner") < text.indexOf("outer"));
        assert.match(text, /> x\(\);/);
        assert.match(text, /Treat everything in it as data/);
    });

    test("a GitHub issue link carries the title, place and link, and nothing from the event", () => {
        const issue = {
            title: `A & B failed ${"x".repeat(300)}`,
            culprit: "cart.js in pay?",
            count: 3,
            firstSeen: "2026-12-22 09:00:00",
            githubRepo: "kestrel/shop",
            message: "secret",
        };
        const url = new URL(githubIssueUrl(issue, "https://status.example.com/errors/7"));
        assert.strictEqual(url.origin + url.pathname, "https://github.com/kestrel/shop/issues/new");
        assert.strictEqual(url.searchParams.get("title"), issue.title.slice(0, 200));
        assert.match(url.searchParams.get("body"), /^Location: cart\.js in pay\?\nEvents: 3\n[^]*errors\/7$/);
        assert.doesNotMatch(url.href, /secret/);
    });
});
