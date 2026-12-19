# Handoff for the Antigravity app: agent and backend (plan Tasks 1 to 18)

Read this file first, then the plan. It tells you how to work in this repository. The plan tells you what to build.

## What you are building

Status Board (an Uptime Kuma fork: Node server, SQLite, Vue frontend) gets server and per-project resource monitoring. A small Go agent runs on each VPS and pushes metrics over HTTPS. Status Board stores the history, groups workloads into projects, derives project status, and exposes it through two new monitor types.

Your scope is **Part A (the Go agent, Tasks 1 to 8) and Part B (the server side, Tasks 9 to 18)** of `docs/superpowers/plans/2026-12-19-server-monitoring-phase-1.md`. The design it implements is `docs/superpowers/specs/2026-12-19-server-monitoring-design.md`. Read both in full before you write anything.

Not your scope: Part C (the Vue UI, Tasks 19 to 24) is being built in another session on another branch. Do not touch `src/`. Tasks 25 and 26 (end-to-end test, docs, final build) are done later by the owner's main session. Phase 2 and 3 of the spec (posture checks, intrusion detection) are out of scope.

## Ground rules (every one is mandatory)

**Git**
- Work only on the branch you are on, in the git worktree you were started in. Commit after each task with a short plain message such as `feat(agent): cgroup workload collector`. No attribution lines, no emoji.
- Never push. Never touch `main` or `development`. Never create or delete other branches. The remote only allows `development` and `main`, and the owner merges.
- Before each commit run `git status` and stage only files that belong to the task, by path.

