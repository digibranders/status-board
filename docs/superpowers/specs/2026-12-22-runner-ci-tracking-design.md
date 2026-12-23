# Runner machines and CI run tracking for Statusboard

Date: 2026-12-22. Status: draft for approval. Revised after a builder check against the code, and again when the owner asked for a dedicated Runners area.

Marked **[your call]** below are decisions the owner made in conversation. Marked **[my call]** are defaults chosen while writing this and open to change.

Mockups approved in conversation are saved beside this file as `2026-12-22-runner-ci-tracking-mockups.html`. Open it in a browser. All numbers in it are sample data.

## Intent

The team runs CI for its private repos on a self-hosted GitHub Actions runner, a Linux laptop, because GitHub's included minutes for private repos are limited. Today nothing shows how loaded that laptop is, or which repo's workflow is slow or heavy.

The owner's reason, as stated: track the laptop's load and resource use in Statusboard, and keep a history of every workflow job that ran on it, so the repo or workflow that took too long or used too much is easy to find. The UI and UX matter most.

## What was checked on the laptop (2026-12-22, read-only)

- Reached as `ssh digi-laptop`. Hostname `digibranders`, Ubuntu 24.04, x86_64, 8 cores, 7.1 GB RAM, cgroup v2. The existing agent supports it unchanged.
- One runner service: `actions.runner.digibranders.digibranders-ubuntu-01.service`, registered at org level, running as `gha-runner` from `/opt/actions-runner`.
- 186 jobs in the last 7 days, one at a time, often back to back.
- 2 GB of swap was in use, so memory is the tight resource.
- Docker is installed. No containers were running at the time.
- The Statusboard agent is not installed yet.
- The runner's own journal has each job's name and result but not the repo.
- Not read: the runner's labels and the `runs-on` values in the org's private workflows. Both needed more GitHub permission than was available.

## Goals

- A dedicated Runners area with its own sidebar item and pages **[your call]**. The laptop's host metrics and history live there, on a machine page.
- A history of every job that ran on it: repo, workflow, job, branch, commit, result, time waited, duration, CPU time, peak memory, and its steps.
- The page points at problems by itself: jobs that got slower, jobs that fail often, runs that pushed memory near the limit, and times when jobs queued.
- A live view of what is running now and what is waiting.
- A view of when the runner is saturated, to judge whether a second runner is worth it.

## Non-goals

- More than one runner per machine, or parallel jobs on one machine. One runner on this laptop **[your call]**.
- Jobs that ran on GitHub-hosted runners.
- Mobile app screens for the Runners area. Web first **[my call]**. Until then the laptop stays visible in the mobile app's Servers list, so its health can still be checked from a phone.
- Alerts on slow jobs, stuck jobs or long queues **[my call]**. Listed under Later.
- Viewing job logs, or cancelling and re-running jobs from Statusboard. Both need a GitHub token.
- Cost in money.
- The name of the step a running job is on. GitHub sends the full step list only when a job completes.

## Anti-goals

- Nothing is installed into or changed in the runner itself. A monitoring fault must never fail or slow a CI job.
- No GitHub token is stored in Statusboard. Changed since: an optional read-only token, for logs and live steps, is described in `2026-12-23-runners-github-view-design.md`.
- Repo names, branch names and job names never appear on public status pages.
- No agent changes, no summary tables and no new background jobs unless measured need appears. Volume is about 27 jobs a day.

## Constraints

- Statusboard runs in one container capped at 1 GB RAM with SQLite.
- A schema migration needs the data backup first, and a production deploy needs the owner's confirmation (CLAUDE.md).
- Work merges into `development`. `main` changes only through a pull request.
- UI follows `DESIGN_SYSTEM.md` and reuses the components under `src/components/servers/` and `src/components/ui/`.
- Raw 30-second samples are kept 48 hours, 5-minute rows 30 days and hourly rows 1 year (`server/jobs/rollup-server-metrics.js`). The server drops samples more than 2 hours old on arrival (`server/servers/payload.js`).

