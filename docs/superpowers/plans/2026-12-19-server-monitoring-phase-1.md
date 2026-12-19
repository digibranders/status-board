# Server and project monitoring, phase 1: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Go agent on each VPS pushes host, project and software-version data to Status Board, which stores history, derives project status, and shows it in a carefully organised Servers area.

**Architecture:** A static Go agent reads cgroup v2 and `/proc`, groups nothing itself, and pushes gzip JSON batches over HTTPS with a per-server token. Status Board validates, queues, groups workloads into projects by priority-ordered rules, writes 30-second metrics plus rollups into SQLite, and exposes status through two new monitor types so alerts, status pages and the mobile app work unchanged. The UI follows the repo design system (`DESIGN_SYSTEM.md`) and drills from fleet to server to project.

**Tech Stack:** Go (agent, stdlib only), Node 24 + Express + redbean-node/knex + socket.io (server), Vue 3 + vue-chartjs/chart.js (UI), `node:test` and `go test`.

**Spec:** `docs/superpowers/specs/2026-12-19-server-monitoring-design.md`. This plan covers phase 1 only: agent, ingest, projects, status, history, Servers UI, install flow, versions inventory. Phase 2 (posture checks, root audit job, threshold alerts, mobile) and phase 3 (intrusion detection) get their own plans after phase 1 ships.

## Global Constraints

- Agent interval 30 seconds. Agent limits `MemoryMax=40M`, `CPUQuota=10%`, unprivileged user, no inbound listener, no Docker socket by default (Docker names and labels need the opt-in `--docker-socket` flag).
- Agent buffers about one hour (120 samples) on disk when Status Board is unreachable, then sends the backlog in order.
- cgroup v2 and linux/amd64 + linux/arm64 only. Both known hosts are x86_64, cgroup v2.
- Retention: 30-second rows for 48 hours, 5-minute averages for 30 days, hourly for 1 year.
- Status: restart loop means more than 3 restarts in 10 minutes. A server is down after 3 silent intervals (90 seconds). A project is down when a registered matching workload is absent from the latest sample. A project whose rules never matched is `unknown`.
- A workload belongs to the first project (by priority) whose rules match, and is counted once. Host total equals projects plus Unassigned.
- Servers, projects and tokens are scoped by `user_id`, like `error_project`. Public status pages never show hostnames, workload names or resource numbers.
- Tokens are shown once and stored only as a SHA-256 hash.
- All user-facing copy: no em-dashes or en-dashes, plain words, no filler. UI uses `DESIGN_SYSTEM.md` tokens and the globally registered `ui/` components, never hardcoded colors. One icon family (the existing font-awesome). Every chart and list has loading (skeleton), empty and error states. Honour `prefers-reduced-motion` and test dark and light.
- Machine load rules apply: run only the targeted test files below, one at a time. No full test suite, no full e2e, and `npm run build` only once at the end (Task 26).
- Git: work in a local branch, merge into `development`, never push the working branch, never touch `main`. Commits carry no attribution lines.
- Deploying to production needs the owner's confirmation and a data backup (CLAUDE.md). This plan does not deploy.

## Review Focus

1. **Replayed or reordered backlog.** The same batch sent twice, or samples out of order, must not duplicate rows or move `last_seen` backwards. Test in Task 14.
2. **Hostile or odd workload data.** Names or labels that are very long, contain HTML, unicode or control characters, or 5000 workloads in one sample. Capped and stored escaped, rendered as text. Tests in Tasks 11 and 24.
3. **Clock skew.** A sample dated far in the future or older than 2 hours is dropped and the rest of the batch is kept. Test in Task 11.
4. **Rules that match nothing or everything.** An empty rule list is rejected, a `*` rule captures all workloads and leaves Unassigned empty, and a rule that never matched shows `unknown`, not `down`. Tests in Tasks 12 and 13.
5. **First report and retired workloads.** A new server with zero projects shows everything as Unassigned and suggestions. A workload the owner retires must stop causing `down`. Tests in Tasks 13 and 24.

## File Structure

```
agent/                         Go module github.com/digibranders/status-board/agent
  go.mod, VERSION, main.go
  internal/wire/               payload types
  internal/hostmetrics/        /proc host collector
  internal/cgroups/            workload collector (systemd, docker, podman scopes)
  internal/docker/             optional socket client (names, labels, image tags)
  internal/systemdstate/       systemctl show parser (state, restarts)
  internal/software/           version inventory
  internal/spool/              disk buffer
  internal/push/               HTTPS client
  dist/status-board-agent.service   systemd unit with limits
db/knex_migrations/2026-12-20-0000-server-monitoring.js
server/servers/                token.js, servers.js, payload.js, matching.js, status.js, ingest.js, metrics.js, agent-version.js
server/routers/server-agent-router.js   ingest, install script, binary download
server/monitor-types/server-agent.js, server-project.js
server/jobs/rollup-server-metrics.js
server/socket-handlers/server-socket-handler.js
src/util-servers.js            formatters and series colors
src/mixins/servers.js
src/components/servers/        Sparkline, UsageChart, StackedUsageChart, ServerCard, ProjectCard, StatusPill, RangePicker, WorkloadTable, RulesEditor, EventTimeline
src/pages/                     Servers.vue, ServerNew.vue, ServerDetail.vue, ServerProject.vue
test/backend-test/             test-servers-*.js
docs/server-monitoring.md
```

Wire format v1 (used by Tasks 1, 11, 14). Agent POSTs `{v:1, agent_version, sent_at, facts, samples[], software[]}`:
- `facts`: `{hostname, os, kernel, arch, cpu_count, mem_total, uptime_s, reboot_required}`
- `samples[]`: `{ts, host, workloads[]}`, `ts` in seconds
- `host`: `{cpu_millicores, load1, mem_used, swap_used, disk:[{mount, used, total}], io_read_bps, io_write_bps, net_rx_bps, net_tx_bps}`
- `workloads[]`: `{kind:"systemd"|"docker"|"podman"|"process", name, user, labels:{}, state:"running"|"failed"|"stopped", restarts, oom_kills, cpu_millicores, mem_bytes, io_read_bps, io_write_bps, net_rx_bps|null, net_tx_bps|null}`
- `software[]`: `{name, version, source:"binary"|"dpkg"|"docker-image"}`

