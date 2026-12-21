const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const projects = require("../../server/errors/projects");

const testDb = new TestDB("./data/test-errors-project-repo");

describe("error project GitHub repository", () => {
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
    });

    after(async () => {
        await testDb.destroy();
    });

    test("normaliseRepo accepts owner/repo, a pasted URL, .git and a trailing slash", () => {
        assert.strictEqual(projects.normaliseRepo(" a/b "), "a/b");
        assert.strictEqual(projects.normaliseRepo("https://github.com/a/b.git"), "a/b");
        assert.strictEqual(projects.normaliseRepo("https://github.com/a/b/"), "a/b");
        assert.strictEqual(projects.normaliseRepo("a/b.js"), "a/b.js");
        assert.strictEqual(projects.normaliseRepo(""), "");
        assert.strictEqual(projects.normaliseRepo(undefined), "");
    });

    test("normaliseRepo rejects anything else", () => {
        for (const bad of ["a", "a/b/c", "../x", "a/..", "./x", "https://evil.com/a/b", "a b/c"]) {
            assert.throws(() => projects.normaliseRepo(bad), /must be/, bad);
        }
    });

    test("create stores and returns the repository", async () => {
        const created = await projects.createProject("alice", { name: "Shop", githubRepo: "Digibranders/Status-Board" });
        assert.strictEqual(created.githubRepo, "Digibranders/Status-Board");
        const listed = await projects.getProject("alice", created.id);
        assert.strictEqual(listed.githubRepo, "Digibranders/Status-Board");
    });

    test("a pasted URL is stored as owner/repo", async () => {
        const created = await projects.createProject("alice", { name: "Pasted", githubRepo: "https://github.com/a/b.git" });
        assert.strictEqual(created.githubRepo, "a/b");
    });

    test("a project with no repository shows an empty string", async () => {
        const created = await projects.createProject("alice", { name: "Plain" });
        assert.strictEqual(created.githubRepo, "");
    });

    test("a bad repository is rejected and nothing is created", async () => {
        await assert.rejects(projects.createProject("alice", { name: "Bad", githubRepo: "https://evil.com/a/b" }), /must be/);
        assert.strictEqual(await R.knex("error_project").where({ name: "Bad" }).first(), undefined);
    });

    test("an update without githubRepo keeps it, and an empty one clears it", async () => {
        const created = await projects.createProject("alice", { name: "Keep", githubRepo: "a/b" });
        const kept = await projects.updateProject("alice", created.id, { name: "Keep 2" });
        assert.strictEqual(kept.githubRepo, "a/b");
        const cleared = await projects.updateProject("alice", created.id, { name: "Keep 2", githubRepo: "" });
        assert.strictEqual(cleared.githubRepo, "");
    });
});