## Approaches considered

### Where job identity comes from

1. **GitHub webhook plus the existing agent, joined on the server.** GitHub sends a `workflow_job` event when a job is queued, starts and completes. That carries repo, workflow, job, branch, commit, result, steps, runner name and all three timestamps. The agent already reports resource use every 30 seconds. Statusboard joins the two by time. Nothing changes on the runner and no token is stored. Needs a one-time org webhook, which only an org owner can add.
2. **Runner job hooks on the laptop.** Scripts set through `ACTIONS_RUNNER_HOOK_JOB_STARTED` and `ACTIONS_RUNNER_HOOK_JOB_COMPLETED` write a marker the agent forwards. Exact timing and no GitHub setup. Rejected: GitHub's docs say a failing start hook fails the job, the hooks block the job while they run, and they expose no job result, no steps and no queue time.
3. **Poll the GitHub REST API.** No inbound webhook. Rejected: needs a stored token that can read every private repo, adds polling delay, and spends rate limit.
4. **Read the runner's journal or `_diag` logs.** Rejected: the journal has no repo name, and the logs need extra file permissions and are an unstable format.

**Chosen: 1 [my call].** The owner approved the screens built on it.

### Where a job's resource numbers come from

1. **The whole machine's series during the job's window.** With one job at a time, what the laptop uses while a job runs is that job plus a small idle background. The host series already exists, counts Docker builds and short-lived containers correctly, and its memory figure excludes file cache. No new moving parts.
2. **A "CI jobs" project made of the runner unit plus Docker.** Rejected after the builder check: a workload's memory is read from `memory.current`, which includes file cache that carries over from job to job (`agent/internal/cgroups/cgroups.go`), so every run would show an inflated peak. Each job container would also be registered as a required workload and leave the project permanently Down (`server/servers/ingest.js`, `server/servers/status.js`), and a container's first sample reports zero CPU.
3. **Exact per-job accounting on the laptop** (cgroup counters read at job start and end). Needs agent work or runner hooks. Deferred until a second runner or parallel jobs make option 1 wrong.

**Chosen: 1 [my call].** Its limit is stated in the UI: numbers are for the whole laptop during the run.

### Where it lives in the app

1. **A CI section on the runner's server page.** Least new UI. This was the first design.
2. **A dedicated Runners area** with its own sidebar item, sub-navigation and drill-down pages for runs, repos, workflows and machines. More screens, but the feature reads as one system and nothing about CI is buried inside a server page.

**Chosen: 2 [your call].** The data design is the same for both.

## Design

### Overview

```
GitHub org --workflow_job webhook (HMAC signed)--> Statusboard --> ci_run row per job
Laptop: existing agent --30s samples--> Statusboard --> host series (already stored)
                                                    '--> on job completion: totals and a copy
                                                         of the run's samples written to ci_run
```

### The runner machine

- The existing agent is installed on the laptop with the existing install command. No agent code changes.
- A runner machine is a `server` row underneath, so the agent, token, ingest, metrics, rollups and down detection are all reused. `server` gains two nullable columns: `runner_name` and `runner_labels`. A non-null `runner_name` marks the row as a runner machine.
- A runner machine is listed under Runners, Machines and is left out of the web Servers list **[my call]**. Opening its old `/servers/:id` address redirects to its machine page.
- The add-runner flow prefills `runner_name` from a detected workload named `actions.runner.<scope>.<name>.service`, taking `<name>`, and prefills `runner_labels` with `self-hosted, linux, x64`. The owner corrects the labels if the runner has custom ones.
- The runner's systemd unit and any containers stay ordinary workloads. This design does not group or require them.

### Webhook ingest

