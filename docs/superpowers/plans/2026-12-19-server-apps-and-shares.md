# Apps inside projects, and "% of server" everywhere (Tasks 28 to 33)

Extends the phase 1 plan. Backend tasks (28 to 30) run after the fix prompt and Task 27 are committed on `feat/server-monitoring-backend`, because they touch the same files (`ingest.js`, `metrics.js`, `projects.js`, `matching.js`, `status.js`). UI tasks (31 to 33) run in the UI session once the contract section below is committed.

## Why

1. A project card shows `0.32 cores` and `2 GB`, but not how big that is for the whole server. The existing "Share of host" is the share of what is currently in use (a project can be 60% of a nearly idle server). The owner wants both numbers.
2. One project is often several apps on the same server. Verified on `firstfold-vps` (running systemd units, each with its own Linux user): Fynix has `fynix-admin`, `fynix-api`, `fynix-app`, `fynix-cms` (user `fynixcms`), `fynix-leads` (user `fynixleads`), `fynix-sales` (user `fynixsales`). Firstfold has `firstfold-admin`, `firstfold-app`, `firstfold-app2` and three instances of `firstfold-website@PORT`. Brandbasket has `-admin`, `-cms`, `-customer`. Today they are one flat workload table.

## Decisions

- **Apps live inside a project** (Server, then Project, then App), not as separate projects. The fleet stays one row per product (7 projects), status and alerts stay at product level, and an owner can still open "Fynix" and see which app is hot or down. Making each app a project would give about 25 cards and no product-level status.
- Apps are optional. A project without apps behaves exactly as today. Workloads that match the project but no app are shown as "Other".
- Two percentages, always labelled: **% of server** (capacity: millicores over `cpu_count * 1000`, bytes over `mem_total`) is the main number; **% of what is in use** (the current "Share of host") is secondary.
- Per-app history is stored (same `server_metric` table), per-app status is derived, but there is no separate monitor or notification per app. The project monitor reason names the app, for example `Leads: fynix-leads.service is not running`.

## Definitions (use these exact names)

- `cpuServerPct = round1(cpu_millicores / (cpu_count * 1000) * 100)`, `memServerPct = round1(mem_bytes / mem_total * 100)`. Null when `cpu_count` or `mem_total` is 0 or unknown.
- `cpuUsedPct = round1(cpu / hostCpu * 100)`, `memUsedPct = round1(mem / hostMem * 100)`. Null when host value is 0.
- `round1` rounds to one decimal.
- Metric scopes: `0` host, `-1` unassigned, `-2` folded `"Other"` series in stacked replies, `> 0` project id, `<= -3` app. `appScope(appId) = -(appId + 2)`, `isAppScope(scope) = scope <= -3`. Put both helpers in `server/servers/scope.js`.
- Project totals include every workload of the project, apps and Other alike. App totals are a subset. Never add app rows to project or host sums.

## Contract changes (the UI builds against this; update `servers-ui-contract-notes.md` in the same commit)

All new fields are additive.

App objects everywhere also carry `url` (string or null).

`getServerProjects(serverId)`: reply adds `hostMem` (latest host bytes in use), `hostMemTotal`, and `hostCpuCount` stays. Each `projects[]` entry adds `cpuServerPct, memServerPct, cpuUsedPct, memUsedPct`, `appCount`, and `apps: [{ id, name, priority, status, reason, rules, cpu, mem, cpuServerPct, memServerPct, cpuUsedPct, memUsedPct, spark: number[48], restarts24h, oom24h, workloadCount, instanceCount }]` (empty when none) and `other: { cpu, mem, cpuServerPct, memServerPct, workloadCount } | null` (null when the project has no apps). `unassigned` adds the same four percentages.

`getServerProjectEvents(serverId, projectId)`: `project` adds the four percentages, `apps` (same shape as above), `other`. `events[]` adds `appId` (number or null). `workloads[]` adds `appId`, `cpuServerPct`, `memServerPct`.

`getServerStacked(serverId, { range, metric, by })`: new `by` option, `"project"` (default, as today) or `"app"` with a required `projectId`. For `by: "app"`, `series[]` are the project's apps plus `Other`, and `host` is the project total. Reply adds `capacity: { cpuMillicores, memBytes }` (server totals, null when unknown) so the chart can show percentages.

`getServerSeries(serverId, { scope, range })`: `scope` may be an app scope (`<= -3`) of a project on that server.

`getFleet`: each `servers[].projects[]` chip adds `appCount` and `appsNeedingAttention` (count of apps not `up`).

`suggestServerProjects(serverId)`: each suggestion adds `apps: [{ name, rules, workloadKeys }]` (empty for single-service projects).