---

## Part A: Agent (Go)

### Task 1: Agent module and wire types

**Files:** Create `agent/go.mod`, `agent/VERSION` (`0.1.0`), `agent/internal/wire/wire.go`, Test `agent/internal/wire/wire_test.go`

**Interfaces:** Produces `wire.Payload`, `wire.Sample`, `wire.Host`, `wire.Workload`, `wire.Software`, `wire.Facts` structs with the JSON tags of the wire format above (nullable network fields are `*float64`).

- [ ] **Step 1: Write failing test** `TestPayloadRoundTrip`: marshal a payload with one sample and one workload whose `net_rx_bps` is nil, assert the JSON has `"net_rx_bps":null` and `"v":1`, and that unmarshalling returns an equal struct.
- [ ] **Step 2:** Run `cd agent && go test ./internal/wire -count=1`. Expect FAIL (package missing).
- [ ] **Step 3:** Create `go.mod` (`module github.com/digibranders/status-board/agent`, `go 1.23`) and the types.
- [ ] **Step 4:** Rerun. Expect PASS.
- [ ] **Step 5:** Commit `feat(agent): wire format v1`.

### Task 2: Host metrics collector

**Files:** Create `agent/internal/hostmetrics/hostmetrics.go`, Test `hostmetrics_test.go`, fixtures `testdata/proc/{stat,meminfo,loadavg,diskstats,net_dev}` (copy from this Mac-independent captures: small hand-written files in the real format)

**Interfaces:** Produces `type Collector struct`; `func New(procRoot string, mounts []string) *Collector`; `func (c *Collector) Sample(now time.Time) (wire.Host, error)`. First call returns zero rates, later calls return rates from counter deltas.

- [ ] **Step 1: Failing tests.** `TestSampleComputesCPUFromTwoReadings` (two `stat` fixtures 30s apart with 600 jiffies busy on 4 CPUs gives `cpu_millicores` 2000), `TestSampleParsesMemoryAndLoad` (`mem_used` = MemTotal - MemAvailable in bytes), `TestSampleNetworkIgnoresLoopbackAndVirtual` (`lo`, `docker0`, `veth*` excluded), `TestCounterResetGivesZeroNotNegative`.
- [ ] **Step 2:** Run `go test ./internal/hostmetrics -count=1`. Expect FAIL.
- [ ] **Step 3:** Implement parsers per file. Disk usage uses `syscall.Statfs` per configured mount (default `/`).
- [ ] **Step 4:** Rerun. Expect PASS.
- [ ] **Step 5:** Commit `feat(agent): host metrics`.

### Task 3: cgroup workload collector

**Files:** Create `agent/internal/cgroups/cgroups.go`, Test `cgroups_test.go`, fixture tree `testdata/cgroup/system.slice/{fynix-api.service,docker-abc123.scope,libpod-def456.scope}/{cpu.stat,memory.current,memory.events,io.stat,cgroup.procs}` and `testdata/proc/<pid>/status`

**Interfaces:** Produces `func New(cgroupRoot, procRoot string) *Collector`; `func (c *Collector) Sample(now time.Time) ([]wire.Workload, error)` (kind `systemd`, `docker`, `podman`; docker/podman `name` is the 12-character id until enriched). Workloads capped at 256, largest memory first. `user` comes from the first pid in `cgroup.procs`.

- [ ] **Step 1: Failing tests.** `TestSystemdUnitUsesServiceName` (name `fynix-api.service`, user from `Uid` mapped by a passwd fixture), `TestCPUMillicoresFromUsageDelta` (usage_usec +3,000,000 over 30s gives 100), `TestOOMKillsFromMemoryEvents`, `TestDockerScopeGivesShortID`, `TestIgnoresSliceAndSessionCgroups` (`user.slice`, `session-*.scope`, `init.scope` skipped), `TestCapsAt256ByMemory` (300 fixtures generated in test, 256 kept, smallest dropped).
- [ ] **Step 2:** Run `go test ./internal/cgroups -count=1`. Expect FAIL.
- [ ] **Step 3:** Walk `system.slice` and nested slices (for example `system-firstfold\x2dwebsite.slice`, unescape `\x2d`). Cache previous counters by cgroup path for rates.
- [ ] **Step 4:** Rerun. Expect PASS.
- [ ] **Step 5:** Commit `feat(agent): cgroup workload collector`.

### Task 4: systemd state and restarts

**Files:** Create `agent/internal/systemdstate/systemdstate.go`, Test `systemdstate_test.go`

**Interfaces:** `func Parse(out string) map[string]State` where `State{Active string, Restarts int}`; `func Read(ctx context.Context) (map[string]State, error)` runs `systemctl show --type=service --property=Id,ActiveState,NRestarts --no-pager` with a 5-second timeout.

- [ ] **Step 1: Failing tests.** `TestParseBlocks` (two blank-line separated blocks, `NRestarts=3` parsed), `TestParseMissingNRestartsIsZero`, `TestFailedStateMapsToFailed`.
- [ ] **Step 2:** Run `go test ./internal/systemdstate -count=1`. FAIL.
- [ ] **Step 3:** Implement. Task 8 merges the result into workloads (`state`, `restarts`).
- [ ] **Step 4:** Rerun. PASS.
- [ ] **Step 5:** Commit `feat(agent): systemd state`.

### Task 5: Optional Docker enrichment

**Files:** Create `agent/internal/docker/docker.go`, Test `docker_test.go`