- New endpoint `POST /api/github/webhook/:serverId`, mounted before `express.json()` so the raw body is available, in the same way as the agent ingest (`server/routers/server-agent-router.js`, `server/server.js`).
- Each runner server has its own webhook secret, generated in the UI and stored encrypted with the existing helper (`server/better-auth.ts`, as used by `server/mobile/push-settings.js`). Every request must carry a valid `X-Hub-Signature-256` (`sha256=` plus the HMAC of the raw body), compared in constant time. Unsigned or wrong requests get 401 and count toward a per-IP rate limit.
- Body capped at 1 MB. Only `X-GitHub-Event` values `ping` and `workflow_job` are handled; others return 204. A server that is not a runner rejects all deliveries.
- `ping` marks the webhook as verified, which the setup screen shows.
- `workflow_job` handling, keyed on `workflow_job.id`:
  - `queued`: insert a row when every label the job asks for is in the server's `runner_labels`, compared without case **[my call]**. This is GitHub's own matching rule, and it is what "waiting for the runner" means while there is one runner. A job with no labels is skipped.
  - `in_progress`: if `runner_name` equals the server's `runner_name`, upsert and set the start time. If it names another runner, delete the queued row.
  - `completed`: upsert result, completion time and steps for rows on this runner. A job cancelled while queued (no runner) is deleted.
  - `waiting` is ignored.
- `queued_at` is the payload's `created_at`, taken from whichever event arrives first.
- Deliveries can arrive twice or out of order. Status only moves forward (queued, in progress, completed), and a later event never overwrites a non-null field with null.
- All strings from the payload are untrusted: length-capped on write, escaped on render.

Fields confirmed from GitHub's docs and example payloads on 2026-12-22: `id`, `run_id`, `run_attempt`, `workflow_name`, `name`, `head_branch`, `head_sha`, `status`, `conclusion`, `created_at`, `started_at`, `completed_at`, `labels`, `runner_name`, `html_url`, `steps[]` (`name`, `status`, `conclusion`, `number`, `started_at`, `completed_at`), and `repository.full_name`. `run_attempt`, `head_branch` and `workflow_name` can be null. The example payloads are old, so the first real delivery must be recorded and used as the test fixture.

### Storage

One new table, `ci_run`, one row per job attempt:

- Identity: `id` (auto), `server_id`, `job_id` (GitHub job id, big integer, unique with `server_id`), `repo`, `workflow_name`, `job_name`, `run_id`, `run_attempt`, `head_branch`, `head_sha`, `html_url`.
- State: `status`, `conclusion`, `queued_at`, `started_at`, `completed_at`.
- Totals, written once: `cpu_seconds`, `mem_peak`, `mem_total`, `metrics_final`.
- `samples`: JSON text of the run's own host samples as `[ts, cpu, mem]` rows, capped at 240 points and thinned evenly beyond that.
- `steps`: JSON text, from the completed event.
- Indexes on (`server_id`, `started_at`) and (`repo`, `workflow_name`, `job_name`, `started_at`).

A "job" for comparison purposes is the triple (`repo`, `workflow_name`, `job_name`). Matrix legs have different names, so they compare with themselves.

Retention follows the existing `keepDataPeriodDays` setting, in `server/jobs/clear-old-data.js` next to `clearOldOutages` **[my call]**. Removing a runner machine deletes its `ci_run` rows with it, as removing a server already deletes its metrics. The confirmation states how many runs will be lost **[my call]**.

The migration is dated after the newest file in `db/knex_migrations`.

### Resource totals per run

- Computed inside the existing agent ingest, after samples are written. For each completed run on that server with `metrics_final` false, and either a stored sample at or after `completed_at` or a `completed_at` more than 2 hours old, read the raw host rows (scope 0) that overlap the run, write the totals and the `samples` copy, and set `metrics_final`.
- `cpu_seconds` is the sum of host CPU rate times the part of each 30-second interval that overlaps the run. A sample's rate is the average since the previous sample (confirmed in `agent/internal/hostmetrics/hostmetrics.go`), and stored timestamps are floored to the interval.
- `mem_peak` is the highest host memory in use during the run. `mem_total` is the host total at the time. No "memory added by the job" figure is derived: jobs start seconds after the previous one ends, so there is no clean baseline between them.
- Average cores is `cpu_seconds` divided by duration, computed on read.
- If no host rows overlap the run (the agent was offline for longer than its one-hour buffer), the run keeps empty totals and the UI shows "No resource data".
- The live "Running now" numbers are the latest host sample.