New writes (all return `{ ok, ... }`): `saveServerApp(serverId, projectId, { id?, name, url?, rules })` replies `app: { id }`; `deleteServerApp(serverId, projectId, appId)`; `reorderServerApps(serverId, projectId, ids)`. `saveServerProject` keeps its shape; `rules` may now be empty when the project has at least one app.

## Backend tasks (Antigravity)

### Task 28: percentages (no schema change)

**Files:** Create `server/servers/shares.js`, Test `test/backend-test/test-servers-shares.js`; Modify `server/servers/metrics.js`, `docs/superpowers/plans/servers-ui-contract-notes.md`

**Interfaces:** `shares.js` exports `round1(n)`, `serverShares({cpu, mem, cpuCount, memTotal, hostCpu, hostMem}): {cpuServerPct, memServerPct, cpuUsedPct, memUsedPct}`.

- [ ] Failing tests: `16 cores and 320 millicores gives cpuServerPct 2.0`, `memory 2 GB of 16 GB gives 12.5`, `null when cpu_count is 0`, `null used share when host is 0`, `rounds to one decimal`, `getServerProjects returns the percentages and hostMem fields`, `workload rows carry the percentages`.
- [ ] Implement and wire into `getServerProjects`, `getServerProjectEvents`, `getServerStacked` (`capacity`). Host memory total comes from `facts.mem_total`, host CPU count from `facts.cpu_count`, latest host values from the scope 0 raw row.
- [ ] Run the new test and `test-servers-metrics.js` one at a time, eslint, commit `feat: percent of server for projects and workloads`.

### Task 29: apps data model, matching, ingest, status

**Files:** Create `db/knex_migrations/2026-12-22-0000-server-apps.js`, `server/servers/scope.js`, `server/servers/apps.js`, Test `test/backend-test/test-servers-apps.js`; Modify `server/servers/matching.js`, `ingest.js`, `status.js` (only if needed), `projects.js` (delete cascades), `metrics.js`

**Interfaces:**
- Table `server_app`: `id` increments, `server_id` FK cascade, `project_id` FK cascade, `name` string(100), `url` string(200) nullable, `rules` text JSON, `priority` integer, `created_date`. Index on `(project_id, priority)`. `server_event` gains nullable `app_id` integer (set null on delete).
- `matching.assign(workloads, projects)` keeps returning `Map<key, projectId|null>`. New `assignApps(workloads, projects): Map<key, {projectId: number|null, appId: number|null}>` where each project has `apps: [{id, priority, rules}]`. A workload belongs to a project if the project's rules or any of its apps' rules match (effective rules are the union). Project order and first-match-wins across projects is unchanged. Inside the winning project the app is the first app, by priority then id, whose rules match; otherwise `appId` is null.
- `apps.js`: `listApps(userId, serverId, projectId)`, `saveApp(userId, serverId, projectId, input)`, `deleteApp(userId, serverId, projectId, appId)`, `reorderApps(userId, serverId, projectId, ids)`. Every function checks the server belongs to `userId` and the project belongs to the server. Validate name (1 to 100), rules with the existing `validateRules`, and `url` (optional, https only, at most 200 characters, no credentials, display and link only: the server never requests it). Deleting an app also deletes its `server_metric` rows for `appScope(id)` (SQLite can reuse the id).
- `projects.js`: deleting a project deletes its apps (cascade) and also the `server_metric` rows for the project scope and each app scope. Project `rules` may be empty only when the project has at least one app; deleting the last app of a project with empty rules must be rejected with `Add rules to the project first`.
- Ingest: per sample, resolve `assignApps`; write one metric row per app at `appScope(app.id)` using the same `sumWorkloads`; project and unassigned rows are unchanged. Restart and OOM events carry `app_id`. Derive status per app with `deriveProjectStatus` (matched, registered, restarts in the last 10 minutes by app, new OOM by app); the project status is the worst app status combined with the project's own derivation, with the reason from the worst app prefixed by its name, or `N apps need attention: A, B` when more than one. Write a status event with `app_id` for each app status change, plus the project status event as today.

- [ ] Failing tests: `assignApps puts fynix-leads in the Leads app`, `a workload matching only an app rule still belongs to that project`, `unmatched project workload has appId null`, `project and host sums do not include app scope rows`, `ingest writes app scope rows and project rows that equal the sum of apps plus Other`, `a down app makes the project down and the reason names the app`, `two down apps give the N apps need attention reason`, `restart events carry app_id`, `another user cannot read or save apps on someone else's server or project`, `deleting an app removes its metric rows and a new app with the same id starts empty`, `deleting a project removes project and app metric rows`, `empty project rules are rejected without apps`, `migration up and down`.
- [ ] Implement. Keep first-match-wins counted-once semantics. No retroactive regrouping of history (same as the spec for projects).
- [ ] Run the new file and `test-servers-ingest.js`, `-matching.js`, `-status.js`, `-crud.js`, `-rollup.js`, `-metrics.js` one at a time, eslint, commit `feat: apps inside server projects`.