**Interfaces:** `func New(socketPath string) *Client` (nil client when path empty); `func (c *Client) Containers(ctx) (map[string]Info, error)` keyed by 12-char id with `Info{Name string, Labels map[string]string, Restarts int, Image string}`; `func (c *Client) Images(ctx) ([]wire.Software, error)`.

- [ ] **Step 1: Failing tests** against an `httptest` server on a unix socket: `TestContainersMapsNameAndLabels` (name has leading `/` stripped, compose label present), `TestSocketUnavailableReturnsError`, `TestNilClientReturnsEmpty`.
- [ ] **Step 2:** Run `go test ./internal/docker -count=1`. FAIL.
- [ ] **Step 3:** Use `net/http` with a unix-socket dialer, `GET /containers/json` and `/images/json`, read only, 3-second timeout.
- [ ] **Step 4:** Rerun. PASS.
- [ ] **Step 5:** Commit `feat(agent): optional docker enrichment`.

### Task 6: Software inventory

**Files:** Create `agent/internal/software/software.go`, Test `software_test.go`

**Interfaces:** `func ParseVersion(name, output string) string` (extracts the first version-looking token); `func Collect(ctx, docker []wire.Software) ([]wire.Software, wire.Facts)`; facts parts `os` from `/etc/os-release` PRETTY_NAME, `kernel` from `/proc/sys/kernel/osrelease`, `reboot_required` from `/var/run/reboot-required`.

Allowlist run with a 2-second timeout each, only when present: `nginx -v`, `postgres --version`, `psql --version`, `docker --version`, `containerd --version`, `node --version`, `python3 --version`, `sshd -V` (stderr), `openssl version`.

- [ ] **Step 1: Failing tests.** `TestParseVersionNginx` (`nginx version: nginx/1.24.0 (Ubuntu)` gives `1.24.0`), `TestParseVersionNodeStripsV`, `TestParseVersionSshd` (`OpenSSH_9.6p1 Ubuntu` gives `9.6p1`), `TestMissingBinarySkipped`, `TestOSReleasePrettyName`.
- [ ] **Step 2:** `go test ./internal/software -count=1`. FAIL.
- [ ] **Step 3:** Implement with the allowlist as a package variable.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(agent): software inventory`.

### Task 7: Spool and push client

**Files:** Create `agent/internal/spool/spool.go`, `agent/internal/push/push.go`, Tests `spool_test.go`, `push_test.go`

**Interfaces:** `spool.Open(dir string, max int) (*Spool, error)`; `(*Spool).Add(wire.Sample) error`; `(*Spool).Take(n int) ([]wire.Sample, func())` (commit func removes them); oldest dropped beyond `max` (120). `push.New(url, token string, hc *http.Client) *Client`; `(*Client).Send(ctx, wire.Payload) error` gzip POST with `Authorization: Bearer`, returns `push.ErrUnauthorized` on 401 and `push.ErrRejected` on other 4xx (not retried), nil on 2xx, plain error on 5xx or network failure.

- [ ] **Step 1: Failing tests.** `TestSpoolKeepsNewest120` (add 130, take returns the newest 120 in order), `TestSpoolSurvivesReopen`, `TestCommitRemovesTaken`, `TestSendGzipsAndSetsAuth` (server decodes gzip, checks header), `TestSend401IsUnauthorized`, `TestSend500IsRetryable`.
- [ ] **Step 2:** `go test ./internal/spool ./internal/push -count=1`. FAIL.
- [ ] **Step 3:** Spool is one JSON-lines file rewritten atomically (temp file, rename). Keep it simple.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(agent): spool and push`.

### Task 8: Agent main loop, unit file and smoke test

**Files:** Create `agent/main.go`, `agent/dist/status-board-agent.service`, Test `agent/main_test.go`

**Interfaces:** Flags and env `--url/SB_URL`, `--token/SB_TOKEN`, `--interval` (default 30s), `--docker-socket` (default empty), `--spool-dir` (default `/var/lib/status-board-agent`). `func run(ctx, cfg Config) error` ticks every interval: collect host, workloads, merge systemd state and Docker info, `spool.Add`, then `Send` all spooled samples (commit only on success). On `ErrUnauthorized` log once and keep spooling. Facts and software are sent every 10 minutes and on the first send.

Unit file contains `User=status-board-agent`, `MemoryMax=40M`, `CPUQuota=10%`, `NoNewPrivileges=yes`, `ProtectSystem=strict`, `ReadWritePaths=/var/lib/status-board-agent`, `Restart=always`.

- [ ] **Step 1: Failing tests.** `TestRunPushesSamplesToServer` (run with a fake `/proc` and cgroup fixture tree and a 50ms interval against `httptest`, assert at least 2 payloads arrive with `v == 1`), `TestRunBuffersWhileServerDown` (server returns 503 twice then 200, assert the first successful payload contains the earlier samples in ts order), `TestUnitFileHasLimits` (reads the unit file, asserts the three limit lines).
- [ ] **Step 2:** `go test . -count=1`. FAIL.
- [ ] **Step 3:** Implement. Make the roots (`/proc`, `/sys/fs/cgroup`) fields of `Config` so tests inject fixtures.
- [ ] **Step 4:** PASS. Then `GOOS=linux GOARCH=amd64 go build -o /dev/null .` and the same with `arm64`. Expect exit 0.
- [ ] **Step 5:** Commit `feat(agent): run loop and systemd unit`.

---

## Part B: Server

### Task 9: Migration

**Files:** Create `db/knex_migrations/2026-12-20-0000-server-monitoring.js`, Test `test/backend-test/test-servers-migration.js`