Limits, shown in the UI as a tooltip on the resource columns **[my call]**:

- Numbers are for the whole laptop during the run, so they include a small idle background.
- Memory peak is the highest of the 30-second samples, so a spike between samples is missed.
- A job shorter than one interval rests on a single sample.

### Derived numbers (all computed on read, no stored aggregates) [my call]

- **Usual duration:** median duration of the last 20 successful runs of the same job, excluding the run being judged. Needs at least 5 runs, otherwise no flag.
- **Slow:** duration above 1.5 times usual.
- **Heavy:** `mem_peak` at or above 80% of `mem_total`.
- **Waited:** `started_at` minus `queued_at`. Flagged above 2 minutes.
- **Step against usual:** median of the same step name over the same 20 runs, from the stored steps.
- **Starts in about:** remaining usual time of the running job plus usual time of jobs ahead in the queue. Shown as an estimate.

### Needs attention rules (last 7 days, at most 5 rows)

1. **Got slower:** the median of a job's last 4 runs is above 1.5 times its usual from the 20 runs before those. Shows the ratio and the step that grew most.
2. **Fails often:** at least 5 runs, at least 2 failures, and a failure rate of 10% or more. Cancelled runs do not count as failures.
3. **Memory near the limit:** runs flagged heavy, grouped by repo, with the count and the highest peak.
4. **Jobs queue up:** the number of jobs that waited over 2 minutes, the longest wait, and the hour range where most of them fell. Shown when there are at least 5.

These are fixed rules, not explanations. The empty state says "Nothing needs attention".

## UI

The owner approved these in conversation on 2026-12-22 **[your call]**: the Runners area shell with its Overview page, the running-now panel, the needs-attention list, the timeline with repo lanes, the Runs table, the run page, the Repos list and the Capacity page. They are in the saved mockup file. Four screens have no mockup **[my call]**:

- The repo page and the workflow page were agreed as a list of contents. They are mocked up and shown to the owner before phase 4 is built.
- The machine page is the existing server page plus one card, and the add-runner flow is the existing add-server page plus two steps. Neither gets a separate mockup.

The mockup file is the visual reference; this section is the contract.

### Rules that apply everywhere

- Colour means state only: passed is neutral, slow and waiting use the pending colour, failed and heavy use the down colour, running uses the accent. Repos are identified by name, never by colour.
- Status is always icon plus text, never colour alone.
- Numbers use the mono font with tabular figures.
- Every list has an empty, a loading (Skeleton) and an error state, like the existing server pages.
- Relative times follow the existing convention, with the full time in a `title`.
- Every page uses `PageHeader`, and the six top pages share one sub-navigation row under it.

### Navigation

- A new **Runners** item in the sidebar, after Servers (`src/layouts/Layout.vue`). It shows a small badge with the number of running jobs while any job is running.
- The same destination is added to the command palette (`CommandPalette.vue`).
- The mobile-width bottom bar already holds eight links. Whether Runners joins it or is reached through the sidebar drawer is left to the builder, who checks it at 375px.
- Sub-navigation inside the area: Overview, Runs, Repos, Workflows, Capacity, Machines. Each is its own route, so every view can be linked and the browser's back button works.

### Routes

| Route | Page |
|---|---|
| `/runners` | Overview |
| `/runners/runs` | Runs |
| `/runners/runs/:runId` | Run page |
| `/runners/repos` | Repos |
| `/runners/repos/:owner/:name` | Repo page |
| `/runners/workflows` | Workflows |
| a route that encodes repo, workflow and job | Workflow page |
| `/runners/capacity` | Capacity |
| `/runners/machines` | Machines |
| `/runners/machines/:id` | Machine page |
| `/runners/new` | Add runner |

All pages cover every runner machine the user owns. With one machine today, that is the laptop.

### Overview (`/runners`)

Top to bottom:

1. **Header:** title, today's runs and failures.
2. **Machine strip.** One row per runner machine: name, online state, and CPU, memory, disk and load as small meters. Clicking a row opens its machine page.
3. **Running now panel.** Left: repo, job, branch, a progress meter of elapsed time against usual, live CPU cores and memory. Right: "Up next" with each waiting job, how long it has waited and its start estimate. When idle: "Idle" and the time since the last job.
4. **Needs attention.** Rows, not cards: icon, one line, one supporting line, and the number on the right. Each row links to the Runs page filtered to those runs.
5. **Timeline card.** CPU percent and memory percent on one 0 to 100 axis, with a dashed 80% memory reference line. Under it, on the same time axis, one lane per repo that ran in the range. A bar is a run, coloured by state. A thin line under the lane shows how long that job waited. Hover or keyboard focus on a bar shows repo, job, wait, duration and state; click opens the run. Ranges are the existing 1h, 6h and 24h presets, default 6h **[my call]**. The mockup draws a two-hour window so the bars stay readable at its width. More than 6 repos fold into an "Other" lane.
6. **Recent runs.** The last five runs, with a link to Runs.

Before any runner exists, the Overview is an empty state with one "Add runner" action.

The lane layer is a new component. `UsageChart.vue` draws one Chart.js dataset with no fixed x range, so the timeline pins the x minimum and maximum and lays the lanes out against the chart's plot area.

### Runs (`/runners/runs`)

Result, repo and job, branch, waited, duration (with "2.3x usual" when slow), CPU time, peak memory (with percent of RAM when heavy). Sortable by time, duration, CPU time, peak memory and wait. Filter by repo, result and machine. Paged. Filters live in the URL so Needs attention and the repo and workflow pages can link into it.

### Run page (`/runners/runs/:runId`)

- Breadcrumb, job name, result badge, "x usual" badge when slow, and an "Open on GitHub" button.
- Meta line: repo, branch, short commit, start time, machine. Repo and job link to their pages.
- Four tiles: duration with usual, waited, CPU time with average cores, peak memory with percent of RAM.
- A CPU and memory chart drawn from the run's stored `samples`, with the steps as a lane on the same time axis. Slow steps use the pending colour. This works for as long as the run is kept, because it does not depend on the raw series.
- A steps table: step, took, usual, and a bar with the ratio against usual.
- A strip of the last 20 runs of the same job, with this run highlighted.

### Repos (`/runners/repos`) and the repo page

- **List:** share of runner time as a bar, total time, runs, usual duration, failure rate, peak memory. 7 or 30 days.
- **Repo page (mockup section 7):** four tiles (runs, runner time, share of runner time, failure rate), a runs-per-day chart with the failed part marked, a table of the repo's workflows and jobs with usual and worst duration and peak memory, and its recent runs.

### Workflows (`/runners/workflows`) and the workflow page

- **List:** one row per job (repo, workflow, job): runs, usual and worst duration, failure rate, peak memory and a duration trend sparkline. 7 or 30 days.
- **Workflow page (mockup section 8):** this is where "when did this get slow" is answered.
  - Four tiles: usual duration, worst, runs, failure rate.
  - Duration of every run over time, one mark per run, with slow and failed runs in their state colours and the usual time as a reference line. 7, 30 or 90 days.
  - A steps table comparing each step's usual time now with its usual time 20 runs earlier, sorted by growth.
  - CPU time and peak memory per run as two small charts on the same time axis.
  - Its recent runs.

### Capacity (`/runners/capacity`)

Three tiles (runner busy percent, jobs that waited over 2 minutes, peak hour) and a day-of-week by hour-of-day heatmap of busy minutes in one hue. Hours where jobs waited over 2 minutes are outlined. Hours are in the viewer's time zone.

### Machines (`/runners/machines`) and the machine page

