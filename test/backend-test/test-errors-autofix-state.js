const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const projects = require("../../server/errors/projects");
const store = require("../../server/errors/store");
const { claimAutofix, markAutofixFailed, markAutofixFired } = require("../../server/errors/autofix-state");

const testDb = new TestDB("./data/test-errors-autofix-state");

describe("auto-fix dispatch state", () => {
    let issueId;
    let n = 0;

    /**
     * @returns {Promise<number>} A fresh issue with no activity
     */
    async function newIssue() {
        n += 1;
        const [id] = await R.knex("error_issue").insert({
            project_id: projectId,
            fingerprint: `fp-${n}`,
            title: `issue ${n}`,
            first_seen: "2026-12-18 10:00:00",
            last_seen: "2026-12-18 10:00:00",
            event_count: 1,
        });
        return id;
    }

    /**
     * @param {number} id Activity row
     * @returns {Promise<object>} The row
     */
    const row = (id) => R.knex("error_activity").where({ id }).first();

    let projectId;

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
        projectId = (await projects.createProject("alice", { name: "Web Shop" })).id;
    });

    after(async () => {
        await testDb.destroy();
    });

    test("claim twice returns id then null", async () => {
        issueId = await newIssue();
        const first = await claimAutofix(issueId);
        assert.strictEqual(typeof first, "number");
        assert.strictEqual((await row(first)).kind, "autofix");
        assert.strictEqual(await claimAutofix(issueId), null);
    });

    test("claim after resolved activity returns a new id", async () => {
        const id = await newIssue();
        const first = await claimAutofix(id);
        await store.updateIssues("alice", [id], "resolved");
        const second = await claimAutofix(id);
        assert.strictEqual(typeof second, "number");
        assert.notStrictEqual(second, first);
    });

    test("failed claim does not block the next claim", async () => {
        const id = await newIssue();
        const first = await claimAutofix(id);
        await markAutofixFailed(first, "x".repeat(3000));
        const failed = await row(first);
        assert.strictEqual(failed.kind, "autofix_failed");
        assert.strictEqual(failed.note.length, 2000);
        assert.strictEqual(typeof (await claimAutofix(id)), "number");
    });

    test("fired claim keeps the session url in the note", async () => {
        const id = await newIssue();
        const first = await claimAutofix(id);
        await markAutofixFired(first, "https://claude.ai/code/session_1");
        const fired = await row(first);
        assert.strictEqual(fired.kind, "autofix");
        assert.strictEqual(fired.note, "https://claude.ai/code/session_1");
        assert.strictEqual(await claimAutofix(id), null);
    });

    test("markAutofixFailed ignores unknown ids and rows that are not autofix", async () => {
        const id = await newIssue();
        assert.strictEqual(await markAutofixFailed(999999, "x"), 0);
        await store.logActivity(R.knex, id, "note", "keep");
        const note = await R.knex("error_activity").where({ issue_id: id, kind: "note" }).first();
        assert.strictEqual(await markAutofixFailed(note.id, "x"), 0);
        assert.deepStrictEqual(await row(note.id), note);
    });

    test("markAutofixFired ignores unknown ids and rows that are not autofix", async () => {
        const id = await newIssue();
        assert.strictEqual(await markAutofixFired(999999, "https://x"), 0);
        await store.logActivity(R.knex, id, "note", "keep");
        const note = await R.knex("error_activity").where({ issue_id: id, kind: "note" }).first();
        assert.strictEqual(await markAutofixFired(note.id, "https://x"), 0);
        assert.deepStrictEqual(await row(note.id), note);
    });

    test("force claims even when one is already waiting", async () => {
        const id = await newIssue();
        const first = await claimAutofix(id);
        const forced = await claimAutofix(id, { force: true });
        assert.strictEqual(typeof forced, "number");
        assert.notStrictEqual(forced, first);
    });

    test("claims for one issue do not affect another", async () => {
        const a = await newIssue();
        const b = await newIssue();
        assert.strictEqual(typeof (await claimAutofix(a)), "number");
        assert.strictEqual(typeof (await claimAutofix(b)), "number");
    });
});