Tables, in the style of `2026-12-10-0000-error-tracking.js` (foreign keys, cascades):
- `server`: id, user_id (fk `better_auth_user`), name, token_hash, monitor_id (nullable fk `monitor`, set null), agent_version, facts (text JSON), software (text JSON), snapshot (text JSON, latest workloads), last_seen (datetime, nullable), last_seq (integer), created_date.
- `server_project`: id, server_id (fk, cascade), name, rules (text JSON), priority (integer), monitor_id (nullable fk monitor), error_project_id (nullable fk `error_project`), created_date. Index `(server_id, priority)`.
- `server_workload`: id, server_id (fk), kind, name, first_seen, last_seen, retired (boolean default false). Unique `(server_id, kind, name)`.
- `server_metric`: server_id, scope (integer: 0 host, -1 unassigned, project id otherwise), res (integer: 0 raw, 1 five-minute, 2 hourly), ts (integer seconds), cpu (integer millicores), mem (bigint), io_read, io_write, net_rx, net_tx (nullable), load1 (real, nullable), mem_total, swap_used, disk_used, disk_total (nullable). Primary key `(server_id, scope, res, ts)`.
- `server_event`: id, server_id, project_id (nullable), ts, kind (`restart|oom|status|agent_up|agent_down`), detail (string 300). Index `(server_id, ts)`.

- [ ] **Step 1: Failing test** `tables exist after patch`: with `TestDB`, assert all five tables exist and inserting two `server_metric` rows with the same key throws a unique error.
- [ ] **Step 2:** Run `TEST_BACKEND=1 node --import=tsx --test test/backend-test/test-servers-migration.js`. FAIL.
- [ ] **Step 3:** Write the migration, including `exports.down` dropping in reverse order.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: server monitoring tables`.

### Task 10: Servers module and tokens

**Files:** Create `server/servers/token.js`, `server/servers/servers.js`, Test `test/backend-test/test-servers-crud.js`

**Interfaces:** `generateToken(): string` (`sbs_` + 32 random bytes base64url), `hashToken(token): string` (sha256 hex). `createServer(userId, {name}): Promise<{server: PublicServer, token: string}>`, `listServers(userId)`, `getServer(userId, id)` (throws `Error("Server not found")` for another user's id), `renameServer(userId, id, name)`, `rotateToken(userId, id): Promise<string>`, `deleteServer(userId, id)`, `findByToken(token): Promise<ServerRow|null>`, `publicServer(row)` (no `token_hash`, parses JSON columns). Name is trimmed, 1 to 100 characters.

- [ ] **Step 1: Failing tests.** `createServer stores only the hash`, `findByToken returns the row and null for a wrong token`, `getServer rejects another user's server`, `rotateToken invalidates the old token`, `publicServer never exposes token_hash`, `createServer rejects an empty name`.
- [ ] **Step 2:** Run the file. FAIL.
- [ ] **Step 3:** Implement following `server/errors/projects.js` (`requireProject` pattern).
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: servers and tokens`.

### Task 11: Payload validation

**Files:** Create `server/servers/payload.js`, Test `test/backend-test/test-servers-payload.js`

**Interfaces:** `parsePayload(body: unknown, now?: number): ParsedPayload` throws `PayloadError` (`status` 400). Limits as exported constants: `MAX_SAMPLES=130`, `MAX_WORKLOADS=256`, `MAX_NAME=200`, `MAX_LABELS=20`, `MAX_LABEL_LEN=200`, `MAX_SOFTWARE=100`. Behaviour: `v` must be 1; strings are cut to limit and stripped of control characters; negative numbers become 0; samples with `ts` more than 300 seconds ahead of `now` or more than 7200 seconds behind are dropped; samples are returned sorted by `ts`; extra workloads beyond the cap are dropped.

- [ ] **Step 1: Failing tests.** `rejects v other than 1`, `drops samples from the future and from over 2 hours ago but keeps the rest`, `cuts a 5000 character name to 200`, `strips control characters from names and labels`, `keeps at most 256 workloads per sample`, `treats a negative cpu value as 0`, `sorts samples by ts`, `rejects a body that is not an object`.
- [ ] **Step 2:** Run the file. FAIL.
- [ ] **Step 3:** Implement as plain functions, no schema library.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: agent payload validation`.

### Task 12: Rules, matching and suggestions

**Files:** Create `server/servers/matching.js`, Test `test/backend-test/test-servers-matching.js`

**Interfaces:** Rule `{type: "unit"|"container"|"compose"|"user"|"command", pattern: string}`, `*` glob only. `workloadKey(w): string` (`${kind}:${name}`). `matchRule(rule, workload): boolean` (`unit` matches systemd name, `container` matches docker or podman name, `compose` matches label `com.docker.compose.project`, `user` matches `user`, `command` matches name for `process` kind). `assign(workloads, projects): Map<string, number|null>` where projects are `{id, priority, rules}` and the first by ascending priority wins. `validateRules(rules): Rule[]` throws on an empty list, unknown type, empty pattern, or more than 20 rules. `suggest(workloads, existingProjects): Suggestion[]` where `Suggestion = {name, rules, workloadKeys}`: group by compose label first, then systemd units sharing a prefix before the first `-` or `@` (at least 2 members), then by user when a user owns at least 2 ungrouped workloads. Never suggest a group already covered by an existing project.

