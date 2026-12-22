# Runners and CI Run Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Statusboard a Runners area that shows the self-hosted GitHub Actions laptop and a history of every CI job that ran on it, with time waited, duration, CPU time and peak memory per job.

**Architecture:** GitHub sends signed `workflow_job` webhooks to a new raw-body endpoint, which keeps one `ci_run` row per job. The existing agent keeps reporting host metrics every 30 seconds. When a job completes, the server reads the host series for the job's window and writes the totals and a copy of the samples onto the run row. All derived numbers (usual duration, slow, heavy, attention rules, capacity) are computed on read. The web app gets a `/runners` area built from the existing server components.

**Tech Stack:** Node, Express, Socket.io, knex on SQLite (`redbean-node`'s `R.knex`), Vue 3, chart.js 4 with vue-chartjs 5, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-22-runner-ci-tracking-design.md`. Visual reference: `docs/superpowers/specs/2026-12-22-runner-ci-tracking-mockups.html`. Read both before any task.

## Global Constraints

- No agent changes. No GitHub token stored. Nothing installed on or changed in the runner.
- Repo, branch and job names never reach a public status page. The webhook endpoint answers nothing on GET.
- Payload strings are untrusted: cap them on write, render them with text interpolation only. No `v-html` anywhere in this work.
- All `ci_run` timestamps are unix seconds stored as integers, like `server_metric.ts`.
- Constants, defined once in `server/ci/constants.js` and imported: `USUAL_WINDOW = 20`, `USUAL_MIN = 5`, `SLOW_FACTOR = 1.5`, `HEAVY_SHARE = 0.8`, `WAIT_FLAG_SEC = 120`, `STALE_SEC = 21600`, `SAMPLE_CAP = 240`, `PAGE_SIZE = 50`, `MAX_WEBHOOK_BYTES = 1048576`, `LATE_SEC = 7200`.
- A "job" for comparison is the triple (`repo`, `workflow_name`, `job_name`).
- UI follows `DESIGN_SYSTEM.md` and the tokens in `src/assets/ui/theme.css`. Reuse `src/components/ui/*` and `src/components/servers/*`. Before editing any `.vue` or style, invoke the `design-taste-frontend` skill; the project's design system outranks it.
- Colour means state only: passed uses the up colour on its icon, slow and waiting use pending, failed and heavy use down, running uses the accent. Status is always icon plus text. Numbers use the mono font with tabular figures.
- Every list has empty, loading (`Skeleton`) and error states, like `src/pages/Servers.vue`.
- UI strings go in `src/lang/en.json` with the English text as the key, as the file already does. No em-dashes or en-dashes in any string, comment, commit message or doc.
- Roles: every new socket event is listed in `server/team/gate.js` (read events in `READ`, setup and secret events in `ADMIN`). `test/backend-test/test-team.js` fails if one is missing.
- Machine load: run only the test file a task names, serially. Lint only the files a task touched. Run `npm run build` only where a task says so. Leave no dev server, watcher or browser running.
- Git: all work happens in the worktree `.claude/worktrees/runners-ci` on the local branch `runners-ci`, cut from `development`. The main checkout holds someone else's uncommitted work (it touches `server/team/gate.js`, `src/lang/en.json` and `test/backend-test/test-team.js` among others): never edit, stage, stash or switch branches there. Commit once per task with a `feat:` or `test:` message and no attribution lines. Never push. Never merge into `development`; the owner does that, and will meet small conflicts in those three files.
- Production: no deploy and no migration on the VPS from this plan. See Rollout.

Test command used throughout (replace the file name):

```bash
npx cross-env TEST_BACKEND=1 node --import=tsx --test --test-reporter=spec test/backend-test/test-ci-runs.js
```

## Decisions a reader must know

- **Whole-machine numbers.** Per-run CPU and memory come from the host series (scope 0, res 0) for the job's window. One job runs at a time, so this is the job plus idle background. `shortcut: wrong with parallel jobs or a second runner on one machine, upgrade to per-job cgroup accounting then.`
- **A stored host row with bucket `ts` covers `[ts - 15, ts + 15)`.** The agent's CPU figure is the average since its previous sample and the server floors `ts` to 30 seconds, so centring the row keeps the error under 15 seconds.
- **A runner machine is a `server` row with a non-null `runner_name`.** An empty string means "added as a runner, name not confirmed yet" and matches no webhook.
- **The webhook answers 401 for every failure to authenticate:** unknown server id, server that is not a runner, no secret, missing or wrong signature. It never says which.
- **Queued events carry a `started_at` equal to their creation time.** Only `in_progress` and `completed` events may set `started_at`.
- **The webhook URL is built in the browser** from `$root.info.primaryBaseURL || window.location.origin`, like the agent install command in `src/pages/ServerNew.vue`.

## Review Focus

1. A job that ran on a GitHub-hosted or another runner reaches the org webhook: it must leave no row. Pinned in Task 3.
2. The agent is offline for a whole job: the run shows "No resource data", never zeros and never a crash. Pinned in Tasks 5 and 6.
3. A job shorter than one sample, or with zero duration: totals come from the one overlapping row and average cores is null, not a division by zero. Pinned in Tasks 5 and 8.
4. Hostile or huge payload strings (a 10 000 character job name, markup in a branch name, an `html_url` that is not GitHub): capped, stored as text, and a non-GitHub link is dropped. Pinned in Task 3.
5. The secret is rotated while GitHub still signs with the old one: deliveries get 401 and the connection shows "Waiting for GitHub" again. Pinned in Task 4.

## File Structure

| File | Responsibility |
|---|---|
| `db/knex_migrations/2027-01-02-0000-ci-runs.js` | `server` runner columns and the `ci_run` table |
| `server/ci/constants.js` | The constants above |
| `server/ci/runners.js` | Runner settings on a server: name, labels, webhook secret, verified flag |
| `server/ci/runs.js` | Turning one `workflow_job` event into a `ci_run` change |
| `server/ci/totals.js` | Per-run totals and samples from the host series |
| `server/ci/queries.js` | Reads: run list, one run, summary, derived numbers, retention |
| `server/ci/overview.js` | Phase 2: running job, queue estimates, timeline lanes |
| `server/ci/attention.js` | Phase 3: the four needs-attention rules |
| `server/ci/aggregates.js` | Phases 3 and 4: repo, workflow and capacity aggregates |
| `server/routers/github-webhook-router.js` | The signed raw-body endpoint |
| `server/socket-handlers/ci-socket-handler.js` | Socket events for the Runners area |
| `src/util-runners.js` | Pure view helpers (state, labels, ratios, URL) |
| `src/components/runners/*.vue` | `RunnersNav`, `RunRow`, `RunChart`, `LaneRow`, `GithubConnection`, later `RunningNow`, `RunTimeline`, `AttentionList`, `BusyHeatmap` |
| `src/pages/Runners*.vue`, `src/pages/RunnerRun.vue` | One page per route |
| `test/ci-events.js` | Shared payload builder for tests |
| `test/backend-test/test-ci-*.js`, `test-runners-util.js` | One test file per module |

---

# Phase 1: machines, webhook, runs

### Task 1: Schema

**Files:**
- Create: `db/knex_migrations/2027-01-02-0000-ci-runs.js`. The main checkout holds an uncommitted `2027-01-01-0000-error-views.js` from other work, so this one is dated after it.
- Test: `test/backend-test/test-ci-migration.js`

**Interfaces:**
- Produces: `server.runner_name` string(100) nullable, `server.runner_labels` string(500) nullable, `server.webhook_secret` text nullable, `server.webhook_verified_at` datetime nullable.
- Produces: table `ci_run`: `id` increments; `server_id` unsigned, not null, references `server.id`, `CASCADE`; `job_id` bigInteger not null; `repo` string(200) not null; `workflow_name` string(200) not null default `""`; `job_name` string(200) not null; `run_id` bigInteger null; `run_attempt` integer null; `head_branch` string(255) null; `head_sha` string(40) null; `html_url` string(500) null; `status` string(20) not null; `conclusion` string(20) null; `queued_at`, `started_at`, `completed_at` integer null; `cpu_seconds` float null; `mem_peak` bigInteger null; `mem_total` bigInteger null; `metrics_final` boolean not null default false; `samples` mediumtext null; `steps` mediumtext null. Unique (`server_id`, `job_id`) named `ci_run_job`. Indexes (`server_id`, `started_at`) named `ci_run_server_started` and (`repo`, `workflow_name`, `job_name`, `started_at`) named `ci_run_job_started`.

- [ ] **Step 1: Write the failing test**, following `test/backend-test/test-servers-migration.js` for setup.

```js
test("server has the runner columns and ci_run exists", async () => {
    for (const column of ["runner_name", "runner_labels", "webhook_secret", "webhook_verified_at"]) {
        assert.strictEqual(await R.knex.schema.hasColumn("server", column), true, column);
    }
    assert.strictEqual(await R.knex.schema.hasTable("ci_run"), true);
});
test("a job id is unique per server and runs go when the server goes", async () => {
    // insert user alice, a server, one ci_run { job_id: 4821, repo: "o/r", job_name: "Test", status: "queued" }
    await assert.rejects(() => R.knex("ci_run").insert({ server_id, job_id: 4821, repo: "o/r", job_name: "Test", status: "queued" }));
    await R.knex("server").where({ id: server_id }).del();
    assert.strictEqual((await R.knex("ci_run").count({ n: "*" }).first()).n, 0);
});
```

- [ ] **Step 2: Run it.** Expected: FAIL, `runner_name` missing.
- [ ] **Step 3: Write the migration** with `exports.up` and `exports.down`, in the style of `db/knex_migrations/2026-12-20-0000-server-monitoring.js`.
- [ ] **Step 4: Run it.** Expected: PASS, 2 tests.
- [ ] **Step 5: Commit** `feat: add runner columns and the ci_run table`.

### Task 2: Runner settings on a server

**Files:**
- Create: `server/ci/constants.js`, `server/ci/runners.js`
- Modify: `server/servers/servers.js` (`createServer`), `server/servers/metrics.js` (`getFleet`, `getServerDetail`)
- Test: `test/backend-test/test-ci-runners.js`

**Interfaces:**
- Produces, from `server/ci/runners.js`:
  - `detectRunnerName(snapshot: object[]): ?string`. From a workload named `actions.runner.<scope>.<name>.service`, the last dot-free segment before `.service`.
  - `parseLabels(raw: string | string[]): string[]`. Trimmed, lower-cased, de-duplicated, at most 20 labels of at most 50 characters. Throws `Error("Add at least one label")` when empty.
  - `labelsMatch(requested: unknown, runnerLabels: string[]): boolean`. True when `requested` is a non-empty array and every entry, lower-cased, is in `runnerLabels`.
  - `getRunnerSetup(userId, serverId): Promise<{ runnerName: string, labels: string[], detectedName: ?string, verified: boolean, webhookSecret: ?string }>`
  - `saveRunner(userId, serverId, { runnerName, labels }): Promise<{ webhookSecret: string }>`. Name 1 to 100 characters after trim, else `Error("Enter the runner name")`. Creates a secret on first save: `crypto.randomBytes(32).toString("hex")`, stored with `betterAuthEncrypt` from `server/better-auth`.
  - `rotateWebhookSecret(userId, serverId): Promise<{ webhookSecret: string }>`. Also sets `webhook_verified_at` to null.
  - `loadWebhookSecret(serverRow): Promise<?string>`. Decrypts with `betterAuthDecrypt`; null when none.
  - `markVerified(serverId): Promise<void>`
- Changes: `createServer(userId, { name, runner })` stores `runner_name: ""` and `runner_labels: "self-hosted,linux,x64"` when `runner === true`.
- Changes: `getFleet(userId, nowSec, { kind = "all" } = {})` with `kind` one of `"all"`, `"servers"`, `"runners"`, anything else is `"all"`. It filters the rows before totals are computed and adds `runner: boolean` to every server. `getServerDetail` adds `runnerName: ?string` (null for a plain server) and `ciRunCount: number`.

- [ ] **Step 1: Write the failing tests.** Setup as in `test/backend-test/test-servers-crud.js`.

```js
test("detectRunnerName reads the runner's unit", () => {
    assert.strictEqual(detectRunnerName([{ kind: "unit", name: "actions.runner.digibranders.digibranders-ubuntu-01.service" }]), "digibranders-ubuntu-01");
    assert.strictEqual(detectRunnerName([{ kind: "unit", name: "nginx.service" }]), null);
});
test("labels are normalised and matched as a subset without case", () => {
    assert.deepStrictEqual(parseLabels(" Self-Hosted, linux ,X64,linux"), ["self-hosted", "linux", "x64"]);
    assert.throws(() => parseLabels(" , "), { message: "Add at least one label" });
    assert.strictEqual(labelsMatch(["self-hosted", "Linux"], ["self-hosted", "linux", "x64"]), true);
    assert.strictEqual(labelsMatch(["ubuntu-latest"], ["self-hosted", "linux", "x64"]), false);
    assert.strictEqual(labelsMatch([], ["self-hosted"]), false);
    assert.strictEqual(labelsMatch(null, ["self-hosted"]), false);
});
test("saveRunner keeps the secret encrypted and stable, rotate replaces it and clears verified", async () => {
    // create a server for alice
    const first = await saveRunner("alice", id, { runnerName: " digi-01 ", labels: "self-hosted,linux" });
    assert.match(first.webhookSecret, /^[0-9a-f]{64}$/);
    const row = await R.knex("server").where({ id }).first();
    assert.strictEqual(row.runner_name, "digi-01");
    assert.notStrictEqual(row.webhook_secret, first.webhookSecret);
    assert.strictEqual((await saveRunner("alice", id, { runnerName: "digi-01", labels: "self-hosted" })).webhookSecret, first.webhookSecret);
    await markVerified(id);
    assert.strictEqual((await getRunnerSetup("alice", id)).verified, true);
    const rotated = await rotateWebhookSecret("alice", id);
    assert.notStrictEqual(rotated.webhookSecret, first.webhookSecret);
    assert.strictEqual((await getRunnerSetup("alice", id)).verified, false);
    await assert.rejects(() => getRunnerSetup("bob", id), { message: "Server not found" });
});
test("the fleet can be cut to servers or runners and totals follow", async () => {
    // alice has one plain server and one created with { runner: true }
    assert.strictEqual((await metrics.getFleet("alice", nowSec)).servers.length, 2);
    const servers = await metrics.getFleet("alice", nowSec, { kind: "servers" });
    assert.deepStrictEqual(servers.servers.map((s) => s.runner), [false]);
    assert.strictEqual(servers.totals.total, 1);
    assert.deepStrictEqual((await metrics.getFleet("alice", nowSec, { kind: "runners" })).servers.map((s) => s.runner), [true]);
});
test("the secret never leaves through the fleet or the server detail", async () => {
    // after saveRunner on alice's runner
    const out = JSON.stringify([await metrics.getFleet("alice", nowSec), await metrics.getServerDetail("alice", id, nowSec)]);
    assert.strictEqual(out.includes("webhook_secret") || out.includes("webhookSecret") || out.includes(secret), false);
});
```

- [ ] **Step 2: Run it.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** `requireServer` from `server/servers/servers.js` does the ownership check. Labels are stored comma-joined.
- [ ] **Step 4: Run it**, then `test/backend-test/test-servers-metrics.js` and `test-servers-crud.js` to confirm the changed functions still pass. Expected: PASS.
- [ ] **Step 5: Commit** `feat: add runner settings to servers`.

### Task 3: Webhook event rules

**Files:**
- Create: `server/ci/runs.js`, `test/ci-events.js`
- Test: `test/backend-test/test-ci-runs.js`

**Interfaces:**
- Consumes: `labelsMatch`, `parseLabels` from Task 2.
- Produces: `applyWorkflowJob(serverRow, payload): Promise<"stored" | "deleted" | "ignored">`, where `serverRow` is a raw `server` row.
- Produces, from `test/ci-events.js`: `jobEvent(action, job = {}, repo = "digibranders/brandbasket-platform")`, returning `{ action, repository: { full_name: repo }, workflow_job: { id: 4821, run_id: 77, run_attempt: 1, workflow_name: "CI", name: "Lint, typecheck, test, build", head_branch: "fix/cart-totals", head_sha: "a".repeat(40), html_url: "https://github.com/digibranders/brandbasket-platform/actions/runs/77/job/4821", status: action, conclusion: null, labels: ["self-hosted", "Linux", "X64"], runner_name: null, created_at: "2026-12-22T08:29:00Z", started_at: "2026-12-22T08:29:00Z", completed_at: null, steps: [], ...job } }`.

Rules, in this order:

1. `payload.workflow_job.id` not a positive safe integer, or `repository.full_name` not a string: `"ignored"`.
2. `action` `queued`: `"ignored"` unless `labelsMatch(job.labels, parseLabels(serverRow.runner_labels))`. Otherwise upsert with status `queued`.
3. `action` `in_progress`: when `job.runner_name === serverRow.runner_name` and that name is not empty, upsert with status `in_progress` and `started_at`. Otherwise delete this job's row for this server and return `"deleted"` (`"ignored"` when there was none).
4. `action` `completed`: same runner test. On a match upsert status `completed`, `conclusion`, `started_at`, `completed_at`, `steps`. Otherwise delete as in rule 3.
5. Any other action: `"ignored"`.

Upsert rules: `queued_at` comes from `created_at` on every event. Status only moves forward in the order `queued`, `in_progress`, `completed`. An incoming null never replaces a stored non-null value. ISO times become unix seconds, and an unparseable time is null. Caps: `repo`, `workflow_name`, `job_name` 200; `head_branch` 255; `head_sha` 40; `conclusion` 20. `html_url` is kept only when it starts with `https://github.com/` and is at most 500 characters. `steps` is stored as JSON `[{ name, number, conclusion, startedAt, completedAt }]`, at most 100 steps, names capped at 200.

- [ ] **Step 1: Write the failing tests.** Before: user alice and one server with `runner_name: "digi-01"`, `runner_labels: "self-hosted,linux,x64"`. Use `const run = () => R.knex("ci_run").where({ job_id: 4821 }).first()` and clear `ci_run` between tests.

```js
test("a queued job for these labels is stored without a start time", async () => {
    assert.strictEqual(await applyWorkflowJob(server, jobEvent("queued")), "stored");
    const row = await run();
    assert.strictEqual(row.status, "queued");
    assert.strictEqual(row.queued_at, Date.parse("2026-12-22T08:29:00Z") / 1000);
    assert.strictEqual(row.started_at, null);
    assert.strictEqual(row.repo, "digibranders/brandbasket-platform");
});
test("a job for a hosted runner or with no labels leaves no row", async () => {
    assert.strictEqual(await applyWorkflowJob(server, jobEvent("queued", { labels: ["ubuntu-latest"] })), "ignored");
    assert.strictEqual(await applyWorkflowJob(server, jobEvent("queued", { labels: [] })), "ignored");
    assert.strictEqual(await applyWorkflowJob(server, jobEvent("completed", { runner_name: "GitHub Actions 12", conclusion: "success" })), "ignored");
    assert.strictEqual(await run(), undefined);
});
test("in_progress on this runner starts the run, on another runner removes it", async () => {
    await applyWorkflowJob(server, jobEvent("queued"));
    await applyWorkflowJob(server, jobEvent("in_progress", { runner_name: "digi-01", started_at: "2026-12-22T08:32:04Z" }));
    assert.strictEqual((await run()).started_at, Date.parse("2026-12-22T08:32:04Z") / 1000);
    assert.strictEqual(await applyWorkflowJob(server, jobEvent("in_progress", { runner_name: "other" })), "deleted");
    assert.strictEqual(await run(), undefined);
});
test("completed stores the result and steps, and works without earlier events", async () => {
    await applyWorkflowJob(server, jobEvent("completed", { runner_name: "digi-01", conclusion: "success", started_at: "2026-12-22T08:32:04Z", completed_at: "2026-12-22T08:41:06Z",
        steps: [{ name: "Test", number: 6, conclusion: "success", started_at: "2026-12-22T08:35:00Z", completed_at: "2026-12-22T08:40:18Z" }] }));
    const row = await run();
    assert.strictEqual(row.status, "completed");
    assert.strictEqual(row.conclusion, "success");
    assert.strictEqual(row.completed_at - row.started_at, 542);
    assert.deepStrictEqual(JSON.parse(row.steps)[0], { name: "Test", number: 6, conclusion: "success", startedAt: 1797928500, completedAt: 1797928818 });
});
test("a job cancelled while queued is removed", async () => {
    await applyWorkflowJob(server, jobEvent("queued"));
    assert.strictEqual(await applyWorkflowJob(server, jobEvent("completed", { conclusion: "cancelled" })), "deleted");
});
test("a repeated or late event never moves a run backwards or blanks a field", async () => {
    const done = jobEvent("completed", { runner_name: "digi-01", conclusion: "failure", started_at: "2026-12-22T08:32:04Z", completed_at: "2026-12-22T08:34:52Z" });
    await applyWorkflowJob(server, done);
    await applyWorkflowJob(server, done);
    await applyWorkflowJob(server, jobEvent("in_progress", { runner_name: "digi-01", started_at: "2026-12-22T08:32:04Z" }));
    await applyWorkflowJob(server, jobEvent("queued", { head_branch: null }));
    const rows = await R.knex("ci_run").where({ job_id: 4821 });
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].status, "completed");
    assert.strictEqual(rows[0].conclusion, "failure");
    assert.strictEqual(rows[0].head_branch, "fix/cart-totals");
});
test("hostile strings are capped and a link that is not GitHub is dropped", async () => {
    await applyWorkflowJob(server, jobEvent("queued", { name: "x".repeat(10000), head_branch: "<img src=x onerror=1>", html_url: "javascript:alert(1)", workflow_name: null, run_attempt: null }));
    const row = await run();
    assert.strictEqual(row.job_name.length, 200);
    assert.strictEqual(row.head_branch, "<img src=x onerror=1>");
    assert.strictEqual(row.html_url, null);
    assert.strictEqual(row.workflow_name, "");
});
test("a server added as a runner but not named yet matches nothing", async () => {
    assert.strictEqual(await applyWorkflowJob({ ...server, runner_name: "" }, jobEvent("in_progress", { runner_name: "" })), "ignored");
});
```

Compute the two step timestamps in the test with `Date.parse(...) / 1000` if the literals above do not match.

- [ ] **Step 2: Run it.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement `applyWorkflowJob`.** Read the stored row, merge by the upsert rules, write with `insert(...).onConflict(["server_id", "job_id"]).merge()`.
- [ ] **Step 4: Run it.** Expected: PASS, 8 tests.
- [ ] **Step 5: Commit** `feat: turn workflow_job events into ci_run rows`.

### Task 4: The webhook endpoint

**Files:**
- Create: `server/routers/github-webhook-router.js`
- Modify: `server/routers/server-agent-router.js` (export `readRawBody` and `BodyTooLargeError`), `server/server.js` (mount directly after `createServerAgentRouter`, before `express.json()`)
- Test: `test/backend-test/test-ci-webhook.js`

**Interfaces:**
- Consumes: `applyWorkflowJob`, `loadWebhookSecret`, `markVerified`, `readRawBody`, `BodyTooLargeError`.
- Produces: `createGithubWebhookRouter({ onChange = () => undefined, now = Date.now }): express.Router` with one route, `POST /api/github/webhook/:serverId`. `onChange(userId, serverId)` is called after a `"stored"` or `"deleted"` result.
- In `server/server.js`: `app.use(createGithubWebhookRouter({ onChange: (userId, serverId) => io.to(userId).emit("ciRunsChanged", serverId) }))`.

Behaviour, in order: body over `MAX_WEBHOOK_BYTES` gives 413. Server row missing, `runner_name` null, no secret, or `X-Hub-Signature-256` not equal to `"sha256=" + HMAC-SHA256(secret, rawBody)` in hex gives 401 `{ ok: false }`. Compare with `crypto.timingSafeEqual` after a length check. Failed attempts are counted per client IP per minute exactly as `server-agent-router.js` does for bad tokens, 60 a minute, then 429. After the signature passes: event `ping` calls `markVerified` and answers 200; event `workflow_job` parses the JSON (400 when invalid), calls `markVerified` when not yet verified, calls `applyWorkflowJob` and answers 202; any other event answers 204.

- [ ] **Step 1: Write the failing tests.** Build the app as `test/backend-test/test-servers-ingest.js` does. Helper `post(body, { event = "workflow_job", secret = good, id = serverId, sign = true })` signs `JSON.stringify(body)`.

```js
test("a signed ping marks the runner connected", /* 200, getRunnerSetup(...).verified === true */);
test("a signed workflow_job is stored and announced", /* 202, one ci_run row, onChange called with ("alice", serverId) */);
test("a wrong, missing or malformed signature is refused", /* 401 for secret "nope", for sign:false, for header "sha256=zz" */);
test("an unknown server and a plain server look the same as a bad signature", /* 401 for id 99999 and for a server with runner_name null */);
test("after the secret is rotated the old one is refused and the runner waits again", /* 401 with old secret, verified === false, 200 ping with new secret */);
test("other events are accepted and ignored", /* event "push" gives 204 and no row */);
test("a body over one megabyte is refused", /* 413 */);
test("signed but invalid JSON is a bad request", /* 400 */);
test("GET answers nothing", /* 404 */);
test("the 61st bad signature in a minute is rate limited", /* 429, fixed clock via now */);
```

- [ ] **Step 2: Run it.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement the router and mount it.**
- [ ] **Step 4: Run it**, then `test/backend-test/test-servers-ingest.js` for the changed exports. Expected: PASS.
- [ ] **Step 5: Commit** `feat: accept signed GitHub workflow_job webhooks`.

### Task 5: Per-run totals

**Files:**
- Create: `server/ci/totals.js`
- Modify: `server/server.js` (the `createServerIngest` `onChange` callback also calls `finalizeRuns(serverId)`, emits `ciRunsChanged` with the server id to the owner's room when it returns more than 0, and logs a rejection with `log.error("ci", ...)`)
- Test: `test/backend-test/test-ci-totals.js`

**Interfaces:**
- Produces: `computeTotals(run: { started_at: number, completed_at: number }, rows: { ts, cpu, mem, mem_total }[]): ?{ cpuSeconds: number, memPeak: number, memTotal: ?number, samples: number[][] }`. `cpu` is millicores. A row covers `[ts - 15, ts + 15)`. `cpuSeconds` is the sum of `cpu / 1000 * overlapSeconds`. `memPeak` is the highest `mem` among rows that overlap. `memTotal` is the last non-null `mem_total` among them. `samples` is `[ts, cpu, mem]` for those rows, thinned evenly to `SAMPLE_CAP` keeping the first and last. Returns null when no row overlaps.
- Produces: `finalizeRuns(serverId, nowSec = Math.floor(Date.now() / 1000)): Promise<number>`, the number of runs finalised. It takes runs of that server with status `completed` and `metrics_final` false, and finalises one when `server.last_seq >= completed_at` or `completed_at < nowSec - LATE_SEC`. It reads `server_metric` rows with `scope: 0`, `res: 0` and `ts` between `started_at - 15` and `completed_at + 15`, writes `cpu_seconds`, `mem_peak`, `mem_total`, `samples`, and sets `metrics_final` true. When `computeTotals` returns null the totals stay null and `metrics_final` is still set.
- Produces: `finalizeAllRunners(nowSec): Promise<void>`, which calls `finalizeRuns` for every server with a non-null `runner_name`.

- [ ] **Step 1: Write the failing tests.**

```js
const rows = [990, 1020, 1050, 1080].map((ts, i) => ({ ts, cpu: [4000, 2000, 2000, 8000][i], mem: [3e9, 5e9, 4e9, 9e9][i], mem_total: 8e9 }));
test("totals prorate the edge rows and ignore rows outside the run", () => {
    const totals = computeTotals({ started_at: 1000, completed_at: 1060 }, rows);
    assert.strictEqual(totals.cpuSeconds, 130);      // 4 x 5 + 2 x 30 + 2 x 25
    assert.strictEqual(totals.memPeak, 5e9);
    assert.strictEqual(totals.memTotal, 8e9);
    assert.deepStrictEqual(totals.samples.map((s) => s[0]), [990, 1020, 1050]);
});
test("a run shorter than one sample rests on that sample", () => {
    assert.strictEqual(computeTotals({ started_at: 1022, completed_at: 1026 }, rows).cpuSeconds, 8);
    assert.strictEqual(computeTotals({ started_at: 1022, completed_at: 1022 }, rows), null);
});
test("no overlapping rows means no totals", () => {
    assert.strictEqual(computeTotals({ started_at: 5000, completed_at: 5060 }, rows), null);
});
test("long runs keep at most 240 samples with both ends", () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({ ts: i * 30, cpu: 1000, mem: 1e9, mem_total: 8e9 }));
    const { samples } = computeTotals({ started_at: 0, completed_at: 30000 }, many);
    assert.strictEqual(samples.length, 240);
    assert.strictEqual(samples[0][0], 0);
    assert.strictEqual(samples[239][0], 29970);
});
test("finalizeRuns waits for a sample past the end, then writes once", async () => {
    // completed run 1000..1060, host rows as above, server.last_seq 1050
    assert.strictEqual(await finalizeRuns(serverId, 1100), 0);
    await R.knex("server").where({ id: serverId }).update({ last_seq: 1080 });
    assert.strictEqual(await finalizeRuns(serverId, 1100), 1);
    const row = await R.knex("ci_run").first();
    assert.strictEqual(row.cpu_seconds, 130);
    assert.strictEqual(Boolean(row.metrics_final), true);
    assert.strictEqual(await finalizeRuns(serverId, 1100), 0);
});
test("an agent that was offline leaves a final run with no resource data", async () => {
    // completed run 1000..1060, no host rows, server.last_seq 0
    assert.strictEqual(await finalizeRuns(serverId, 1060 + 7201), 1);
    const row = await R.knex("ci_run").first();
    assert.strictEqual(row.cpu_seconds, null);
    assert.strictEqual(row.mem_peak, null);
});
```

- [ ] **Step 2: Run it.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the three functions and the one-line wiring in `server/server.js`.
- [ ] **Step 4: Run it.** Expected: PASS, 6 tests.
- [ ] **Step 5: Commit** `feat: compute per-run CPU and memory from the host series`.

### Task 6: Run queries and derived numbers

**Files:**
- Create: `server/ci/queries.js`
- Test: `test/backend-test/test-ci-queries.js`

**Interfaces:**
- Produces: `usualFor(durations: number[]): ?number`. Median, null under `USUAL_MIN` values.
- Produces `PublicRun`: `{ id, serverId, serverName, repo, workflowName, jobName, branch, sha, htmlUrl, status, conclusion, stale, queuedAt, startedAt, completedAt, waitSeconds, durationSeconds, cpuSeconds, memPeak, memTotal, metricsFinal, usualSeconds, slow, heavy, waited }`. `stale` is true for status `in_progress` with `startedAt < nowSec - STALE_SEC`. `waitSeconds` is `startedAt - queuedAt`, null when either is missing. `durationSeconds` is `completedAt - startedAt`, null until completed. `usualSeconds` is `usualFor` of the durations of the last `USUAL_WINDOW` runs of the same job with conclusion `success` that started before this run. `slow` is `durationSeconds > SLOW_FACTOR * usualSeconds`. `heavy` is `memPeak >= HEAVY_SHARE * memTotal`. `waited` is `waitSeconds > WAIT_FLAG_SEC`. A flag is false when an input is null.
- Produces: `listRuns(userId, { serverId, repo, result, sort = "time", dir = "desc", page = 1 } = {}, nowSec): Promise<{ runs: PublicRun[], total: number, repos: string[] }>`. `result` is one of `success`, `failure`, `cancelled`, `running`, `queued`. `sort` is one of `time` (start, else queue time), `duration`, `cpu`, `mem`, `wait`; nulls last. `PAGE_SIZE` rows a page. `repos` is every repo the user has runs for, sorted. Unknown option values fall back to the defaults.
- Produces: `getRun(userId, runId, nowSec): Promise<{ run: PublicRun & { runId, runAttempt, cpuCount: ?number, samples: number[][], steps: { name, number, conclusion, seconds, usualSeconds, slow }[], history: { id, startedAt, durationSeconds, conclusion }[] } }>`. Throws `Error("Run not found")`. A step's `usualSeconds` uses the same step name in the same 20 runs. `history` is the last 20 runs of the job up to and including this one, oldest first. `cpuCount` comes from `facts.cpu_count` on the server, as `server/servers/metrics.js` reads it.
- Produces: `getSummary(userId, nowSec): Promise<{ running: number, queued: number, today: { runs: number, failed: number }, recent: PublicRun[] }>`. "Today" is the last 24 hours. `recent` is the newest 5.
- Produces: `clearOldCiRuns(keepDays): Promise<void>`. Deletes runs whose latest known time is older than `keepDays`; below 1 keeps everything, like `clearOldOutages` in `server/outages/queries.js`.

Every query joins `server` and filters `server.user_id = userId`.

- [ ] **Step 1: Write the failing tests.** Seed with a helper `addRun({ job_id, startedAt, seconds, conclusion = "success", memPeak, queuedAt, repo, jobName })` that inserts a completed row for alice's runner (`mem_total` 8e9).

```js
test("usualFor is a median and needs five runs", () => {
    assert.strictEqual(usualFor([1, 2, 3, 4]), null);
    assert.strictEqual(usualFor([50, 10, 30, 20, 40]), 30);
    assert.strictEqual(usualFor([10, 20, 30, 40, 50, 60]), 35);
});
test("a run is slow against the successful runs before it, and failures do not count", async () => {
    // five successes of 240 s, one failure of 30 s, then one success of 542 s
    const { runs } = await listRuns("alice", {}, nowSec);
    assert.strictEqual(runs[0].usualSeconds, 240);
    assert.strictEqual(runs[0].slow, true);
    assert.strictEqual(runs[1].slow, false);
    assert.strictEqual(runs.at(-1).usualSeconds, null);   // the first run has no history
});
test("heavy and waited use 80 percent of RAM and two minutes", async () => {
    // memPeak 6.4e9 is heavy, 6.3e9 is not; waits of 121 s and 120 s
});
test("filters, sorting and paging", async () => {
    // result: "failure" returns only the failure; repo filter; sort "duration" desc puts 542 first;
    // 60 runs give page 1 with 50, page 2 with 10, total 60; sort: "nonsense" behaves like "time"
});
test("another user sees nothing and cannot open a run", async () => {
    assert.strictEqual((await listRuns("bob", {}, nowSec)).total, 0);
    await assert.rejects(() => getRun("bob", runId, nowSec), { message: "Run not found" });
});
test("a run with no resource data keeps null totals and false flags", async () => {
    // metrics_final true, cpu_seconds null: cpuSeconds === null, heavy === false
});
test("getRun compares each step with its usual and returns the last 20 runs", async () => {
    // six runs whose "Test" step took 40 s five times, then 318 s: steps[0].usualSeconds === 40, slow === true, history.length === 6
});
test("a run in progress for more than six hours is stale", async () => { /* stale === true at startedAt + 21601 */ });
test("the summary counts running, queued and the last day", async () => { /* exact counts for a seeded set */ });
test("old runs are cleared and a period below one day keeps everything", async () => {
    // one run completed 400 days ago: clearOldCiRuns(0) keeps it, clearOldCiRuns(365) removes it
});
```

- [ ] **Step 2: Run it.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Load each job's successful history once per request, not once per row.
- [ ] **Step 4: Run it.** Expected: PASS, 10 tests.
- [ ] **Step 5: Commit** `feat: add run queries and derived numbers`.

### Task 7: Socket events, roles and retention

**Files:**
- Create: `server/socket-handlers/ci-socket-handler.js`
- Modify: `server/server.js` (register `ciSocketHandler(socket)` after `serverSocketHandler`), `server/socket-handlers/server-socket-handler.js` (`getFleet` takes options, `addServer` passes `runner`), `server/team/gate.js`, `server/jobs/clear-old-data.js`
- Test: `test/backend-test/test-team.js` (existing), `test/backend-test/test-ci-socket.js`

**Interfaces:**
- Produces socket events, each answering `{ ok: true, ...fields }` through the same `handle` wrapper as `server-socket-handler.js`:
  - `getCiSummary()` gives the `getSummary` fields. `getCiRuns(options)` gives the `listRuns` fields. `getCiRun(runId)` gives `{ run }`. These three go in `READ`.
  - `getRunnerSetup(serverId)`, `saveRunner(serverId, { runnerName, labels })`, `rotateRunnerSecret(serverId)` give the fields from Task 2. These three go in `ADMIN`.
- Changes: `handle("getFleet", (options) => metrics.getFleet(socket.userID, undefined, options))`. `addServer` passes `input.runner === true` through.
- Changes: `server/team/gate.js` also lists the server-to-client message `ciRunsChanged` in the same set that holds `serversChanged`, so team members receive it the same way.
- Changes: `clear-old-data.js` calls `clearOldCiRuns(parsedPeriod)` beside `clearOldOutages`, then `finalizeAllRunners()`.

- [ ] **Step 1: Write the failing test** `test-ci-socket.js`: build a fake socket with the `makeSocket(userID)` helper copied from `test/backend-test/test-servers-metrics.js`, register `ciSocketHandler`, and assert: `getCiRuns` answers `ok: true` with `runs`, an unauthenticated socket gets `ok: false`, `saveRunner` then `getRunnerSetup` round-trips the name, and a missing callback does not throw.
- [ ] **Step 2: Run it and `test-team.js`.** Expected: `test-ci-socket.js` FAILS, module not found.
- [ ] **Step 3: Implement** the handler, the registrations and the gate lists.
- [ ] **Step 4: Run both files.** Expected: PASS, including "every socket event has a role, and none is listed twice".
- [ ] **Step 5: Commit** `feat: add runner socket events with roles and retention`.

### Task 8: Web shell and the first Overview

**Files:**
- Create: `src/util-runners.js`, `src/components/runners/RunnersNav.vue`, `src/components/runners/RunRow.vue`, `src/pages/Runners.vue`
- Modify: `src/router.js`, `src/util-access.js`, `src/layouts/Layout.vue`, `src/components/CommandPalette.vue`, `src/mixins/socket.js`, `src/pages/Servers.vue`, `src/lang/en.json`, `src/icon.js` (only if an icon is not registered yet)
- Test: `test/backend-test/test-runners-util.js`

**Interfaces:**
- Produces, from `src/util-runners.js`:
  - `runState(run): { key: "queued" | "running" | "stale" | "passed" | "failed" | "cancelled", tone: "pending" | "accent" | "neutral" | "up" | "down", icon: string, label: string }`. `label` is the en.json key: `"Waiting"`, `"Running"`, `"Unknown result"`, `"Passed"`, `"Failed"`, `"Cancelled"`. Conclusions `failure` and `timed_out` are failed; every other non-success conclusion is cancelled.
  - `slowRatio(run): ?string`. `"2.3x"` (one decimal) when `run.slow`, else null.
  - `avgCores(cpuSeconds, durationSeconds): ?number`. Null when either is null or the duration is 0.
  - `memShare(memPeak, memTotal): ?number`. A 0 to 100 percentage, null when either is missing.
  - `webhookUrl(baseUrl, serverId): string`. `${baseUrl without a trailing slash}/api/github/webhook/${serverId}`.
  - `RUNNER_PAGES`: `[{ to: "/runners", label: "Overview" }, { to: "/runners/runs", label: "Runs" }, { to: "/runners/machines", label: "Machines" }]`. Later phases append to it.
- Routes: `/runners` (`Runners.vue`). Task 9 and 10 add the rest.
- `$root.ciRunning: number`, set from `getCiSummary().running` in `Layout.vue` on mount and on `ciRunsChanged`, only when `$root.canOpen("/runners")`.

- [ ] **Step 1: Write the failing tests** for `src/util-runners.js`, imported the way `test/backend-test/test-servers-util.js` imports `src/util-servers`.

```js
test("runState covers every status", () => {
    assert.strictEqual(runState({ status: "queued" }).key, "queued");
    assert.strictEqual(runState({ status: "in_progress" }).tone, "accent");
    assert.strictEqual(runState({ status: "in_progress", stale: true }).label, "Unknown result");
    assert.strictEqual(runState({ status: "completed", conclusion: "success" }).tone, "up");
    assert.strictEqual(runState({ status: "completed", conclusion: "timed_out" }).key, "failed");
    assert.strictEqual(runState({ status: "completed", conclusion: "skipped" }).key, "cancelled");
});
test("ratios and shares never divide by zero", () => {
    assert.strictEqual(slowRatio({ slow: true, durationSeconds: 542, usualSeconds: 235 }), "2.3x");
    assert.strictEqual(slowRatio({ slow: false, durationSeconds: 542, usualSeconds: 235 }), null);
    assert.strictEqual(avgCores(2040, 542).toFixed(1), "3.8");
    assert.strictEqual(avgCores(5, 0), null);
    assert.strictEqual(avgCores(null, 60), null);
    assert.strictEqual(memShare(5.9e9, 7.1e9).toFixed(0), "83");
    assert.strictEqual(memShare(null, 7.1e9), null);
});
test("webhookUrl trims the base", () => {
    assert.strictEqual(webhookUrl("https://sb.example.com/", 7), "https://sb.example.com/api/github/webhook/7");
});
```

- [ ] **Step 2: Run it.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/util-runners.js`** and run the test. Expected: PASS, 3 tests.
- [ ] **Step 4: Build the shell.** Invoke `design-taste-frontend` first.
  - `src/util-access.js`: add `/^\/runners\/new/` to `ADMIN`.
  - `src/layouts/Layout.vue`: a Runners link after the Servers link, same markup, icon `play`, guarded by `$root.canOpen('/runners')`, with `<span v-if="$root.ciRunning > 0" class="ui-sidebar__count ui-sidebar__link-text">` like the Servers count. Do not add it to the bottom bar; it already holds eight links.
  - `src/components/CommandPalette.vue`: a `go-runners` entry after `go-servers`.
  - `src/mixins/socket.js`: relay `ciRunsChanged` to `this.emitter` beside `errorsChanged`.
  - `src/pages/Servers.vue`: call `getFleet` with `{ kind: "servers" }`. `src/mixins/projects-source.js` and `src/components/monitor/ServerMetricOptions.vue` keep calling it with no options, so projects and monitor options still see every machine.
  - `RunnersNav.vue`: one row of `router-link`s from `RUNNER_PAGES`, with `aria-current="page"` on the active one. Props: none.
  - `RunRow.vue`: one run as a row (state icon with its text label for screen readers, repo, job, duration, peak memory), linking to `/runners/runs/:id`. Props: `run`.
  - `Runners.vue`: `PageHeader` titled "Runners" with the meta "{runs} runs today, {failed} failed"; `RunnersNav`; then the machine strip from `getFleet({ kind: "runners" })` (name, `StatusDot`, CPU, memory and disk percentages as meters, each row linking to `/runners/machines/:id`); then "Recent runs" from `getCiSummary().recent` using `RunRow`, with an "All runs" link. With no runner machines show `EmptyState` with an "Add runner" button to `/runners/new`, shown only when `$root.canOpen("/runners/new")`. Reload on `ciRunsChanged` and `serversChanged`. The load figure and the running-now panel arrive in phase 2.
- [ ] **Step 5: Lint the touched files**: `npx eslint --ext .js,.vue <files>` and `npx stylelint <vue files>`. Expected: no errors.
- [ ] **Step 6: Commit** `feat: add the Runners area shell and first overview`.

### Task 9: Runs page

**Files:**
- Create: `src/pages/RunnerRuns.vue`
- Modify: `src/router.js` (`/runners/runs`), `src/lang/en.json`

**Interfaces:**
- Consumes: `getCiRuns`, `runState`, `slowRatio`, `memShare`, `formatDuration` and `formatBytes` from `src/util-servers.js`.

- [ ] **Step 1: Build the page** as in mockup section 3. Invoke `design-taste-frontend` first.
  - Columns: state, repo and job, branch, waited, duration, CPU time, peak memory. Under a slow duration show "{ratio} usual" in the pending colour. Under a heavy peak show "{share}% of RAM" in the down colour. A waited time over two minutes uses the pending colour. A run with `metricsFinal` and null totals shows "No resource data" across the two resource columns; a run not final yet shows nothing there.
  - Column headers for time, duration, CPU time, peak memory and waited are buttons that set `sort` and flip `dir`, with `aria-sort`.
  - Filters: repo (`AppSelect` from `repos`) and result (`AppSelect`: All, Passed, Failed, Cancelled, Running, Waiting). The machine filter appears only when there is more than one runner machine.
  - All of `repo`, `result`, `server`, `sort`, `dir`, `page` live in the URL query and drive the request, so links and the back button work.
  - Pager: previous and next buttons with "{from} to {to} of {total}".
  - A tooltip (`AppTooltip`) on the CPU time and Peak memory headers with this text: "Numbers are for the whole laptop during the run. Peak memory is the highest 30-second sample, so a short spike can be missed. A job shorter than 30 seconds rests on one sample."
  - Rows link to `/runners/runs/:id`. Reload on `ciRunsChanged`, keeping the page.
  - Empty: "No runs yet" with "Runs appear here once GitHub sends the first job." Empty after filtering: "No runs match these filters" with a "Clear filters" button.
- [ ] **Step 2: Lint the touched files.** Expected: no errors.
- [ ] **Step 3: Commit** `feat: add the runs page`.

### Task 10: Run page

**Files:**
- Create: `src/pages/RunnerRun.vue`, `src/components/runners/RunChart.vue`, `src/components/runners/LaneRow.vue`
- Modify: `src/router.js` (`/runners/runs/:runId(\\d+)`), `src/util-runners.js`, `src/lang/en.json`
- Test: `test/backend-test/test-runners-util.js`

**Interfaces:**
- Produces, in `src/util-runners.js`: `lanePosition(start, end, from, to): { left: number, width: number }` in percent of the lane, clamped to 0 through 100, with a minimum width of 0.4. Returns width 0 when the item lies outside the range.
- Produces `RunChart.vue`: props `samples: number[][]`, `cpuCount: ?number`, `memTotal: ?number`, `from: number`, `to: number`. Draws CPU percent (`cpu / (cpuCount * 1000) * 100`) and memory percent (`mem / memTotal * 100`) on one 0 to 100 y axis with the x axis pinned to `from` and `to`, plus a dashed line at 80 drawn as a third dataset. Emits `area` with `{ left, right }` in pixels (the chart's `chartArea` insets) after each render and resize. Follow `src/components/servers/UsageChart.vue` for chart.js setup, colours and reduced-motion handling.
- Produces `LaneRow.vue`: props `label: string`, `items: { start, end, tone, title, to? }[]`, `from`, `to`, `inset: { left, right }`. Renders the items as bars positioned with `lanePosition` inside the inset. A bar with `to` is a `router-link`; every bar has a `title` and is reachable by keyboard.

- [ ] **Step 1: Add the failing test.**

```js
test("lanePosition places and clamps a bar", () => {
    assert.deepStrictEqual(lanePosition(30, 60, 0, 120), { left: 25, width: 25 });
    assert.deepStrictEqual(lanePosition(-30, 30, 0, 120), { left: 0, width: 25 });
    assert.strictEqual(lanePosition(10, 10, 0, 120).width, 0.4);
    assert.strictEqual(lanePosition(200, 300, 0, 120).width, 0);
});
```

- [ ] **Step 2: Run it.** Expected: FAIL. Implement `lanePosition`. Run again. Expected: PASS.
- [ ] **Step 3: Build the page** as in mockup section 4. Invoke `design-taste-frontend` first.
  - Breadcrumb "Runners / Runs / #{id}". Title is the job name with the state badge, a "{ratio} usual" badge when slow, and an "Open on GitHub" `AppButton` (`target="_blank"`, `rel="noopener noreferrer"`) only when `htmlUrl` is set.
  - Meta line: repo, branch, first 7 characters of the commit, start time, machine name linking to `/runners/machines/:serverId`.
  - Four `StatTile`s: Duration (sub "usual {time}"), Waited for runner, CPU time (sub "avg {n} of {cpuCount} cores" from `avgCores`), Peak memory (sub "{share}% of {total}", down tone when heavy).
  - `RunChart` over the run's window, then one `LaneRow` labelled "Steps" using the chart's `area`. A slow step uses the pending tone.
  - Steps table: step, took, usual, and a bar with the ratio against usual. No usual shows a dash.
  - "Last {n} runs of this job": bars from `history` scaled to the longest, this run highlighted, each linking to its run, each with a `title` giving its duration.
  - No samples: replace the chart with "No resource data" and the reason "The agent sent nothing during this run." A run still in progress shows the tiles it can and "This run is still going."
  - Unknown id: `EmptyState` "Run not found" with a link back to Runs.
- [ ] **Step 4: Lint the touched files.** Expected: no errors.
- [ ] **Step 5: Commit** `feat: add the run page`.

### Task 11: Machines, machine page and adding a runner

**Files:**
- Create: `src/pages/RunnerMachines.vue`, `src/components/runners/GithubConnection.vue`
- Modify: `src/router.js`, `src/pages/ServerDetail.vue`, `src/pages/ServerNew.vue`, `src/components/servers/ServerCard.vue`, `src/lang/en.json`

**Interfaces:**
- Changes `ServerCard.vue`: optional prop `to: String` (default `""`). `serverUrl` returns it when set, else `/servers/:id` as today.
- Routes: `/runners/machines` (`RunnerMachines`), `/runners/machines/:id(\\d+)` (`ServerDetail` with `props: { runner: true }`), `/runners/new` (`ServerNew` with `props: { runner: true }`).
- Produces `GithubConnection.vue`: prop `serverId: number`. It loads `getRunnerSetup`, shows a form with the runner name (prefilled with `runnerName`, else `detectedName`) and labels (comma separated), and saves with `saveRunner`. Once saved it shows the webhook URL (`webhookUrl(baseUrl, serverId)`) and the secret, each in a `CodeBlock` (`src/components/errors/CodeBlock.vue`, as `ServerNew.vue` uses it), the three GitHub steps from the spec, a status of "Waiting for GitHub" or "Connected", a line "No org access? Add the same URL and secret as a webhook on each repo.", and a "Rotate secret" button behind a confirm dialog. It refreshes its status on `ciRunsChanged` and every 10 seconds while waiting, and stops the timer when connected or unmounted.

- [ ] **Step 1: Build.** Invoke `design-taste-frontend` first.
  - `RunnerMachines.vue`: `PageHeader`, `RunnersNav`, an "Add runner" button (when `$root.canOpen("/runners/new")`), and one `ServerCard` per server from `getFleet({ kind: "runners" })` with `:to="'/runners/machines/' + server.id"`.
  - `ServerDetail.vue`: accept a `runner` boolean prop. When it is true the breadcrumb reads "Runners / Machines / {name}", "Back to servers" becomes "Back to machines", and deleting returns to `/runners/machines`. When the loaded server has a non-null `runnerName` and the route is under `/servers/`, `this.$router.replace("/runners/machines/" + id)`. For a runner, render `GithubConnection` as a section (admins only, using `$root.canOpen("/runners/new")`), and add to the delete dialog the sentence "This also deletes {count} recorded runs." when `ciRunCount > 0`.
  - `ServerNew.vue`: accept a `runner` boolean prop. When true: titles and breadcrumb say "Add runner" under Runners, `addServer` is called with `{ name, runner: true }`, and after the agent's first report the page shows `GithubConnection` for the new server instead of the usual finish link, with a "Done" button to `/runners/machines/:id`.
- [ ] **Step 2: Lint the touched files.** Expected: no errors.
- [ ] **Step 3: Check it in the app.** Follow the Dev Server Policy in the user's instructions (reuse a running server; never kill a port). With a local server and a signed-in admin: add a runner at `/runners/new`, save the runner settings, then send a signed `ping` and a `queued`, `in_progress`, `completed` sequence built from `test/ci-events.js` to the local webhook URL with the shown secret. Confirm: the connection turns to "Connected", the sidebar badge shows 1 while the job runs, the run appears on `/runners` and `/runners/runs`, its run page opens, `/servers` no longer lists the machine, and `/servers/:id` redirects. Stop anything you started.
- [ ] **Step 4: Run the build once**: `npm run build`. Expected: success.
- [ ] **Step 5: Commit** `feat: add runner machines, the machine page and the add-runner flow`.

**Phase 1 gate.** All `test-ci-*.js`, `test-runners-util.js`, `test-team.js`, `test-servers-metrics.js`, `test-servers-crud.js` and `test-servers-ingest.js` pass one file at a time, lint is clean on touched files, and the build succeeds. Then the owner does the Rollout steps.

---

# Phase 2: the rest of the Overview

### Task 12: Overview data

**Files:** Create `server/ci/overview.js`. Modify `server/socket-handlers/ci-socket-handler.js`, `server/team/gate.js`. Test `test/backend-test/test-ci-overview.js`.

**Interfaces:**
- `startEstimates(running: ?{ elapsedSeconds, usualSeconds }, queue: { id, usualSeconds }[]): { id, startsInSeconds: ?number }[]`. The first waiting job starts in `max(0, usual - elapsed)` of the running job (0 when nothing runs). Each later one adds the usual time of the jobs ahead. Any missing usual makes that estimate and all later ones null.
- `foldLanes(runs: PublicRun[], max = 6): { label: string, runs: PublicRun[] }[]`. One lane per repo ordered by total run time, repos beyond `max` merged into a last lane labelled `"Other"`.
- `getOverview(userId, { range = "6h" }, nowSec): Promise<{ running: ?(PublicRun & { elapsedSeconds, cpuMillicores, memBytes, cpuCount }), queue: (PublicRun & { waitedSeconds, startsInSeconds })[], idleSince: ?number, range: { from, to }, series: { ts, cpu, mem, memTotal }[], lanes, load1: ?number }>`. `range` is `1h`, `6h` or `24h`, else `6h`. The series comes from `metrics.getSeries(userId, serverId, { scope: 0, range })`. Live figures are the newest scope 0 row. With several runner machines it covers the first by name; `shortcut: one machine on the overview, add a machine picker when a second runner exists.`
- Socket event `getCiOverview(options)` in `READ`.

- [ ] **Step 1: Failing tests**: `startEstimates({ elapsedSeconds: 185, usualSeconds: 235 }, [{ id: 1, usualSeconds: 400 }, { id: 2, usualSeconds: 170 }])` gives `[50, 450]`; nothing running gives `[0, 400]`; an elapsed time past usual gives 0; a null usual in the first queue entry leaves the first estimate and nulls the second. `foldLanes` with 8 repos gives 7 lanes, the last labelled `"Other"` holding 2 repos' runs. `getOverview` for a seeded running job returns its elapsed time and the newest host row's CPU and memory; with nothing running `idleSince` is the last completion time; bob gets an empty overview.
- [ ] **Step 2: Run, expect FAIL. Step 3: implement. Step 4: run, expect PASS, and run `test-team.js`. Step 5: commit** `feat: add overview data for runners`.

### Task 13: Running now panel and timeline

**Files:** Create `src/components/runners/RunningNow.vue`, `src/components/runners/RunTimeline.vue`. Modify `src/pages/Runners.vue`, `src/util-runners.js`, `src/lang/en.json`. Test `test/backend-test/test-runners-util.js`.

**Interfaces:**
- `progressPercent(elapsedSeconds, usualSeconds): ?number`, capped at 100, null without a usual.
- `RunningNow.vue`: prop `overview`. Left: repo, job, branch, a meter of elapsed against usual (`role="progressbar"`, text "{elapsed}" and "usual {time}"), "CPU {n} of {cores} cores, Memory {size}". Right: "Up next ({n} waiting)" with each job's "waited {time}" and "starts in about {time}". Idle: "Idle" and "Last job finished {relative time}". A local one-second timer advances the elapsed time and stops on unmount.
- `RunTimeline.vue`: props `overview`, `range`; emits `update:range`. `RunChart` over `overview.range` fed by `series`, a legend, then one `LaneRow` per lane with a second thin bar per run for its wait (`queuedAt` to `startedAt`, pending tone), using `RangePicker`-style buttons limited to 1h, 6h and 24h. A line of text under the chart shows the focused or hovered run: time, repo, job, waited, ran, state.

- [ ] **Step 1: Failing test** for `progressPercent`: `(185, 235)` is 79 after rounding, `(500, 235)` is 100, `(10, null)` is null. **Step 2: implement and pass.**
- [ ] **Step 3: Build both components and place them on `Runners.vue`** between the machine strip and "Recent runs", per mockup section 2. Add the load figure to the machine strip. Invoke `design-taste-frontend` first. Reload on `ciRunsChanged` and every 30 seconds while the page is visible.
- [ ] **Step 4: Lint touched files, check the page in the app with the Task 11 event sequence, stop what you started. Step 5: commit** `feat: add the running-now panel and timeline`.

---

# Phase 3: attention, repos, workflows, capacity

### Task 14: Needs attention rules

**Files:** Create `server/ci/attention.js`. Modify `server/ci/queries.js` (`listRuns` gains `job` and `flag` filters), socket handler, gate. Test `test/backend-test/test-ci-attention.js`.

**Interfaces:**
- `attentionItems(runs: PublicRun[], nowSec): Item[]`, at most 5, over runs that started in the last 7 days, in this order: got slower, fails often, memory near the limit, jobs queue up. `Item` is `{ kind: "slower" | "fails" | "memory" | "queue", repo: ?string, workflowName: ?string, jobName: ?string, value: number, detail: object }`.
  - `slower`: per job, the median duration of its last 4 completed successful runs is above `SLOW_FACTOR` times the usual of the 20 successful runs before those. `value` is the ratio. `detail` is `{ usualSeconds, recentSeconds, step: ?string, stepRatio: ?number }`, the step being the one whose median grew most.
  - `fails`: per job, at least 5 completed runs, at least 2 with a failed conclusion (`failure`, `timed_out`), and a failure share of 10 percent or more. Cancelled runs are not failures. `value` is the share in percent. `detail` is `{ failed, total }`.
  - `memory`: per repo, the heavy runs. `value` is the highest `memPeak`. `detail` is `{ count }`.
  - `queue`: one item when at least 5 runs waited over `WAIT_FLAG_SEC`. `value` is the longest wait. `detail` is `{ count, fromHour, toHour }` in UTC hours for the busiest hour; the client converts to local time.
- `listRuns` options gain `job: { repo, workflowName, jobName }` and `flag: "slow" | "heavy" | "waited"`.
- Socket event `getCiAttention()` in `READ`, answering `{ items }`.

- [ ] **Step 1: Failing tests**, one per rule at its exact threshold: a job with 20 runs of 235 s then 4 of 542 s gives `slower` with value 2.3 after rounding, and 4 runs of 350 s gives nothing; 19 runs with 3 failures gives `fails` with value 16 after rounding, 5 runs with 1 failure gives nothing, and cancelled runs do not count; 4 heavy runs in one repo give one `memory` item with `detail.count` 4; 5 waits over 120 s give `queue` and 4 give nothing; six qualifying jobs still return 5 items; an empty week returns `[]`.
- [ ] **Step 2: run, FAIL. Step 3: implement. Step 4: run, PASS, plus `test-ci-queries.js` and `test-team.js`. Step 5: commit** `feat: add needs-attention rules for runs`.

### Task 15: Repo, workflow and capacity aggregates

**Files:** Create `server/ci/aggregates.js`. Modify socket handler, gate. Test `test/backend-test/test-ci-aggregates.js`.

**Interfaces:**
- `getRepos(userId, { days = 7 }, nowSec): Promise<{ totalSeconds, totalRuns, repos: { repo, seconds, share, runs, usualSeconds, failedShare, memPeak, heavy }[] }>`. `days` is 7 or 30. `share` is the percent of `totalSeconds`. Sorted by `seconds`.
- `getWorkflows(userId, { days = 7 }, nowSec): Promise<{ jobs: { repo, workflowName, jobName, runs, usualSeconds, worstSeconds, failedShare, memPeak, trend: number[] }[] }>`. `trend` is the durations of the last 20 completed runs, oldest first.
- `getCapacity(userId, { days = 7 }, nowSec): Promise<{ busySeconds, windowSeconds, waitedCount, totalRuns, longestWaitSeconds, hours: [hourStartTs, busySeconds, waitedCount][] }>`. `hours` has one entry per clock hour in the window, in UTC; a run's time is split across the hours it spans.
- Socket events `getCiRepos`, `getCiWorkflows`, `getCiCapacity` in `READ`.

- [ ] **Step 1: Failing tests**: two repos with 300 s and 100 s give shares 75 and 25; `usualSeconds` is null under 5 successes; a run from 09:50 to 10:20 UTC puts 600 s in the 09:00 hour and 1200 s in the 10:00 hour; `hours.length` is `days * 24`; `waitedCount` counts only waits over 120 s; bob gets zeros.
- [ ] **Step 2: run, FAIL. Step 3: implement. Step 4: run, PASS, plus `test-team.js`. Step 5: commit** `feat: add repo, workflow and capacity aggregates`.

### Task 16: Attention list and the three pages

**Files:** Create `src/components/runners/AttentionList.vue`, `src/components/runners/BusyHeatmap.vue`, `src/pages/RunnerRepos.vue`, `src/pages/RunnerWorkflows.vue`, `src/pages/RunnerCapacity.vue`. Modify `src/pages/Runners.vue`, `src/pages/RunnerRuns.vue` (read `flag` and the job filter from the query), `src/router.js`, `src/util-runners.js` (`RUNNER_PAGES` gains Repos, Workflows, Capacity in mockup order; `foldHours`, `attentionText`), `src/lang/en.json`. Test `test/backend-test/test-runners-util.js`.

**Interfaces:**
- `foldHours(hours, offsetMinutes): { grid: number[][], waited: boolean[][], peak: ?{ day, hour, busySeconds } }`. A 7 by 24 grid (Monday first) of busy seconds in the viewer's time zone, given `-new Date().getTimezoneOffset()`.
- `attentionText(item): { icon, tone, title: [key, params], detail: [key, params], value: string, to: string }`, where `to` is the `/runners/runs` link with the matching `job`, `repo` or `flag` query.

- [ ] **Step 1: Failing tests**: `foldHours` with one busy hour at Tuesday 04:30 UTC and an offset of 330 minutes lands on Tuesday 10:00 local; an offset that crosses midnight moves the day; `attentionText` for a `slower` item returns value `"2.3x"` and a link carrying the repo, workflow and job. **Step 2: implement and pass.**
- [ ] **Step 3: Build**, per mockup sections 2, 5 and 6. Invoke `design-taste-frontend` first.
  - `AttentionList.vue` on the Overview above the timeline: rows, not cards. Empty state: "Nothing needs attention".
  - `RunnerRepos.vue`: the table from mockup section 5 with a 7 or 30 day `SegmentedControl`. Repo names are plain text in this phase.
  - `RunnerWorkflows.vue`: the same shape per job, with usual, worst and a `Sparkline` of `trend`.
  - `RunnerCapacity.vue`: three `StatTile`s and `BusyHeatmap` (a CSS grid, one hue by opacity, an outline on hours where jobs waited, each cell with a `title` such as "Tue 10:00, busy 56 of 60 min", and a text summary of the peak for screen readers).
- [ ] **Step 4: Lint touched files, check the pages in the app, run `npm run build`, stop what you started. Step 5: commit** `feat: add attention list, repos, workflows and capacity`.

---

# Phase 4: repo page and workflow page

**Gate before any code:** mock up both pages in the mockups file, following the spec's contents list, and show them to the owner. Build only after the owner approves them.

### Task 17: Repo and workflow detail data

**Files:** Modify `server/ci/aggregates.js`, socket handler, gate. Test `test/backend-test/test-ci-aggregates.js`.

**Interfaces:**
- `getRepo(userId, repo, { days = 7 }, nowSec): Promise<{ runs, seconds, share, failedShare, days: [dayStartTs, runs, failed][], jobs: (the getWorkflows row shape)[], recent: PublicRun[] }>`. Throws `Error("Repo not found")` when the user has no runs for it.
- `getWorkflow(userId, { repo, workflowName, jobName, days = 30 }, nowSec): Promise<{ usualSeconds, worstSeconds, runs, failedShare, points: { id, startedAt, durationSeconds, conclusion, slow, cpuSeconds, memPeak }[], steps: { name, usualSeconds, earlierSeconds, growth }[], recent: PublicRun[] }>`. `days` is 7, 30 or 90. `steps` compares each step's usual over the latest 20 successful runs with its usual over the 20 before, sorted by `growth`, null where either side has under 5.
- Socket events `getCiRepo`, `getCiWorkflow` in `READ`.

- [ ] **Step 1: Failing tests**: a step at 40 s for 20 runs then 318 s for 20 runs has `growth` 7.95; under 5 runs on either side gives null; `days` buckets count failures apart; an unknown repo rejects; bob is rejected. **Steps 2 to 5** as before, commit `feat: add repo and workflow detail data`.

### Task 18: Repo page and workflow page

**Files:** Create `src/pages/RunnerRepo.vue`, `src/pages/RunnerWorkflow.vue`. Modify `src/router.js` (`/runners/repos/:owner/:name` and `/runners/workflows/view` with `repo`, `workflow` and `job` in the query), `src/pages/RunnerRepos.vue` and `src/pages/RunnerWorkflows.vue` (rows become links), `src/pages/RunnerRun.vue` (repo and job link to their pages), `src/lang/en.json`.

- [ ] **Step 1: Build both pages from the approved mockups.** Invoke `design-taste-frontend` first. Reuse `StatTile`, `RunRow`, `RunChart`'s chart setup, `Sparkline` and `LaneRow`. The workflow page's duration chart has one mark per run in its state colour with the usual time as a reference line.
- [ ] **Step 2: Lint touched files, check in the app, run `npm run build`, stop what you started. Step 3: commit** `feat: add repo and workflow pages`.

---

## Rollout (owner actions, not agent tasks)

1. Review the branch `runners-ci`, merge it into `development`, and push when ready. `main` changes only through a pull request.
2. Deploy: back up `data` first. The migration runs on start.
3. On the laptop: install the agent from Runners, Add runner. Turn off suspend on lid close and idle.
4. In GitHub: add the org webhook with the shown URL and secret, content type `application/json`, event "Workflow jobs" only. If org access is missing, add it per repo.
5. After the first real job: open GitHub's Recent Deliveries, save one real `queued`, `in_progress` and `completed` body under `test/backend-test/fixtures/ci/`, and add a test in `test-ci-runs.js` that feeds them through `applyWorkflowJob`. Correct the runner labels if queued jobs do not appear.

## Not in this plan

Alerts on stuck jobs or long queues, mobile app screens, a second runner or parallel jobs on one machine, job logs, and cancel or re-run from Statusboard. See "Later" in the spec.
