const http = require("node:http");
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const projects = require("../../server/errors/projects");
const store = require("../../server/errors/store");
const { claimAutofix, markAutofixFailed, markAutofixFired, reportAutofix } = require("../../server/errors/autofix-state");
const { Notification } = require("../../server/notification");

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

describe("auto-fix report", () => {
    const PR = "https://github.com/acme/web/pull/7";
    let projectId;
    let bobProjectId;
    let hook;
    let received;
    let n = 0;

    /**
     * @param {string[]} kinds Activity kinds to log, oldest first
     * @returns {Promise<number>} A fresh issue
     */
    async function issueWith(kinds) {
        n += 1;
        const [id] = await R.knex("error_issue").insert({
            project_id: projectId,
            fingerprint: `rp-${n}`,
            title: "Boom @everyone",
            first_seen: "2026-12-18 10:00:00",
            last_seen: "2026-12-18 10:00:00",
            event_count: 1,
        });
        for (const kind of kinds) {
            await store.logActivity(R.knex, id, kind);
        }
        return id;
    }

    /**
     * @param {number} id Issue
     * @returns {Promise<object[]>} Its activity, oldest first
     */
    const activity = (id) => R.knex("error_activity").where({ issue_id: id }).orderBy("id");

    before(async () => {
        await testDb.create();
        Notification.init();
        await R.knex("better_auth_user").insert({
            id: "alice",
            name: "alice",
            email: "alice@example.com",
            emailVerified: false,
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        await R.knex("better_auth_user").insert({
            id: "bob",
            name: "bob",
            email: "bob@example.com",
            emailVerified: false,
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        hook = http.createServer((req, res) => {
            let body = "";
            req.on("data", (chunk) => (body += chunk));
            req.on("end", () => {
                received.push(JSON.parse(body));
                res.end("ok");
            });
        });
        await new Promise((resolve) => hook.listen(0, resolve));
        const url = `http://127.0.0.1:${hook.address().port}/`;
        const channel = (name, config) =>
            R.knex("notification").insert({ name, user_id: "alice", active: true, config: JSON.stringify({ name, ...config }) });
        const [webhookId] = await channel("hook", { type: "webhook", webhookURL: url, webhookContentType: "json" });
        const [autofixId] = await channel("agent", { type: "aiAgentAutofix", mode: "webhook", webhookURL: url, autofixGithubRepo: "Acme/Web" });
        projectId = (await projects.createProject("alice", { name: "Web Shop", notificationIds: [webhookId, autofixId] })).id;
        bobProjectId = (await projects.createProject("bob", { name: "Bob App" })).id;
    });

    after(async () => {
        await new Promise((resolve) => hook.close(resolve));
        await testDb.destroy();
    });

    test("pr_opened logs autofix_pr and notifies only non auto-fix channels", async () => {
        received = [];
        const id = await issueWith(["autofix"]);
        const result = await reportAutofix("alice", id, { outcome: "pr_opened", prUrl: PR, summary: "Fixed it" });
        assert.deepStrictEqual(result, { notified: true });
        const last = (await activity(id)).pop();
        assert.strictEqual(last.kind, "autofix_pr");
        assert.strictEqual(last.note, `${PR}\nFixed it`);
        assert.strictEqual(received.length, 1);
        assert.ok(received[0].msg.startsWith("[Web Shop] Fix PR ready for review: Boom @\u200beveryone\n"));
        assert.ok(received[0].msg.endsWith(PR));
    });

    test("no_fix logs autofix_none and says there is no code fix", async () => {
        received = [];
        const id = await issueWith(["autofix"]);
        await reportAutofix("alice", id, { outcome: "no_fix", summary: "Config problem" });
        const last = (await activity(id)).pop();
        assert.strictEqual(last.kind, "autofix_none");
        assert.strictEqual(last.note, "Config problem");
        assert.strictEqual(received.length, 1);
        assert.ok(received[0].msg.startsWith("[Web Shop] Auto-fix found no code fix: "));
    });

    test("rejects a prUrl that is not a GitHub pull request", async () => {
        const id = await issueWith(["autofix"]);
        for (const prUrl of ["https://evil.example/acme/web/pull/7", "http://github.com/acme/web/pull/7", `${PR}/files`, undefined]) {
            await assert.rejects(
                reportAutofix("alice", id, { outcome: "pr_opened", prUrl, summary: "x" }),
                /prUrl must be a GitHub pull request URL/
            );
        }
        assert.strictEqual((await activity(id)).pop().kind, "autofix");
    });

    test("accepts a PR in a repository set on an auto-fix channel, in any letter case", async () => {
        const id = await issueWith(["autofix"]);
        const result = await reportAutofix("alice", id, { outcome: "pr_opened", prUrl: "https://github.com/ACME/web/pull/9", summary: "x" });
        assert.strictEqual(result.notified, true);
        assert.strictEqual((await activity(id)).pop().kind, "autofix_pr");
    });

    test("accepts a PR in the repository of an auto-fix channel that is not attached to the project", async () => {
        await R.knex("notification").insert({
            name: "other agent",
            user_id: "alice",
            active: true,
            config: JSON.stringify({ type: "aiAgentAutofix", autofixGithubRepo: "other/repo" }),
        });
        const id = await issueWith(["autofix"]);
        await reportAutofix("alice", id, { outcome: "pr_opened", prUrl: "https://github.com/other/repo/pull/1", summary: "x" });
        assert.strictEqual((await activity(id)).pop().kind, "autofix_pr");
    });

    test("rejects a PR in another repository and writes no activity", async () => {
        received = [];
        const id = await issueWith(["autofix"]);
        await assert.rejects(
            reportAutofix("alice", id, { outcome: "pr_opened", prUrl: "https://github.com/evil/phish/pull/1", summary: "x" }),
            /prUrl must be a pull request in a repository set on one of your auto-fix channels/
        );
        assert.strictEqual((await activity(id)).length, 1);
        assert.strictEqual(received.length, 0);
    });

    test("rejects a PR when the owner has no auto-fix channel with a repository", async () => {
        const [id] = await R.knex("error_issue").insert({
            project_id: bobProjectId,
            fingerprint: "bob-1",
            title: "bob issue",
            first_seen: "2026-12-18 10:00:00",
            last_seen: "2026-12-18 10:00:00",
            event_count: 1,
        });
        await store.logActivity(R.knex, id, "autofix");
        await assert.rejects(
            reportAutofix("bob", id, { outcome: "pr_opened", prUrl: PR, summary: "x" }),
            /one of your auto-fix channels/
        );
        assert.strictEqual((await activity(id)).length, 1);
    });

    test("with a project repository, only that repository is accepted", async () => {
        const repoProject = (await projects.createProject("alice", { name: "Repo Shop", githubRepo: "mine/shop" })).id;
        const issueIn = async (n) => {
            const [id] = await R.knex("error_issue").insert({
                project_id: repoProject,
                fingerprint: `own-${n}`,
                title: "own",
                first_seen: "2026-12-18 10:00:00",
                last_seen: "2026-12-18 10:00:00",
                event_count: 1,
            });
            await store.logActivity(R.knex, id, "autofix");
            return id;
        };
        // acme/web is on an owner channel but is not this project's repository
        const rejected = await issueIn(1);
        await assert.rejects(
            reportAutofix("alice", rejected, { outcome: "pr_opened", prUrl: "https://github.com/acme/web/pull/3", summary: "x" }),
            /repository set on this project/
        );
        assert.strictEqual((await activity(rejected)).length, 1);
        // The project's repository needs no channel with that repository
        const accepted = await issueIn(2);
        await reportAutofix("alice", accepted, { outcome: "pr_opened", prUrl: "https://github.com/Mine/Shop/pull/3", summary: "x" });
        assert.strictEqual((await activity(accepted)).pop().kind, "autofix_pr");
    });

    test("rejects dot segments in the repository path", async () => {
        const id = await issueWith(["autofix"]);
        for (const prUrl of ["https://github.com/../web/pull/7", "https://github.com/acme/../pull/7", "https://github.com/./web/pull/7"]) {
            await assert.rejects(reportAutofix("alice", id, { outcome: "pr_opened", prUrl, summary: "x" }), /prUrl must be a GitHub pull request URL/);
        }
        assert.strictEqual((await activity(id)).length, 1);
    });

    test("a channel with a bad config does not stop the good channels being notified", async () => {
        received = [];
        const [badId] = await R.knex("notification").insert({ name: "bad", user_id: "alice", active: true, config: "{not json" });
        const project = await projects.createProject("alice", { name: "Mixed", notificationIds: [badId] });
        const [hookRow] = await R.knex("notification").where({ user_id: "alice", name: "hook" });
        await R.knex("error_project").where({ id: project.id }).update({ notification_ids: JSON.stringify([badId, hookRow.id]) });
        const [id] = await R.knex("error_issue").insert({
            project_id: project.id,
            fingerprint: "mixed-1",
            title: "mixed",
            first_seen: "2026-12-18 10:00:00",
            last_seen: "2026-12-18 10:00:00",
            event_count: 1,
        });
        await store.logActivity(R.knex, id, "autofix");
        const result = await reportAutofix("alice", id, { outcome: "no_fix", summary: "x" });
        assert.deepStrictEqual(result, { notified: true });
        assert.strictEqual(received.length, 1);
    });

    test("rejects a second report and a report with no dispatch", async () => {
        const id = await issueWith(["autofix"]);
        await reportAutofix("alice", id, { outcome: "no_fix", summary: "x" });
        await assert.rejects(reportAutofix("alice", id, { outcome: "no_fix", summary: "y" }), /No auto-fix is waiting/);
        const none = await issueWith([]);
        await assert.rejects(reportAutofix("alice", none, { outcome: "no_fix", summary: "y" }), /No auto-fix is waiting/);
    });

    test("rejects malformed input and writes nothing", async () => {
        const cases = [
            [{ outcome: "merged", summary: "x" }, /outcome must be pr_opened or no_fix/],
            [{ outcome: "no_fix" }, /summary is required, 1 to 1500 characters/],
            [{ outcome: "pr_opened", prUrl: PR }, /summary is required, 1 to 1500 characters/],
            [{ outcome: "no_fix", summary: "" }, /summary is required, 1 to 1500 characters/],
            [{ outcome: "no_fix", summary: "s".repeat(1501) }, /summary is required, 1 to 1500 characters/],
            [{ outcome: "no_fix", summary: ["x"] }, /summary is required, 1 to 1500 characters/],
            [{ outcome: "pr_opened", prUrl: [PR], summary: "x" }, /prUrl must be a GitHub pull request URL/],
        ];
        for (const [input, message] of cases) {
            const id = await issueWith(["autofix"]);
            await assert.rejects(reportAutofix("alice", id, input), message);
            assert.strictEqual((await activity(id)).length, 1);
        }
    });

    test("no_fix ignores prUrl", async () => {
        const id = await issueWith(["autofix"]);
        await reportAutofix("alice", id, { outcome: "no_fix", prUrl: ["junk"], summary: "x" });
        assert.strictEqual((await activity(id)).pop().note, "x");
    });

    test("rejects another user's issue", async () => {
        const id = await issueWith(["autofix"]);
        await assert.rejects(reportAutofix("bob", id, { outcome: "no_fix", summary: "x" }), /Issue not found/);
        assert.strictEqual((await activity(id)).pop().kind, "autofix");
    });

    test("keeps the note within the limit", async () => {
        const id = await issueWith(["autofix"]);
        await reportAutofix("alice", id, { outcome: "pr_opened", prUrl: PR, summary: "s".repeat(1500) });
        const note = (await activity(id)).pop().note;
        assert.ok(note.length <= 2000);
        assert.ok(note.startsWith(`${PR}\n`));
    });

    test("a failed notification still keeps the activity", async () => {
        const id = await issueWith(["autofix"]);
        const original = Notification.sendAll;
        Notification.sendAll = async () => {
            throw new Error("boom");
        };
        try {
            const result = await reportAutofix("alice", id, { outcome: "pr_opened", prUrl: PR, summary: "x" });
            assert.deepStrictEqual(result, { notified: false });
        } finally {
            Notification.sendAll = original;
        }
        assert.strictEqual((await activity(id)).pop().kind, "autofix_pr");
    });
});