- [ ] **Step 1: Failing tests.** `first matching project wins and counts once`, `a star pattern captures everything and leaves nothing unassigned`, `unit pattern fynix-* matches fynix-api.service`, `compose rule uses the compose label`, `validateRules rejects empty lists`, `suggest groups firstfold-app firstfold-app2 firstfold-website@3000 under firstfold`, `suggest skips groups an existing project already matches`.
- [ ] **Step 2:** Run the file. FAIL.
- [ ] **Step 3:** Implement. Compile globs to anchored regexes with escaping of every other character.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: project rules and suggestions`.

### Task 13: Status derivation

**Files:** Create `server/servers/status.js`, Test `test/backend-test/test-servers-status.js`

**Interfaces:** `deriveProjectStatus({matched, registered, restartsLast10m, newOom, serverSilent, hasMatchedEver}): {status: "up"|"degraded"|"down"|"unknown", reason: string}` where `matched` are the project's workloads in the latest sample (`{key, state}`), `registered` the keys of non-retired registry entries assigned to this project. Order of checks: `serverSilent` gives `unknown` ("Agent is silent"); `!hasMatchedEver` gives `unknown` ("No workload has matched yet"); a registered key missing from `matched` or any matched `state !== "running"` gives `down` with the names in `reason`; `restartsLast10m > 3` or `newOom` gives `degraded`; else `up`.

- [ ] **Step 1: Failing tests.** `down when a registered workload is missing from the latest sample`, `down when a matched unit has state failed`, `degraded at 4 restarts in 10 minutes but up at 3`, `degraded on a new oom kill`, `unknown while the server is silent even if workloads are missing`, `unknown when rules never matched`, `retired workloads are not required` (retired key absent from `registered`, result up).
- [ ] **Step 2:** Run the file. FAIL.
- [ ] **Step 3:** Implement as a pure function. Truncate `reason` to 200 characters.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: project status derivation`.

### Task 14: Ingest pipeline and router

**Files:** Create `server/servers/ingest.js`, `server/routers/server-agent-router.js`; Modify `server/server.js` (mount router before body parsers, like `createErrorIngestRouter` at line 213, and register the socket handler in the connection block near line 1434); Test `test/backend-test/test-servers-ingest.js`

**Interfaces:** `createServerIngest({onChange}): {accept(serverRow, parsed): boolean, drain(): Promise<void>}` (single-flight queue, caps 100 queued per server like `createIngest`). `createServerAgentRouter({ingest, requestsPerMinute = 30}): express.Router` handling `POST /api/agent/v1/ingest` (Bearer token, gzip body up to 2 MB compressed and 10 MB inflated, 401 on bad token, 429 with `Retry-After`, 413, 400 on `PayloadError`, 202 on accept). For each sample, in order: skip when `ts <= server.last_seq`; assign workloads to projects with `assign`; upsert the registry (`first_seen`, `last_seen`, `retired` untouched); write host, per-project (sum of cpu, mem, io, net) and unassigned rows into `server_metric` with `res = 0` and `ts` floored to 30 seconds (insert or ignore on key conflict); append `server_event` rows for restart count increases, new oom kills and status changes; then update `last_seen`, `last_seq`, `agent_version`, `facts`, `software`, `snapshot` on the server row. Emits `onChange(userId, serverId)`.

- [ ] **Step 1: Failing tests** (Express app plus `TestDB`, as in `test-errors.js`): `valid batch returns 202 and writes host and project rows`, `unknown token returns 401 and writes nothing`, `the same batch posted twice writes each row once`, `older samples after newer ones are ignored and last_seen does not move back`, `workloads matching no project are summed into the unassigned scope`, `host cpu equals sum of project and unassigned cpu for workload-derived scopes is not required but per-project rows sum correctly`, `a restart count increase writes a restart event`, `oversized body returns 413`, `34th request in a minute returns 429`.
- [ ] **Step 2:** Run the file. FAIL.
- [ ] **Step 3:** Implement. Wrap each sample in one knex transaction. Mount in `server.js`.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: agent ingest`.

### Task 15: Monitor types and linked monitors

**Files:** Create `server/monitor-types/server-agent.js`, `server/monitor-types/server-project.js`; Modify `server/status-board-server.js` (register next to line 108), `server/servers/servers.js` and a new `server/servers/projects.js` (create and delete linked monitors); Test `test/backend-test/test-servers-monitors.js`

**Interfaces:** `server-agent` `check()` reads the server row linked by `monitor_id`: UP when `last_seen` is within 90 seconds, otherwise throws `Agent silent for N minutes`. `server-project` `check()` computes status with `deriveProjectStatus` from the latest snapshot and registry: `up` sets UP, `degraded` sets PENDING with the reason, `down` throws the reason, `unknown` sets PENDING. `projects.js` exports `createProject(userId, serverId, {name, rules, errorProjectId?})`, `saveProject`, `deleteProject`, `listProjects(userId, serverId)`, `reorderProjects(userId, serverId, ids)`, `retireWorkload(userId, serverId, key)`. Creating a server or project creates its monitor with `R.dispense("monitor")` (fields `name`, `type`, `interval: 60`, `user_id`, `active: 1`, call `bean.validate()` then `R.store(bean)`), like the `add` handler in `server/server.js` around line 500. `startMonitor(userID, monitorID)` is private to `server/server.js`, so it is injected: every function in `projects.js` and `servers.js` that creates a monitor takes a `hooks` argument `{startMonitor: (userId, monitorId) => Promise<void>}` and calls it after the row is stored (tests pass a recording stub). Deleting uses the existing `Monitor.deleteMonitor(monitorId, userId)` from `server/model/monitor.js`, which stops the running check and removes the row.

- [ ] **Step 1: Failing tests.** `server-agent is UP right after a report and DOWN after 120 seconds of silence`, `server-project is DOWN when a registered unit is missing`, `server-project is PENDING while the server is silent`, `creating a project creates a monitor of type server-project owned by the user`, `deleting a project deletes its monitor`, `projects of another user cannot be saved`.
- [ ] **Step 2:** Run the file. FAIL.
- [ ] **Step 3:** Implement and register both types.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: server and project monitors`.

### Task 16: Rollup job and retention

**Files:** Create `server/jobs/rollup-server-metrics.js`; Modify `server/jobs.js` (add `{name: "rollup-server-metrics", interval: "*/5 * * * *"}`); Test `test/backend-test/test-servers-rollup.js`

