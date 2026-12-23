# Mobile Runners Implementation Plan

**Goal:** The whole Runners feature in the React Native app.

**Architecture:** `mobile/src/core/runners/` holds types, socket calls and pure helpers (tested). `mobile/src/features/runners/`
holds the parts of the screens. `mobile/src/app/runners/` holds the routes.

**Spec:** `docs/superpowers/specs/2026-12-23-mobile-runners-design.md`

## Global constraints

- No new dependency and no server change.
- No em-dash or en-dash in any text.
- Lint, typecheck and only the changed tests, on one worker.
- Nothing is pushed to `development` until pull request 42 is merged.

## Review focus

- A slow answer for one job must not replace the job the person switched to.
- A run that never started, never ended or has no samples must still open.
- A viewer must never trigger an admin-only call.
- A server from before this release answers "unknown event" by not answering: the screens show the timeout and a retry.
- Leaving the run page or the app stops the polling.

## Tasks

- [ ] **1. Data layer.** `types.ts`, `api.ts`, `format.ts` with `api.test.ts` and `format.test.ts`; `runsVersion` in the
  store and `ciRunsChanged` in the connection, with their tests.
- [ ] **2. Runners screen.** `app/runners/index.tsx` with `Overview.tsx`, `Runs.tsx`, `Usage.tsx`; the drawer item.
- [ ] **3. Run page.** `app/runners/run/[id].tsx` with `RunSteps.tsx` and `RunChart.tsx`.
- [ ] **4. Repo and workflow pages.** `app/runners/repo.tsx`, `app/runners/workflow.tsx`.
- [ ] **5. Machine.** `GithubConnection.tsx` on `app/server/[id].tsx`; the runner option of `app/server/new.tsx`.
- [ ] **6. Check.** Lint, typecheck, targeted tests, both themes in the iOS simulator, `mobile/README.md`.