### Task 30: app replies, sockets, suggestions

**Files:** Modify `server/servers/metrics.js`, `server/servers/matching.js` (suggest), `server/socket-handlers/server-socket-handler.js`, `servers-ui-contract-notes.md`, Test `test-servers-apps.js`, `test-servers-metrics.js`

- [ ] Failing tests: `getServerProjects returns apps and other with percentages`, `other equals project total minus apps`, `getServerStacked by app returns the project's apps plus Other and a project total as host`, `getServerStacked by project ignores app scopes`, `getServerSeries accepts an app scope of this server and rejects one from another server`, `getFleet chips carry appCount and appsNeedingAttention`, `suggest groups fynix-admin fynix-api fynix-app fynix-cms fynix-leads fynix-sales into one project with six apps named Admin, Api, App, Cms, Leads, Sales`, `suggest merges firstfold-website@3000 and @3004 into one app named Website with instanceCount 2`, `single services stay single projects`, `socket events saveServerApp deleteServerApp reorderServerApps are scoped to the user`.
- [ ] Suggestion rule: units `X` and `X2` or `X-2` (a trailing number on a name that also exists, such as `firstfold-app` and `firstfold-app2`) merge into one app with a rule `unit: X*` only when they share the same working folder or listen on different ports of one program; otherwise keep them separate. Then group running systemd units by the text before the first `-` (or `@`); a group of two or more units becomes a project with one app per unit (name from the rest, title-cased, rules `unit: <exact unit name>`; template instances merge into one app with rule `unit: <prefix>-<name>@*`); a group of one becomes a plain project. Docker compose projects stay one project with no apps unless they have two or more services (then one app per `com.docker.compose.service` label, rule type `container`).
- [ ] Also suggest two fixed groups when present: `Shared databases` (units `postgresql@*`, `redis-server*`, `mysql*`, `mariadb*`, `mongod*`) and `System` (`nginx`, `ssh`, `sshd`, `auditd`, `fail2ban`, `clamav-*`, `monarx-agent`, `cron`, `containerd`, `docker`), both created last in priority so they never steal an app's units.
- [ ] Implement, run the touched test files one at a time, eslint, commit `feat: app replies, socket events and suggestions`.

### Task 30b: seed layout for the real servers (after merge)

Verified by a read-only survey of both servers on 2026-12-19 (systemd units with users and working folders, containers, nginx hostnames and upstream ports; no pm2 on either, Docker only on `oyechats-vps`). Add `extra/seed/server-projects.json` with exactly this layout and a small script `extra/seed/apply-server-projects.js` that applies it through the same functions the socket handlers use (idempotent: match servers by name and projects and apps by name, create what is missing, never delete). Icons come from `project-icons/icons.json`. Apply only after the owner confirms the real servers are connected.

`firstfold-vps` (16 GB, no Docker):

| Project | Apps (rule) | Hostname |
|---|---|---|
| Fynix | Admin `unit fynix-admin.service`, App `fynix-app.service`, Api `fynix-api.service`, Cms `fynix-cms.service`, Leads `fynix-leads.service`, Sales `fynix-sales.service` | console, app, api, cms, leads, sales .fynix.digital |
| Firstfold | Admin `firstfold-admin.service`, App `firstfold-app.service` plus `firstfold-app2.service` (two instances, blue and green), Website `firstfold-website@*` (three instances), Video `livekit.service` | admin, app, www .firstfold.io, video.firstfold.io |
| Brandbasket | Admin `brandbasket-admin.service`, Customer `brandbasket-customer.service`, Cms `brandbasket-cms.service` | console, app, cms .brandbasket.in |
| Alsonotify | none (`alsonotify.service`) | api.alsonotify.com |
| Currycook | none (`currycook.service`) | api.currycook.com |
| Shared databases | Postgres 16 `postgresql@16-main.service` | none |
| System | nginx, ssh, auditd, clamav-*, monarx-agent | none |

`oyechats-vps` (16 GB, Docker):

| Project | Apps (rule) | Hostname |
|---|---|---|
| OyeChats | Api `oyechats-api.service`, Worker `oyechats-worker.service`, Realtime `oyechats-ws.service` | api.oyechats.com |
| iDraft | Api `idraft-api.service`, Web `idraft-web.service`, Worker `idraft-worker.service`, Cache `redis-server@idraft.service` | app.checknext.io |
| Social auto | Dashboard `social-dashboard.service`, Jobs `social-jobs.service`, Publisher `social-publisher.service`, Review `social-review.service` | social.digibranders.com |
| GSC MCP | none (`gsc-mcp.service`) | gsc.digibranders.com |
| CleanStart portal | Portal `container cleanstart-portal-*`, Postgres `container cleanstart-postgres-*` (compose project `cleanstart`) | partners.cleanstart.com |
| Status Board | none (compose project `status-board`) | statusboard.fynix.digital |
| Shared databases | Postgres 16 `postgresql@16-main.service`, Postgres 18 `postgresql@18-main.service`, Redis `redis-server.service` | none |
| System | nginx, ssh, auditd, monarx-agent, containerd, docker | none |