**Interfaces:** `rollupServerMetrics(now = Date.now()): Promise<{rolled5m: number, rolled1h: number, deleted: number}>`. Rolls raw rows older than 10 minutes into 5-minute averages (`res = 1`, `ts` floored to 300; cpu, mem, io, net averaged as integers), five-minute rows older than 2 hours into hourly (`res = 2`), then deletes raw rows older than 48 hours, five-minute rows older than 30 days and hourly rows older than 365 days. Idempotent: running twice changes nothing.

- [ ] **Step 1: Failing tests.** `averages ten raw rows into two five-minute rows`, `running twice is a no-op`, `deletes raw rows older than 48 hours but keeps their rollups`, `keeps hourly rows for a year`, `does not roll the current incomplete bucket`.
- [ ] **Step 2:** Run the file. FAIL.
- [ ] **Step 3:** Implement with `INSERT ... SELECT ... GROUP BY` and `ON CONFLICT DO NOTHING`.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: metric rollups`.

### Task 17: Query layer and socket handler

**Files:** Create `server/servers/metrics.js`, `server/servers/agent-version.js` (exports `LATEST_AGENT_VERSION` read from `agent/VERSION`), `server/socket-handlers/server-socket-handler.js`; Test `test/backend-test/test-servers-metrics.js`

**Interfaces:** `RANGES = {"1h":3600,"6h":21600,"24h":86400,"7d":604800,"30d":2592000,"1y":31536000}`. `pickResolution(range): 0|1|2` (raw up to 24h, five-minute up to 30d, hourly beyond). `getSeries(userId, serverId, {scope, range}): {resolution, points: Point[]}`; `getStacked(userId, serverId, {range, metric: "cpu"|"mem"}): {resolution, series: [{scope, name, points: [{ts, value}]}], host: [{ts, value}]}` (series sorted by area, top 7 projects plus an `Other` series; Unassigned always its own series); `getFleet(userId): {servers: FleetServer[], totals}` where `FleetServer` has status, last_seen, host cpu/mem/disk percent, a 24h sparkline for cpu and mem (48 points), project chips `{id, name, status}`. Socket events (all through the `handle` helper pattern of `error-socket-handler.js`, user-scoped): `getFleet`, `getServer`, `addServer`, `renameServer`, `rotateServerToken`, `deleteServer`, `getServerSeries`, `getServerStacked`, `getServerProjects`, `suggestServerProjects`, `previewServerRules`, `saveServerProject`, `deleteServerProject`, `reorderServerProjects`, `getServerProjectEvents`, `retireServerWorkload`. `io.to(userId).emit("serversChanged", serverId)` after ingest.

- [ ] **Step 1: Failing tests.** `pickResolution maps 24h to raw and 7d to five-minute`, `getSeries returns points ascending and only for the owner`, `getStacked puts the 8th and later projects into Other`, `getStacked series plus unassigned sums to host cpu within one millicore per point` (feeds a known ingest), `getFleet marks a server down when silent`, `previewServerRules returns the matched workload names and count without saving`.
- [ ] **Step 2:** Run the file. FAIL.
- [ ] **Step 3:** Implement. Register the handler in `server/server.js` next to `errorSocketHandler(socket)` as `serverSocketHandler(socket, {startMonitor})`, passing the private `startMonitor` function down to the Task 15 hooks. After creating a monitor the handler also calls `server.sendUpdateMonitorIntoList(socket, monitorId)` so it shows in the monitor list at once. The ingest `onChange` is `(userId, serverId) => io.to(userId).emit("serversChanged", serverId)`, wired the same way as `errorIngest` at line 210.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: server queries and socket events`.

### Task 18: Agent distribution and install script

**Files:** Modify `server/routers/server-agent-router.js` (add `GET /agent/install.sh`, `GET /agent/download/:arch`), `docker/dockerfile` (a Go build stage for the agent beside `build_healthcheck`, copying both binaries to `/app/agent/dist/status-board-agent-linux-amd64` and `-arm64`), `.dockerignore` (allow `agent/`); Test `test/backend-test/test-servers-install.js`

**Interfaces:** `GET /agent/install.sh?token=...` returns a POSIX shell script (token and base URL filled in) that: checks `uname -m` and cgroup v2, downloads the binary from `/agent/download/<arch>` and verifies a `.sha256` served beside it, creates user `status-board-agent`, installs the unit file with the limits, writes `/etc/status-board-agent.env` with mode 600, and enables the service. Unknown arch returns 404. The token in the script is whatever the caller passed and is never logged.

- [ ] **Step 1: Failing tests.** `install.sh includes the base url and token and the three limit lines`, `download serves a file for amd64 and arm64 and 404 for mips`, `sha256 route matches the file`, `install.sh refuses a missing token with 400`.
- [ ] **Step 2:** Run the file. FAIL.
- [ ] **Step 3:** Implement. Test with fixture binaries in a temp dir set through `SB_AGENT_DIST`.
- [ ] **Step 4:** PASS. Then `docker build -f docker/dockerfile --target build_agent .` is NOT run here (heavy). Instead run `GOOS=linux GOARCH=arm64 go build` from Task 8 as the check, and note the Dockerfile stage for the owner's deploy review.
- [ ] **Step 5:** Commit `feat: agent distribution and installer`.

---

## Part C: UI

Design read: dense ops dashboard inside an existing design system, for the owner scanning many servers quickly. The project's `DESIGN_SYSTEM.md` outranks the generic taste skill: use its tokens, Geist and Geist Mono (numbers in mono), the `ui/` components, and the existing radius scale. Dials: low variance, motion only for state change, density medium-high. Information is layered so nothing needs reading until asked for:

1. **Fleet:** what needs attention first, then everything else.
2. **Server:** one answer to "who is using this server", then detail.
3. **Project:** why it is in this state, then its history.

