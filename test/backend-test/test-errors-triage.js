const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const { createIngest } = require("../../server/errors/ingest");
const { createAlerter } = require("../../server/errors/alerts");
const { isNoise, normalizeEvent } = require("../../server/errors/normalize");
const projects = require("../../server/errors/projects");
const rules = require("../../server/errors/rules");
const store = require("../../server/errors/store");
const { listReleases, recordRelease } = require("../../server/errors/triage");
const { getSuspects } = require("../../server/errors/suspects");

const testDb = new TestDB("./data/test-errors-triage");
const HOUR = 60 * 60 * 1000;

describe("error triage", () => {
    let project;
    let other;
    const alerts = [];
    const ingest = createIngest({
        alerter: createAlerter({ send: async (channels, message) => alerts.push({ channels, message }) }),
    });
    let serial = 0;

    const raw = (name, extra) => ({
        event_id: String(++serial).padStart(32, "0"),
        environment: "production",
        exception: { values: [{ type: name, value: name, stacktrace: { frames: [{ filename: "a.js", function: name }] } }] },
        ...extra,
    });
    const record = (name, extra, now) => store.recordEvent(project.id, normalizeEvent(raw(name, extra)), now);
    const read = async (id) => (await store.getIssue("alice", id)).issue;

    before(async () => {
        await testDb.create();
        for (const id of ["alice", "bob"]) {
            await R.knex("better_auth_user").insert({
                id,
                name: id,
                email: `${id}@example.com`,
                emailVerified: false,
                createdAt: new Date(),
                updatedAt: new Date(),
            });
        }
        for (const name of ["mail", "chat"]) {
            const isDefault = name === "mail";
            await R.knex("notification").insert({ name, user_id: "alice", active: true, is_default: isDefault, config: "{}" });
        }
        project = await projects.createProject("alice", { name: "Shop" });
        other = await projects.createProject("alice", { name: "Blog" });
    });

    after(() => testDb.destroy());

    test("priority starts from the level", async () => {
        const fatal = await record("Fatal", { level: "fatal" });
        const warning = await record("Warning", { level: "warning" });
        assert.strictEqual((await read(fatal.issueId)).priority, "high");
        assert.strictEqual((await read(warning.issueId)).priority, "low");
    });

    test("a burst far above the usual rate escalates once and raises the priority", async () => {
        const now = new Date();
        const { issueId } = await record("Burst", {}, new Date(now.getTime() - 48 * HOUR));
        const changes = [];
        for (let n = 0; n < 25; n++) {
            changes.push((await record("Burst", {}, now)).change);
        }
        assert.deepStrictEqual(changes.filter(Boolean), ["escalating"]);
        const issue = await read(issueId);
        assert.strictEqual(issue.priority, "high");
        assert.strictEqual(issue.escalating, true);
        assert.ok((await store.listIssues("alice", { escalating: true })).some((item) => item.id === issueId));
    });

    test("a young issue has no usual rate and does not escalate", async () => {
        const now = new Date();
        for (let n = 0; n < 25; n++) {
            const { change } = await record("Young", {}, now);
            assert.strictEqual(change, n === 0 ? "new" : null);
        }
    });

    test("an ignored issue comes back after the chosen number of events", async () => {
        const { issueId } = await record("Counted");
        await store.updateIssues("alice", [issueId], "ignored", { until: { events: 2 } });
        assert.strictEqual((await record("Counted")).change, null);
        assert.strictEqual((await record("Counted")).change, "woken");
        const issue = await read(issueId);
        assert.strictEqual(issue.status, "unresolved");
        assert.strictEqual(issue.ignoreAtCount, null);
    });

    test("an ignored issue comes back after the chosen time", async () => {
        const { issueId } = await record("Timed");
        await store.updateIssues("alice", [issueId], "ignored", { until: { hours: 5 } });
        assert.strictEqual((await record("Timed")).change, null);
        assert.strictEqual((await record("Timed", {}, new Date(Date.now() + 6 * HOUR))).change, "woken");
        await assert.rejects(store.updateIssues("alice", [issueId], "ignored", { until: { hours: 0 } }), /hours/);
    });

    test("the likely cause is a commit of the first release that changed a file in the stack", async () => {
        const [older, head, other] = ["a", "b", "c"].map((letter) => letter.repeat(40));
        const shop = await projects.createProject("alice", { name: "Suspects", githubRepo: "acme/shop" });
        await recordRelease(R.knex, shop.id, older);
        const frames = [
            { filename: "webpack-internal:///(ssr)/./node_modules/x/src/cart.ts", in_app: false },
            { filename: "webpack-internal:///(ssr)/./src/cart.ts", in_app: true },
        ];
        const value = { type: "E", value: "E", stacktrace: { frames } };
        const event = normalizeEvent(raw("E", { release: head, exception: { values: [value] } }));
        const { issueId } = await store.recordEvent(shop.id, event);

        const asked = [];
        const commit = (sha, message) => ({ sha, commit: { message, author: { name: "Ann" } } });
        const github = http.createServer((req, res) => {
            asked.push(req.url);
            const compare = { commits: [commit(other, "Docs"), commit(head, "Change cart")], files: [{ filename: "README.md" }, { filename: "src/cart.ts" }] };
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify(req.url.includes("/compare/") ? compare : [commit(head, "Change cart\n\nWhy"), commit(older, "Old")]));
        });
        await new Promise((resolve) => github.listen(0, "127.0.0.1", resolve));
        try {
            const without = await getSuspects("alice", issueId);
            assert.strictEqual(without.compareUrl, `https://github.com/acme/shop/compare/${older}...${head}`);
            assert.strictEqual(without.commits, null);
            process.env.STATUSBOARD_GITHUB_API = `http://127.0.0.1:${github.address().port}`;
            process.env.STATUSBOARD_GITHUB_TOKEN = "test";
            const { commits } = await getSuspects("alice", issueId);
            assert.deepStrictEqual(commits.map(({ sha, title, files }) => [sha, title, files]), [[head, "Change cart", ["src/cart.ts"]]]);
            assert.strictEqual(asked.length, 2);
            await getSuspects("alice", issueId);
            assert.strictEqual(asked.length, 2, "GitHub is asked once");
            await assert.rejects(getSuspects("bob", issueId), /not found/);
        } finally {
            delete process.env.STATUSBOARD_GITHUB_API;
            delete process.env.STATUSBOARD_GITHUB_TOKEN;
            github.close();
        }
    });

    test("resolved in the next release ignores versions already out and reopens for a newer one", async () => {
        await record("Shipped", { release: "1.0" });
        const { issueId } = await record("Shipped", { release: "1.1" });
        await store.updateIssues("alice", [issueId], "resolved", { nextRelease: true });
        assert.strictEqual((await record("Shipped", { release: "1.0" })).change, null);
        assert.strictEqual((await record("Shipped", { release: "1.1" })).change, null);
        assert.strictEqual((await record("Shipped", { release: "1.2" })).change, "regressed");
        const releases = await listReleases("alice", project.id);
        assert.deepStrictEqual(releases.map((item) => item.version).sort(), ["1.0", "1.1", "1.2"]);
        assert.strictEqual(releases.find((item) => item.version === "1.0").newIssues, 1);
        assert.deepStrictEqual(await listReleases("bob"), []);
    });

    test("merging moves everything to one issue, later events follow, and a split ends that", async () => {
        const a = await record("MergeA", { user: { id: 1 } });
        const b = await record("MergeB", { user: { id: 1 } });
        await record("MergeB", { user: { id: 2 } });
        await store.mergeIssues("alice", a.issueId, [b.issueId]);
        assert.strictEqual((await record("MergeB")).issueId, a.issueId);
        const detail = await store.getIssue("alice", a.issueId);
        assert.strictEqual(detail.issue.count, 4);
        assert.strictEqual(detail.issue.users, 2);
        assert.strictEqual(detail.daily.at(-1), 4);
        assert.strictEqual(detail.merged.length, 1);
        await store.splitIssue("alice", a.issueId, detail.merged[0].id);
        assert.strictEqual((await record("MergeB")).change, "new");
    });

    test("issues of two projects or of someone else cannot be merged", async () => {
        const a = await record("Mine");
        const b = await store.recordEvent(other.id, normalizeEvent(raw("Theirs")));
        await assert.rejects(store.mergeIssues("alice", a.issueId, [b.issueId]), /same project/);
        await assert.rejects(store.mergeIssues("bob", a.issueId, [b.issueId]), /not found/);
    });

    test("assignee and stage follow the work", async () => {
        const { issueId } = await record("Work");
        assert.strictEqual((await read(issueId)).stage, "triage");
        await store.setIssueFields("alice", [issueId], { assigneeId: "bob", priority: "low" });
        assert.strictEqual((await read(issueId)).stage, "fixing");
        await store.logActivity(R.knex, issueId, "autofix_pr", "https://github.com/a/b/pull/1\ndone");
        const issue = await read(issueId);
        assert.deepStrictEqual([issue.stage, issue.prUrl], ["pr", "https://github.com/a/b/pull/1"]);
        await store.updateIssues("alice", [issueId], "resolved");
        assert.strictEqual((await read(issueId)).stage, "watching");
        await assert.rejects(store.setIssueFields("bob", [issueId], { priority: "high" }), /not found/);
        await assert.rejects(store.setIssueFields("alice", [issueId], { assigneeId: "nobody" }), /Person/);
    });

    test("rules pick the channel, and an ignore rule silences", async () => {
        const [mail, chat] = await R.knex("notification").orderBy("id").select("id");
        const base = { triggers: ["new"], levels: [], environment: "", text: "", action: "notify" };
        await rules.saveRule("alice", project.id, { ...base, name: "Pay", text: "payment", notificationIds: [chat.id] });
        await rules.saveRule("alice", project.id, { ...base, name: "Noise", text: "boring", action: "ignore" });
        alerts.length = 0;
        const send = async (name) => {
            ingest.accept(project2(), raw(name));
            await ingest.drain();
            await new Promise((resolve) => setTimeout(resolve, 20));
        };
        const row = await R.knex("error_project").where({ id: project.id }).first();
        /** @returns {object} Project row as the router passes it */
        function project2() {
            return row;
        }
        await send("PaymentFailed");
        await send("BoringThing");
        await send("Else");
        assert.deepStrictEqual(
            alerts.map((alert) => alert.channels.map((channel) => channel.id)),
            [[chat.id], [mail.id]]
        );
        const ignored = await store.listIssues("alice", { status: "ignored", search: "BoringThing" });
        assert.strictEqual(ignored.length, 1);
        await assert.rejects(rules.saveRule("bob", project.id, { ...base, name: "x", action: "ignore" }), /not found/);
        await assert.rejects(
            rules.saveRule("alice", project.id, { ...base, name: "x", notificationIds: [999] }),
            /does not exist/
        );
    });

    test("feedback is linked to the issue of its event", async () => {
        const event = raw("WithFeedback");
        const { issueId } = await store.recordEvent(project.id, normalizeEvent(event));
        const row = await R.knex("error_project").where({ id: project.id }).first();
        ingest.acceptFeedback(row, {
            contexts: {
                feedback: { message: "It broke", name: "Ann", contact_email: "ann@example.com", associated_event_id: event.event_id },
            },
        });
        ingest.acceptFeedback(row, { contexts: {} });
        await ingest.drain();
        const { feedback } = await store.getIssue("alice", issueId);
        assert.deepStrictEqual([feedback.length, feedback[0].message], [1, "It broke"]);
        await store.clearOldErrors(0, new Date(Date.now() + 100 * 24 * HOUR));
        assert.strictEqual((await R.knex("error_feedback").count({ n: "*" }))[0].n, 0);
    });

    test("crawlers are noise in the browser but not on the server", () => {
        const headers = { "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" };
        const event = (platform) => normalizeEvent(raw("Bot", { platform, request: { headers } }));
        assert.strictEqual(isNoise(event("javascript")), true);
        assert.strictEqual(isNoise(event("node")), false);
    });
});
