# Runners: a run view like GitHub Actions

Approved by the owner on 2026-12-23 from a mockup, with the choice "Build it with logs". It extends
`2026-12-22-runner-ci-tracking-design.md` and replaces its rule that Statusboard stores no GitHub token.

## Why

The team reads CI in GitHub Actions every day. The Runners pages show the same runs in another shape: one row per job,
no title, no log. The goal is to follow and debug a run in Statusboard without learning a new layout, and still see what
the job cost the laptop.

## What changes

1. **Runs list:** one row per workflow run with its title, workflow, number, trigger, author, branch, jobs, duration and
   peak memory. The table of single jobs stays as a second view, because sorting and the slow, heavy and waited filters
   are about jobs.
2. **Run page:** jobs of the run on the left, the opened job on the right: duration, wait, CPU, memory, the chart, then
   the steps. A step opens to show its log. A failed step opens by itself. A search box looks through every step.
3. **Live steps:** while a job runs the page asks for its steps every 5 seconds.

## Data

- Title, number, trigger, author and pull request come from the `workflow_run` webhook event, stored in
  `ci_workflow_run`. The four repository webhooks need that event added. Runs from before this show the workflow name.
- Live steps, jobs that ran elsewhere or were skipped, and logs come from the GitHub API with a token.
- GitHub has the log of a job only after the job ends. Until then the page shows live steps and says so.

## Token and logs

- A fine-grained token with "Actions: read" on the repositories, saved per runner machine by an admin, encrypted like the
  webhook secret. It is never sent back to a browser. Saving checks it and names the repositories it cannot read.
- Logs are admin only, fetched when a step opens, and never stored. Live steps are for everyone who can see the run.
- Without a token everything else works: the list, titles, finished steps and resource numbers.
- Limits: 20 MB for a job log, the last 2,000 lines of each step, 1,000 characters per line. The page says when lines
  were left out and links to GitHub.

## Approaches considered

- **Webhook for titles, API for logs (chosen).** Titles work without a token, and the list makes no GitHub calls.
- **API for everything.** One source, but no titles without a token and a call for every run.
- **Embed or link to GitHub only.** No token, but no log beside the CPU and memory numbers.

## Not included

Re-running or cancelling jobs, live log text, artifacts, colours inside logs, and GitHub's job graph.

## Checks

- Unit tests: splitting a real log into steps, run summary, webhook event, token save and error texts against a local
  stand-in for the GitHub API, the permission gate.
- Browser: both views, both themes, a phone width, and a failed run with its log.