```
Fleet  /servers
+ Attention strip: only down or degraded servers and projects, or "All clear" +
+ 4 StatTiles: Online | Projects down | Hottest project | Pending security (hidden until phase 2)+
+ Server cards (grid): name, status pill, CPU/Mem/Disk bars, 24h sparkline, project chips +

Server  /servers/:id           [range 1h 6h 24h 7d 30d 1y]  (one range for the whole page)
+ Header: name, status, OS, kernel, uptime, agent version (outdated flag), last seen
+ Tabs: Overview | Projects | Software | Settings
+ Overview: Stacked "Who is using it" CPU chart, same for Memory, then host Disk and Network charts
+ Projects: ProjectCards sorted by share of host, each with sparkline, share bar, status, restarts and OOM badges

Project /servers/:id/projects/:pid
+ Status banner with reason, linked monitor and error project, rules button
+ Charts (CPU, Memory, I/O, Network) + Event timeline + Workload table
```

### Task 19: Frontend foundation

**Files:** Create `src/util-servers.js`, `src/mixins/servers.js`, Test `test/backend-test/test-servers-util.js`; Modify `src/router.js` (routes `/servers`, `/servers/new`, `/servers/:id(\\d+)`, `/servers/:id(\\d+)/projects/:projectId(\\d+)`), `src/layouts/Layout.vue` (sidebar link with a count of down servers and projects, bottom-nav link), `src/components/CommandPalette.vue` (go to Servers), `src/lang/en.json`, `src/assets/ui/theme.css` (categorical series palette)

