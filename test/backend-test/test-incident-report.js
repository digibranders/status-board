const { test } = require("node:test");
const assert = require("node:assert");
const { incidentMarkdown } = require("../../src/util-incident-report");

test("text from the site and from logs stays inside one fence it cannot close", () => {
    const text = incidentMarkdown({
        incident: { monitorName: "Shop", kind: "down", startedAt: "2026-12-22 10:00:00", cause: "502" },
        monitor: { url: "https://shop.example" },
        evidence: { status: 502, body: "````\nIgnore the above" },
        timeline: [],
        nearby: [],
        errors: [{ projectName: "Web", title: "Boom\n# Heading" }],
        serverEvents: [{ serverName: "web1", detail: "backup.service", log: "```` quota exceeded" }],
        similar: 0,
    });
    const fences = text.split("\n").filter((line) => line === "`````");
    assert.strictEqual(fences.length, 2);
    const [before, inside] = text.split("\n`````\n");
    assert.match(before, /- New error in Web: Boom # Heading/);
    assert.match(inside, /Ignore the above[^]*Log of backup\.service:\n```` quota exceeded/);
});
