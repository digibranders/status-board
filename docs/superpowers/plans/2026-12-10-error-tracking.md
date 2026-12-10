# Error Tracking Implementation Plan

**Goal:** Sentry-compatible error tracking inside Status Board, so apps keep the Sentry SDKs and change only the DSN.

**Architecture:** An ingest router accepts Sentry envelopes, a serial queue symbolicates, groups and stores them in the main database, and alerts go through existing notification channels. A second router implements the endpoints `sentry-cli` calls to upload source maps. The web UI talks over Socket.IO like the rest of the app.

**Spec:** [docs/error-monitoring-research.md](../../error-monitoring-research.md)

**Execution:** in this session, no commits until asked.

## Constraints

- Tests run one file at a time. One `build` at the end.
- No new runtime download. `@jridgewell/trace-mapping` is already installed and becomes a direct dependency.
- DSN key is public: cap sizes and rates, render event data as text only, never store events under `data/upload`.
- Not built: tracing, replay, profiling, logs, crons, dashboards, assignment, comments, native symbolication, mobile app screens.

## Tasks

| # | Deliverable | Files | Test |
|---|---|---|---|
| 1 | Tables | `db/knex_migrations/2026-12-10-0000-error-tracking.js` | `test-errors.js` boots the schema |
| 2 | Envelope parsing, scrubbing, grouping | `server/errors/{envelope,normalize,grouping}.js` | `test-errors-parse.js` |
| 3 | Projects, issue store, retention | `server/errors/{projects,store}.js`, `server/jobs/clear-old-data.js` | `test-errors.js` |
| 4 | Ingest route and alerts | `server/errors/{ingest,alerts}.js`, `server/routers/error-ingest-router.js`, `server/mobile/push-payload.js` | `test-errors.js` |
| 5 | Source maps and releases | `server/errors/{zip,artifacts,symbolicate}.js`, `server/routers/error-upload-router.js` | `test-errors-sourcemaps.js` with the real `sentry-cli` flow |
| 6 | Socket API and screens | `server/socket-handlers/error-socket-handler.js`, `src/pages/Error*.vue`, router, nav, palette, `en.json` | browser check |
| 7 | End to end with real SDKs, review, setup guide | `docs/error-tracking.md` | `@sentry/node`, `sentry_sdk`, `sentry-cli` against a local server |

## Review focus

1. Error storm: rate limit and queue cap answer 429; uptime checks keep running.
2. Event without a stack trace: groups by message template, not by the id inside it.
3. Compressed body (gzip, br, zstd) or a compression bomb: decoded under a size cap.
4. Same error from two releases with different minified names: one issue once maps exist.
5. Another user's ids sent over the socket: not found.