**Interfaces:** `formatBytes(n): string` (`1.5 GB`), `formatRate(bps): string`, `formatPercent(x): string` (one decimal under 10), `formatDuration(seconds): string`, `cpuPercent(millicores, cpuCount): number`, `seriesColor(index): string` (returns `var(--series-N)`, index wraps at 8; index -1 returns `var(--text-tertiary)` for Other). `callServers(event, ...args)` in the mixin, same shape as `callErrors`. Theme defines `--series-1` to `--series-8` for light and dark, checked for 3:1 against `--surface-raised` in both modes (use the `dataviz` skill's validator).

- [ ] **Step 1: Failing tests.** `formatBytes(1536 * 1024 * 1024) is "1.5 GB"`, `formatDuration(93784) is "1d 2h"`, `cpuPercent(2000, 4) is 50`, `seriesColor wraps and returns the Other color for -1`, `formatPercent(0.04) is "0.0%"`.
- [ ] **Step 2:** Run the file. FAIL.
- [ ] **Step 3:** Implement. Add translation keys under a `servers` group; run `check-translations` test after.
- [ ] **Step 4:** PASS. Run `TEST_BACKEND=1 node --import=tsx --test test/backend-test/check-translations.test.js`. PASS.
- [ ] **Step 5:** Commit `feat(ui): servers foundation`.

### Task 20: Chart components

**Files:** Create `src/components/servers/Sparkline.vue`, `UsageChart.vue`, `StackedUsageChart.vue`, `RangePicker.vue`, `StatusPill.vue`

**Interfaces:**
- `Sparkline` props `{points: number[], height?: number, tone?: "neutral"|"warn"|"down"}`: no axes, 1.5px line, no animation.
- `UsageChart` props `{title, points: {ts, value}[], unit: "percent"|"bytes"|"rate", max?: number, loading, error}`: line with soft area, tooltip with exact value and time, hidden table fallback and `aria-label` summarising min, max and latest.
- `StackedUsageChart` props `{title, series: {name, color, points}[], host: {ts, value}[], metric, loading, error}`: stacked areas by project, host total as a line above, legend items toggle series, hover shows ranked values for that moment.
- `RangePicker` v-model of `"1h"|"6h"|"24h"|"7d"|"30d"|"1y"`, keyboard accessible (uses `SegmentedControl`).
- `StatusPill` props `{status: "up"|"degraded"|"down"|"unknown"|"maintenance"}`: icon plus text, never color alone.

Each shows a `Skeleton` while loading, an `EmptyState` when no points ("No data in this range yet"), and an inline retry message on error. Charts disable animation under reduced motion. Numbers use `var(--font-mono)`.

- [ ] **Step 1: Failing check** by writing a small node test that imports the pure helpers these components use (`toChartData(series)`, `summarise(points)`) from `src/util-servers.js` and asserts a 3-point series produces the stacked dataset order and the aria summary string.
- [ ] **Step 2:** Run it. FAIL.
- [ ] **Step 3:** Add the helpers, then the five components with vue-chartjs. Follow the style conventions of `Details.vue` charts.
- [ ] **Step 4:** PASS, then `npx eslint src/components/servers src/util-servers.js`. Expect no errors.
- [ ] **Step 5:** Commit `feat(ui): server charts`.

### Task 21: Fleet overview page

**Files:** Create `src/pages/Servers.vue`, `src/components/servers/ServerCard.vue`

Layout as in the sketch above. Attention strip lists each down server and each down or degraded project as one line with a link, and reads "Everything is running" when empty. Cards sort by status (down, degraded, up), then name, with a filter box and a status filter. `ServerCard` shows name, `StatusPill`, three labelled bars (CPU, Memory, Disk) that turn warn at 80% and down at 95%, a 24h CPU sparkline, and up to 4 project chips with "+N" overflow. Live updates via `serversChanged`. Empty state links to the add-server page. Mobile: single column, attention strip first.

- [ ] **Step 1: Failing check:** a node test for `fleetAttention(fleet)` in `src/util-servers.js` (returns ordered attention items: servers down before projects down before degraded; empty array when all up).
- [ ] **Step 2:** Run. FAIL.
- [ ] **Step 3:** Implement helper, page and card. Use `PageHeader`, `StatTile`, `EmptyState`, `Skeleton`, `AppButton`.
- [ ] **Step 4:** PASS, then `npx eslint src/pages/Servers.vue src/components/servers/ServerCard.vue` clean. Open the page in the browser pane with fixture data from Task 25's seed script and check light and dark.
- [ ] **Step 5:** Commit `feat(ui): fleet overview`.

### Task 22: Add server page

**Files:** Create `src/pages/ServerNew.vue`

Step 1 asks for a name. Step 2 shows the token once with a copy button, the one-line install command (`curl -fsSL <base>/agent/install.sh?token=... | sudo sh`) and an optional "This server runs Docker" switch that adds `SB_DOCKER_SOCKET=/var/run/docker.sock` with a plain warning that the socket gives root-level access. A live status line reads "Waiting for the first report" and turns to a link to the server when `serversChanged` arrives for it. Leaving the page before the first report keeps the server; the token cannot be shown again (rotate instead).

- [ ] **Step 1: Failing check:** node test for `installCommand({baseUrl, token, docker})` (contains the token once, adds the docker line only when set, base URL without trailing slash).
- [ ] **Step 2:** Run. FAIL.
- [ ] **Step 3:** Implement helper and page.
- [ ] **Step 4:** PASS and eslint clean.
- [ ] **Step 5:** Commit `feat(ui): add server`.

### Task 23: Server detail page

**Files:** Create `src/pages/ServerDetail.vue`, `src/components/servers/ProjectCard.vue`

Header and tabs as sketched. One `RangePicker` drives every chart on the page. Overview: `StackedUsageChart` for CPU and for Memory, then `UsageChart` for disk used and network. Projects tab: `ProjectCard` grid sorted by share of host CPU, each with name, `StatusPill`, sparkline, a share-of-host bar, restart and OOM badges for the last 24 hours, and a final "Unassigned" card with a "Create a project from these" action. Software tab: a grouped list (System, Runtimes, Containers) with versions in mono and an "Update available" flag for the agent only (`LATEST_AGENT_VERSION`). Settings tab: rename, rotate token (confirm dialog, shows new token once), delete (typed-name confirmation).

- [ ] **Step 1: Failing check:** node test for `shareOfHost(projectCpu, hostCpu)` and `sortProjects(projects)` in `src/util-servers.js` (share capped at 100, sort by share descending, Unassigned last).
- [ ] **Step 2:** Run. FAIL.
- [ ] **Step 3:** Implement helpers, page and card.
- [ ] **Step 4:** PASS and eslint clean. Visual check in the browser pane, light and dark, at 1440 and 390 pixel widths.
- [ ] **Step 5:** Commit `feat(ui): server detail`.

### Task 24: Project page and rules editor

**Files:** Create `src/pages/ServerProject.vue`, `src/components/servers/RulesEditor.vue`, `EventTimeline.vue`, `WorkloadTable.vue`

Project page: status banner (pill, reason, since when), links to the linked monitor and error project, four charts, `EventTimeline` (restart, oom and status events, newest first, grouped by day), `WorkloadTable` (current workloads: name as plain text, kind, user, state, CPU, memory, sortable, with a "Stop requiring this" action calling `retireServerWorkload`). `RulesEditor` is a dialog opened from "Edit rules" and from "Create a project": left side the rule rows (type select, pattern input, remove), right side a live preview of matched workloads (debounced `previewServerRules`), a "Suggestions" strip of one-click groups from `suggestServerProjects`, and a drag handle list (or up and down buttons) for project priority. Names and labels are rendered as text, never as HTML. An empty rule list disables Save with an inline reason.

- [ ] **Step 1: Failing check:** node test for `describeRule(rule)` (`unit fynix-*` gives "Systemd unit matches fynix-*") and `rulesValid(rules)` (false for empty, true otherwise) in `src/util-servers.js`.
- [ ] **Step 2:** Run. FAIL.
- [ ] **Step 3:** Implement helpers and components. Include a workload name containing `<img src=x onerror=...>` in the Task 25 fixture and assert it appears as text.
- [ ] **Step 4:** PASS and eslint clean.
- [ ] **Step 5:** Commit `feat(ui): server project page and rules editor`.

### Task 25: End-to-end check with fixture data

**Files:** Create `extra/seed/seed-servers.js`, Test `test/e2e/specs/servers.spec.js`

`seed-servers.js` follows `extra/seed/seed-projects.js` and inserts one server with 48 hours of synthetic metrics, 3 projects (Docker compose, systemd prefix, user rule), one Unassigned workload and a hostile-name workload. The e2e spec: sign in, open `/servers`, assert the attention strip and a card, open the server, assert the stacked chart canvas, open a project, open the rules editor and assert the preview count, and assert the hostile name is visible as text with no injected element.

- [ ] **Step 1:** Write the spec.
- [ ] **Step 2:** Run only this spec: `npx playwright test test/e2e/specs/servers.spec.js`. FAIL (no data or pages).
- [ ] **Step 3:** Make the seed work against a dev server started on a free port with a temp data dir.
- [ ] **Step 4:** Rerun. PASS. Stop the dev server you started.
- [ ] **Step 5:** Commit `test: servers e2e`.

### Task 26: Documentation and final checks

**Files:** Create `docs/server-monitoring.md` (install, `--docker-socket` warning, what is collected, retention, limits, uninstall); Modify `docs/README.md` (link)

- [ ] **Step 1:** Write the doc in plain words (no em-dashes).
- [ ] **Step 2:** Run `npm run lint`. Expect no errors.
- [ ] **Step 3:** Run each new backend test file once, serially: `test-servers-migration.js`, `-crud.js`, `-payload.js`, `-matching.js`, `-status.js`, `-ingest.js`, `-monitors.js`, `-rollup.js`, `-metrics.js`, `-install.js`, `-util.js`, plus `check-translations.test.js`. Expect all PASS. Run `cd agent && go vet ./... && go test ./... -count=1 -p 1`. Expect PASS.
- [ ] **Step 4:** Run `npm run build` once. Expect success.
- [ ] **Step 5:** Commit `docs: server monitoring`. Report results to the owner and ask before any merge or deploy.