Notes for the apply script and the owner: Postgres 18 uses about 3 GB, the largest single consumer on `oyechats-vps`; it is kept under Shared databases because the survey cannot tell which app owns which database. The Beszel test containers (`beszel-hub`, `beszel-agent`) are deliberately not listed and are to be removed. Rules use unit or container names, not Linux users, because Fynix's api, app and admin share the user `fynix`.

## UI tasks (UI session)

### Task 31: "% of server" on every resource number

**Files:** Create `src/components/servers/ShareLine.vue`; Modify `src/util-servers.js`, `ProjectCard.vue`, `src/pages/ServerProject.vue` (header and workload table), `StackedUsageChart.vue`, `src/pages/AllProjects.vue` only if it shows resources (do not rewrite the other session's work; touch only these lines), `en.json`, tests in `test/backend-test/test-servers-util.js`

- Helpers: `formatPct(n)` (one decimal, `<0.1%` for tiny non-zero, `-` for null), `pctBarWidth(n)`.
- `ShareLine` props `{ value: string, serverPct: number | null, usedPct: number | null }`. Renders `0.32 cores` then `2.0% of server` (muted) and, on a second muted line or tooltip, `60% of what is in use`. Hides parts that are null. Numbers use the mono font and the existing tokens.
- Project card: CPU and Memory each use `ShareLine`. Keep the sparkline. Replace the single "Share of host" cell with the two percentages. Workload table: two new columns `CPU % of server`, `Memory % of server`. Stacked chart tooltip: each row shows the value and `x% of server` using `capacity`.
- Tests: `formatPct(null) is "-"`, `formatPct(0.04) is "<0.1%"`, `formatPct(12.5) is "12.5%"`. Check dark and light, 390px, and a server with unknown totals (no percent shown, no layout jump).
- Commit by path: `feat(ui): percent of server on resource numbers`.

### Task 32: apps on the server page and project page

**Files:** Create `src/components/servers/AppRow.vue`, `src/components/servers/AppsPanel.vue`; Modify `ProjectCard.vue`, `src/pages/ServerProject.vue`, `StackedUsageChart.vue` (accept `by="app"`), `src/util-servers.js`, `en.json`, `servers-ui-contract-notes.md` if the backend differs

- Project card: below the metrics, up to 4 `AppRow`s (status dot, name, CPU and memory with `% of server`, a thin bar for its share of the project), then `+N more` linking to the project page. Projects without apps look as today.
- Project page: new "Apps" panel above the workload table: one row per app plus `Other` (muted), status, reason when not up, CPU and memory with percentages, 24h sparkline, restarts and OOM counts. Clicking an app sets `?app=<id>` and filters the events timeline and workload table (a chip with an x clears it). Add a CPU and memory stacked chart "by app" using `getServerStacked` with `by: "app"`. Empty state: "No apps yet. Split this project into apps to see each service on its own." with a button to the rules editor.
- An app with a `url` shows a small external-link icon button next to its name (`target="_blank"`, `rel="noopener noreferrer"`, label from en.json). The rules editor app row has an optional "Address" field (https only, inline error).
- Events carry `appId`: show the app name as a muted prefix in the timeline.
- Verify with the mock extended with apps for Fynix (six apps) and Firstfold (four, with an instance count of 3 on Website), one app down, one degraded.
- Commit by path: `feat(ui): apps inside projects`.

### Task 33: rules editor with apps

**Files:** Modify the rules editor component, `ServerNew.vue` suggestions step, `en.json`

- Editor has the project fields (name, icon URL, error project) and an "Apps" list. Each app has a name and its own rules; rows can be reordered (priority). A project with apps may leave its own rules empty; show the hint "Rules on apps count for the project too".
- "Suggest from running services" fills projects with apps from `suggestServerProjects`, with a live preview count per app (`previewServerRules`) and a warning when an app matches nothing.
- Save calls `saveServerProject` then `saveServerApp` per app (or a single call if the backend adds one; follow the contract). Show server error text inline.
- Commit by path: `feat(ui): apps in the rules editor`.

## Review focus

- App scope rows leaking into host, unassigned, project, or stacked-by-project sums (double counting).
- Reused ids: deleting a project or app must remove its metric rows.
- A user editing app rules must not rewrite history (same rule as projects).
- Templated units (`name@PORT`) counted as one app with an instance count, not N apps.
- Percentages must never divide by zero or show `NaN%`.
- Ownership: every new socket event is scoped by user, server and project.