- **List:** one card per runner machine, based on the existing `ServerCard.vue`, with state, CPU, memory, disk, last seen and the running job. An "Add runner" button.
- **Machine page:** the existing server page (`src/pages/ServerDetail.vue`) shown under this route with a Runners breadcrumb. Everything a server page has stays as it is: status, history charts, projects, workloads, software and events. The runner's own unit and any job containers appear in the workload list like on any server. One card is added: GitHub connection, with connected or waiting, runner name, labels and rotate secret. Removing the machine uses the page's existing delete action, with the confirmation described under Storage.

### Add runner (`/runners/new`)

One flow in four steps. The first two are the existing add-server page (`ServerNew.vue`) and the last two are new **[my call]**:

1. Name the machine and get the agent install command.
2. Wait until the agent's first report arrives.
3. Confirm the runner name and labels (both prefilled).
4. Add the webhook in GitHub: the page shows the URL and secret with three steps (org Settings, Webhooks, add a webhook with content type `application/json`, the secret, and only the "Workflow jobs" and "Workflow runs" events). The URL uses the same base address as the agent install command. The page shows "Waiting for GitHub" until the `ping` arrives, then "Connected".

If an org-level webhook cannot be added, the same URL and secret work as a webhook on each repo, with no change on the Statusboard side.

## Access and security

- Runs belong to the server's owner. Every new socket path checks the signed-in user, as `server/socket-handlers/server-socket-handler.js` does.
- Roles come from the team gate (`server/team/gate.js`), which refuses any socket event it does not list. Viewing runs is a read event, open to viewers and members. Adding a runner machine and seeing or rotating the webhook secret are admin events. People limited to brands get no runner events.
- The webhook endpoint accepts only signed requests and exposes nothing on GET.
- No GitHub token, no inbound port on the laptop, and no change to the runner.

## Phases

Each phase can ship by itself. A sub-navigation link appears only once its page exists.

1. The Runners sidebar item and area shell, the add-runner flow, webhook ingest, `ci_run`, per-run totals and samples, the Runs page, the run page, the Machines list and the machine page. The Overview ships here in a first form: empty state, machine strip and recent runs.
2. The rest of the Overview: running-now panel and the timeline with lanes.
3. Needs attention, the Repos and Workflows lists, and Capacity.
4. The repo page and the workflow page.

## Later (not in this design)

- Alerts: a job stuck at 3 times its usual time, or jobs queued while the laptop is offline, through the existing notification channels.
- The usual CPU and memory shape drawn behind the current run on the run page.
- Mobile app screens.
- A second runner or parallel jobs, which needs per-job accounting on the laptop itself.

## Risks

- **Laptop sleep.** A suspended laptop goes silent and raises the existing server-down alert. Suspend on lid close and idle should be turned off on the laptop. That is a change on the laptop and is the owner's to make.
- **Runner labels.** If the labels entered in setup do not cover what the org's workflows ask for in `runs-on`, queued jobs are not seen, so "Up next" and wait times stay empty while runs and durations still work. The first real deliveries show the labels in use.
- **Missed deliveries.** If Statusboard is down, GitHub does not retry by itself. Runs from that window are missing or stay "running". A run still "in progress" after 6 hours is shown as "Unknown result" **[my call]**. GitHub's webhook settings page can redeliver by hand.
- **Whole-machine numbers.** Anything else running on the laptop during a job is counted with it. Keep the laptop dedicated to CI, as it is today.
- **Thin history.** Usual times and the Needs attention rules say little until a job has at least 5 runs.

## Left to the builder

- Migration naming and exact column types.
- Socket event names and reply shapes, following `server/socket-handlers/server-socket-handler.js`.
- Whether lists page on the server or the client.
- How the workflow page's route encodes repo, workflow and job.
- Whether Runners joins the mobile-width bottom bar.
- Leaving runner machines out of the web Servers list without changing what any other reader of the server list gets, the mobile app included.
- Whether the timeline reads the host series through the existing `getSeries` presets or a small addition to it.
- Tests: webhook ingest against recorded payloads (all three actions, duplicates, out of order, bad signature, foreign runner, label matching), totals against synthetic series, and the four rules against synthetic runs.
