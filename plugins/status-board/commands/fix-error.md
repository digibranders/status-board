---
description: Fetch a specific Status Board error issue by ID, locate the root cause in this repo, fix it with tests, and prepare a PR.
argument-hint: <issueId>
---

1. Call `get_error_issue_details` with `issueId` from `$ARGUMENTS`.
2. Trace the stack frames and breadcrumbs to the files in this codebase.
3. Implement a clean fix + regression test, verify tests pass, and post a summary note back to Status Board via `add_error_note`.
