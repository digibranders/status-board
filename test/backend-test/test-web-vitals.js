const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const express = require("express");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const projects = require("../../server/errors/projects");
const { createErrorIngestRouter } = require("../../server/routers/error-ingest-router");
const { clearOldVitals, getWebVitals, normalizePath, recordVisit } = require("../../server/errors/web-vitals");

const testDb = new TestDB("./data/test-web-vitals");
const DAY = 24 * 60 * 60 * 1000;

describe("web vitals", () => {
    let project;
    let server;
    let base;

    before(async () => {
        await testDb.create();
        const now = new Date();
        const user = { id: "alice", name: "alice", email: "alice@example.com", emailVerified: false };
        await R.knex("better_auth_user").insert({ ...user, createdAt: now, updatedAt: now });
        project = await projects.createProject("alice", { name: "Shop" });
        const app = express();
        app.use(createErrorIngestRouter({ ingest: {} }));
        await new Promise((resolve) => (server = app.listen(0, "127.0.0.1", resolve)));
        base = `http://127.0.0.1:${server.address().port}/api/${project.id}/vitals`;
    });

    after(async () => {
        server.close();
        await testDb.destroy();
    });

    test("paths lose ids, tokens, addresses and queries", () => {
        assert.strictEqual(normalizePath("/orders/123/edit?token=abc#x"), "/orders/:id/edit");
        assert.strictEqual(normalizePath("/u/ann@example.com"), "/u/:id");
        assert.strictEqual(normalizePath("/reset/9f8e7d6c5b4a39281706"), "/reset/:id");
        assert.strictEqual(normalizePath("/blog/how-we-measure-page-speed/"), "/blog/how-we-measure-page-speed");
        assert.strictEqual(normalizePath(undefined), "/");
    });

    test("visits add up to p75 and a rating", async () => {
        const now = Date.now();
        for (const lcp of [1200, 1200, 1200, 4500]) {
            await recordVisit(project, { path: "/a", lcp, inp: null, cls: 0 }, now);
        }
        for (const inp of [220, 620, 620]) {
            await recordVisit(project, { path: "/b", inp }, now);
        }
        await recordVisit(project, { path: "/c", lcp: -1, inp: "fast", cls: Infinity }, now);

        const { total, pages, daily } = await getWebVitals("alice", project.id, 7, now);
        assert.deepStrictEqual(total.lcp, { samples: 4, p75: 1500, rating: "good" });
        assert.strictEqual(total.inp.rating, "poor");
        assert.strictEqual(total.cls.rating, "good");
        assert.deepStrictEqual(pages.map(({ path, visits }) => [path, visits]), [["/a", 4], ["/b", 3]]);
        assert.strictEqual(daily.length, 1);
        await assert.rejects(getWebVitals("bob", project.id, 7), /not found/i);
        await assert.rejects(getWebVitals("alice", project.id, 5), /Invalid range/);
    });

    test("the endpoint checks the key and the size", async () => {
        const send = (key, body) => fetch(`${base}?key=${key}`, { method: "POST", body }).then(({ status }) => status);
        const visit = JSON.stringify({ path: "/beacon", lcp: 900 });
        assert.strictEqual(await send(project.publicKey, visit), 204);
        assert.strictEqual(await send("wrong", visit), 403);
        assert.strictEqual(await send(project.publicKey, "not json"), 400);
        assert.strictEqual(await send(project.publicKey, "x".repeat(5000)), 400);
        assert.strictEqual((await R.knex("web_vital").where({ path: "/beacon" })).length, 1);
    });

    test("too many pages share one name, and old hours go", async () => {
        const later = Date.now() + 2 * DAY;
        for (let page = 0; page < 201; page++) {
            await recordVisit(project, { path: `/p${page}`, cls: 0 }, later);
        }
        assert.strictEqual((await R.knex("web_vital").where({ path: "(other)" })).length, 1);
        await clearOldVitals(later + 91 * DAY);
        assert.strictEqual((await R.knex("web_vital")).length, 0);
    });
});