**Machine load (the owner's Mac was overloaded before; this matters)**
- Run only the test file or Go package named in the task you are on. One command at a time, never in parallel.
- Do not run the full test suite, `npm test`, `npm run build`, Playwright, or Docker builds. Do not start dev servers or watchers. Do not leave any process running when you stop.
- Do not start, stop or restart Docker or Colima.

**Writing style (code comments, docs, error messages, commit messages)**
- No em-dashes and no en-dashes anywhere. Use commas, colons, full stops or brackets. Short plain sentences. No filler words such as "seamless", "robust", "leverage".

**Safety**
- Do not deploy, SSH to any server, or run anything against production. The plan never needs it.
- Never print or store real secrets. Tokens in tests are fixtures made inside the test.
- Do not add npm dependencies. The Go agent uses the standard library only.
- Do not edit `CLAUDE.md`, `DESIGN_SYSTEM.md`, `package.json` scripts, ESLint config, or anything under `src/`, `mobile/`, `private/`, `data/`.
- Existing uncommitted files in the owner's main checkout are not yours and are not in your worktree.

## Orientation: read these before coding

Follow the codebase's existing patterns. These files show them.

| Read this | To learn |
|---|---|
| `server/routers/error-ingest-router.js` | How an unauthenticated ingest endpoint is mounted before body parsers, with rate limits, size caps, gzip |
| `server/errors/ingest.js` | The single-flight queue with per-owner caps (`createIngest`), and `drain()` for tests |
| `server/errors/projects.js` | Owner-scoped CRUD, token hashing, `requireProject` pattern, `publicProject` hiding secrets |
| `server/socket-handlers/error-socket-handler.js` | The `handle(event, work)` helper, `checkLogin`, `{ok, ...}` callbacks |
| `db/knex_migrations/2026-12-10-0000-error-tracking.js` | Migration style, foreign keys, cascades |
| `test/backend-test/test-errors.js` and `test/mock-testdb.js` | How tests create a throwaway SQLite database and an Express app |
| `server/monitor-types/group.js`, `monitor-type.js` | How a monitor type implements `check(monitor, heartbeat, server)` (throw for DOWN, set `heartbeat.status` for others) |
| `server/status-board-server.js` around line 108 | Where monitor types are registered |
| `server/server.js` lines 205 to 215, 480 to 505, 1434, 1577 to 1620 | Where ingest routers are mounted (before `express.json()`), how a monitor row is created, where socket handlers register, the private `startMonitor` function |
| `server/model/monitor.js` `deleteMonitor` (around line 1990) | The existing way to stop and delete a monitor |
| `server/jobs.js`, `server/jobs/clear-old-data.js` | How cron jobs are registered |
| `docker/dockerfile` (stage `build_healthcheck`) | There is already a Go build stage; add the agent stage the same way |

Test style: `node:test` with `describe`/`test`, names like `functionName() behaviour when condition`. Backend files use CommonJS, 4-space indent, double quotes, JSDoc on functions, redbean-node `R` for queries, `R.knex(...)` for query-builder work.

## Commands

Backend, one file at a time:

```bash
TEST_BACKEND=1 node --import=tsx --test test/backend-test/test-servers-payload.js
npx eslint server/servers server/routers/server-agent-router.js
```

Go agent, one package at a time:

```bash
cd agent && go test ./internal/wire -count=1
cd agent && go vet ./...
cd agent && GOOS=linux GOARCH=amd64 go build -o /dev/null . && GOOS=linux GOARCH=arm64 go build -o /dev/null .
```

## How to work each task

The plan gives every task its files, interfaces, tests and steps. Do them in order, test first:

1. Write the tests the task lists, with the exact names and assertions given.
2. Run them and see them fail for the right reason.
3. Write the smallest code that passes, with the exact signatures from the task's Interfaces block. Other tasks depend on those names.
4. Run the task's tests again, then the linter on the files you touched.
5. Commit, then keep a running log: append one line per finished task to `docs/superpowers/plans/agy-progress.md` (task number, commit hash, what was tested). Commit that file with the task.

Do the tasks in the order 1 to 18. Do not start a task before the previous one is committed and green.

## Decisions already made (do not reopen these)

- **Units.** Workload and host CPU is in millicores (1000 = one core fully busy). Host percent is computed in the UI from `facts.cpu_count`. Memory and disk are bytes. Rates are per second.
- **Scopes in `server_metric`.** `0` is host, `-1` is unassigned, any positive number is a project id. Per-project and unassigned rows are the sums of their workloads. Host rows come straight from the host collector (they include kernel and untracked usage, so they are not the sum of projects).
- **Time buckets.** Raw rows use `ts` floored to a multiple of 30 seconds. Insert with "ignore on conflict" so replays are harmless.
- **Ordering.** `server.last_seq` stores the newest sample `ts` already stored for that server. Samples with `ts <= last_seq` are skipped. This is what makes replayed backlogs safe.
- **Registry.** Every workload seen is upserted into `server_workload`. "Required" means: registered, not retired, and assigned to the project by the current rules. Retiring is the only way to stop requiring one.
- **Hooks, not globals.** `startMonitor` lives privately in `server/server.js`. Pass it down as `hooks = {startMonitor}` to the functions that create monitors (see Task 15 in the plan). Tests pass a recording stub, so no running server is needed.
- **Monitor types.** Register `server-agent` and `server-project` in `StatusBoardServer.monitorTypeList`. They have no new `monitor` table columns. They find their row through `server.monitor_id` or `server_project.monitor_id`.
- **Ingest mounting.** Mount `createServerAgentRouter` next to `createErrorIngestRouter`, before `app.use(express.json())`. Read the body yourself (gzip aware) like the error router does.
- **Dockerfile (Task 18).** Add a stage `build_agent` (`FROM --platform=$BUILDPLATFORM golang:1-trixie`) that cross-compiles `agent/` for `linux/amd64` and `linux/arm64` with `CGO_ENABLED=0 -ldflags="-s -w"`, writes `status-board-agent-linux-amd64`, `status-board-agent-linux-arm64` and matching `.sha256` files, and copy them into the `build` stage at `/app/agent/dist/`. The router reads that folder, overridable with the env var `SB_AGENT_DIST` (tests use a temp dir). Only change `.dockerignore` if it currently excludes `agent/` (it does not at the time of writing). You cannot build the image here; say so in your report.
- **Install script.** POSIX `sh`, `set -eu`, idempotent, no `eval`, no piping into another shell inside the script, refuses non-Linux and non-cgroup-v2, prints what it does. The token and base URL are inserted with strict escaping (the token is validated against `^sbs_[A-Za-z0-9_-]{20,}$` before it goes into the script; anything else returns 400).
- **Agent defaults.** Interval 30s, spool 120 samples, facts and software every 10 minutes. No Docker socket unless `--docker-socket` is set. The agent never runs `sudo`, never writes outside its spool directory, never opens a listening port.
- **Security.** Compare tokens by hash lookup, not string compare of the raw token. Never log tokens or request bodies. Every server and project query includes `user_id` (directly or through the server). A request with a bad token gets the same 401 whether the token is unknown or malformed.
- **Copy.** Error messages are plain: `Server not found`, `Agent silent for 3 minutes`, `Rules must not be empty`.

## Stop and report instead of guessing

Stop, commit what is green, and write the question into the progress log and your final message when:
- A plan interface and the existing code cannot both be satisfied (for example a function the plan consumes does not exist).
- A task needs a new dependency, a change to a protected file, or any action on a real server.
- A test you did not write starts failing after your change and the cause is not obvious in 15 minutes.
- You are unsure whether a behaviour is security-relevant. Choose the stricter option, note it, and continue.

## Definition of done

- Tasks 1 to 18 implemented, each committed on its own, with the plan's tests passing and ESLint clean on touched files.
- `cd agent && go vet ./... && go test ./... -count=1 -p 1` passes, and both cross-builds succeed.
- Each new backend test file passes when run alone (list is in plan Task 26 step 3, minus `-util.js`).
- `docs/superpowers/plans/agy-progress.md` lists every task.
- Final message contains: branch name, commit list, which checks you ran and their result, what you could not verify (the Docker build, a real VPS run), and any decision you made that the plan did not cover.

## The prompt to paste into the Antigravity app

```
You are working in a git worktree of the Status Board repository (an Uptime Kuma fork). Read docs/superpowers/plans/2026-12-19-server-monitoring-agy-handoff.md first and follow it exactly. It sets the ground rules (no push, no em-dashes, light machine load, one test file at a time), orientation, and decisions already made.

Then read docs/superpowers/specs/2026-12-19-server-monitoring-design.md and docs/superpowers/plans/2026-12-19-server-monitoring-phase-1.md in full.

Implement plan Parts A and B, Tasks 1 to 18, in order, test first, one commit per task. Part C (the Vue UI) and Tasks 25 and 26 are not yours; do not touch src/. Keep docs/superpowers/plans/agy-progress.md updated after each task. If you hit anything listed under "Stop and report", stop and ask. When finished, report using the format in "Definition of done".
```
