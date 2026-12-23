# Runners in the mobile app

Status: approved on 2026-12-23.

## Why

The web app shows what the runner laptop is doing, which jobs are slow or heavy, and the log of a failed step. The
phone app shows none of it. The owner wants the whole feature on the phone, in the app's own style.

## What it does

| Screen | Route | Content |
|---|---|---|
| Overview | `/runners`, tab 1 | The running job with progress against its usual time, the queue, needs attention, machines, a timeline (1 h, 6 h, 24 h) |
| Runs | `/runners`, tab 2 | Workflow runs grouped by day, filters by result and repo, a switch to single jobs with slow, heavy and waited filters |
| Usage | `/runners`, tab 3 | Repos, Workflows and Capacity for 7 or 30 days |
| Run | `/runners/run/[id]` | Jobs of the run, duration, wait, CPU, memory, chart, steps with logs, earlier runs, link to GitHub |
| Repo | `/runners/repo` | Totals, runs a day, jobs, recent runs |
| Workflow | `/runners/workflow` | Usual and worst time, trend of each run, steps that changed, recent runs |
| Machine | `/server/[id]` | The existing page, plus the GitHub connection for admins |
| Add runner | `/server/new?runner=1` | The existing form, creating a runner machine |

Runners sits in the side menu under Servers. The bottom bar keeps its five tabs.

## Rules

- No server change. The app calls the socket events the web app uses.
- Access follows `server/team/gate.js`: everyone who sees servers sees runs. Only admins open logs, see the GitHub
  connection or add a runner.
- The Runs and Overview screens reload when the server says runs changed, at most once every half second. The run page
  asks GitHub for live steps every 5 seconds while the run is going, waits 30 seconds after an error, and stops when the
  screen is left or the app goes to the background.
- The failed step opens by itself for an admin, once the job has ended.
- Logs are read when a step opens and never stored on the phone. The token and the webhook secret are never stored on
  the phone either.
- Only `https://` links to GitHub are opened.
- Every screen has a loading, an empty and an error state, works in both themes, and gives every state in words as well
  as colour.

## Not included

Phone alerts for failed runs, re-running or cancelling a job, sorting the job list, and filtering runs by machine.

## Approaches

1. **Native screens on the existing socket events (chosen).** Fits the app, works with its login, needs no server work.
2. A web view of the web pages. Least code, but it needs a second sign-in and looks foreign in the app.
3. New REST endpoints for the phone. More server code for data the socket already gives.
