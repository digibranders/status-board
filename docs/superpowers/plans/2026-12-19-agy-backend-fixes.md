# Antigravity follow-up: backend review fixes and Task 27

Paste the block below into the Antigravity app, in the same project, on branch `feat/server-monitoring-backend`.

```
Follow-up to the server monitoring backend (branch feat/server-monitoring-backend). A review of Tasks 1 to 18 found the issues below. Fix them, then do Task 27 (backend half). Same ground rules as before: never push, light machine load (run only the targeted test files, one at a time, `nice -n 15`), no em-dashes in prose or comments, commit by path with small commits, update docs/superpowers/plans/agy-progress.md, and stop and report if a fix needs a decision you cannot make from the plan.

Part A: fixes. Write the failing test first for each, in the matching existing test file.

A1. server_event grows forever and ingest reads all of it (server/servers/ingest.js, server/jobs/rollup-server-metrics.js).
 - In process(), replace the query that loads every status event for the server with one that returns only the latest status event per project (a grouped subquery on max(id), or a per-project limit 1). Behaviour must not change.
 - Prune server_event rows older than 90 days in the rollup job (same transaction pattern, keyed on ts). Return the count in the job result.
 - Tests: ingest still emits a status event only when the status changes; prune removes only events older than 90 days.

A2. Outage replay cost (ingest.js). The per-workload upsert into server_workload runs for every workload of every sample, up to 130 samples by 256 workloads. Collect the latest first_seen/last_seen per (kind, name) across the whole payload and upsert them once per payload, in one transaction or a few batched inserts, before the per-sample loop. Keep per-sample metric and event logic exactly as is. Test: a payload with 130 samples and 256 workloads produces one row per workload with last_seen equal to the newest sample, and the existing ingest tests still pass.

A3. Rollup scans everything every run (rollup-server-metrics.js). Add a lower time bound to each rollup SELECT so a run only reads rows from the last 6 hours (raw to 5m) and the last 3 days (5m to 1h) before the cutoff, instead of the whole retention window. Test that a bucket older than the window that already exists is untouched and that rolling up twice is still idempotent.

A4. Late samples never reach a bucket that was already rolled up. Change the rollup insert from DO NOTHING to an upsert that recomputes the bucket (ON CONFLICT(server_id, scope, res, ts) DO UPDATE with the new averages) for buckets inside the lookback window from A3. Test: roll up, ingest a late raw sample inside that 5 minute bucket, roll up again, and the bucket average includes it.

A5. A retired workload that reappears stays retired (ingest.js upsert merges only last_seen). When a retired workload is seen again, set retired to false and add a restart-style event? No event, just un-retire. Test it.

A6. createServer is not atomic (server/servers/servers.js). Insert the monitor and the server row in one knex transaction, or delete the monitor when the server insert throws. Same check for createProject in projects.js. Test: force the server insert to fail and assert no orphan monitor row remains.

A7. Install script token handling (server/routers/server-agent-router.js).
 - Keep GET /agent/install.sh?token=... working (the UI uses it) but send `Cache-Control: no-store` and `Referrer-Policy: no-referrer`, and add one line to the install output telling the user the token appears in access logs and can be rotated in the UI.
 - Rate limit unauthenticated ingest attempts: at most 60 failed token lookups per minute per client IP (use req.ip), then 429 with Retry-After. Test it with the injected clock.

A8. Docker socket option (install script). The unit runs as status-board-agent with no docker group. When SB_DOCKER_SOCKET is set at install time, look up the group that owns that socket (`stat -c %G`) and add `SupplementaryGroups=<group>` to the unit, and print a clear note that this grants the agent read access to the Docker API. Do not change the default (no socket). Extend test-servers-install.js to assert the unit text with and without the variable.

A9. Document in docs/superpowers/plans/servers-ui-contract-notes.md or a new docs/status-board-agent.md section that nginx needs `client_max_body_size 3m;` on the /api/agent/ location (default 1m can reject a large replay batch).

Part B: Task 27 backend half. The spec is on the local branch docs-project-icons. Bring it in with `git checkout docs-project-icons -- docs/superpowers/plans/2026-12-19-server-project-icons.md` and implement only its "Backend half" section exactly as written (migration, server/servers/icon.js, validateIconUrl, iconConfig, projects.js and metrics.js changes, reply fields, contract notes update, test-servers-icon.js with every listed case). Do not touch anything under src/.

Verification before you report: run each test-servers-*.js file one at a time (the two that boot the server need a placeholder dist/index.html; create it if missing and do not commit it), eslint on every file you changed, and `go vet ./...` in agent/ only if you touched agent/. Report per item: commit hash, test file and result, and anything you did differently from this prompt and why.
```
