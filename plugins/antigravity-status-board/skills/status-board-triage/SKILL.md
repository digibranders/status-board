---
name: status-board-triage
description: Connect to Status Board via MCP to fetch live uptime monitors, outage incidents, TLS status, and Sentry-compatible error stack traces, then diagnose root causes, implement verified code fixes, raise PRs, and update issue states.
---

# Status Board Triage & Auto-Fix Workflow

Use the `status-board` MCP tools whenever the user asks to check uptime, inspect production errors, investigate an outage, or fix a live issue tracked by Status Board.

## Standard Workflow

1. **Sweep Active Alerts**:
   - Call `get_active_alerts_triage_bundle` (or `get_status_overview` for full dashboard context).
   - Prioritize failing/pending monitors (`status === "down"`) and newly seen or regressed unresolved error issues.
2. **Inspect Deep Context**:
   - For an error issue: call `get_error_issue_details({ issueId })` to retrieve `formattedStack`, `culprit`, `environment`, `lastRelease`, `breadcrumbs`, `request`, and `tags`.
   - For a failing monitor: call `get_monitor_details({ monitorId })` to inspect `recentHeartbeats`, `importantEvents`, `tlsInfo`, and `unresolvedLinkedErrors`.
3. **Locate & Fix in Repository**:
   - Map stack trace frames (`filename`, `lineno`, `function`) or failing endpoint URLs to source files in the workspace.
   - Diagnose the root cause carefully without guessing.
   - Implement the minimal, well-typed fix and add or update regression tests.
   - Run the project's test suite and linter to verify the fix passes cleanly.
4. **Report Back to Status Board**:
   - Call `add_error_note({ issueId, note })` with the root cause, fix summary, and PR URL (when a PR is opened).
   - Only mark an issue `resolved` via `update_error_issues` once the fix is verified or merged.
   - For ongoing outages under investigation, acknowledge via `acknowledge_incident`.
