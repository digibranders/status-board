# Error tracking

Status Board accepts events from the official Sentry SDKs. Keep the SDK in each app and change its DSN.

## Set up an app

Use a current SDK. Status Board accepts the envelope format only, so SDKs old enough to post to the legacy `store` endpoint do not work.

1. Open **Errors**, then **Create project**. Pick the platform, name it, choose whether to be alerted and by which channels, and link the uptime monitor of the same app if you like.
2. The setup guide that follows has a prompt for a coding agent, and the same steps by hand: install, code with the DSN filled in, source maps, and a test error.
3. The guide shows when the first event arrives.

Status Board stores errors only. The guides turn tracing off, and SDKs are told to stop sending replays, profiles and logs.

Status Board must be reachable over HTTPS from the browsers of the people using your sites. Set **Settings, General, Primary Base URL** so DSNs and alert links use that address.

## Work with issues

- The list filters by project, environment and time, searches titles and locations, and sorts by last seen, first seen, events or users. Select rows to resolve, ignore, reopen or delete several at once.
- An issue shows a 30 day chart, the stored events one by one, the stack trace with source and local variables, breadcrumbs, request, tags, and what happened to it. Add notes there.
- **Copy fix prompt** puts the error and an instruction to fix it on the clipboard, for a coding agent. **Copy as Markdown** copies the report alone.

### Next.js `tunnelRoute`

`tunnelRoute` is meant for sentry.io and was not tested against Status Board. Remove it. If ad blockers then drop browser errors, use the SDK's manual tunnel option and verify that events arrive.

Secrets are removed before storage: values under names such as password, token or API key, the same names in URL and form parameters, and quoted values assigned to them in the source lines around an error. A secret under any other name is stored, so check what your apps attach.

If a DSN is misused, use **Reset DSN key** on the project.

## Source maps

Without source maps, errors from minified JavaScript show minified names and positions.

1. In the project, create an upload token. It is shown once.
2. Set these where the app is built:

```bash
SENTRY_URL=https://status.example.com
SENTRY_ORG=status-board
SENTRY_PROJECT=<project slug>
SENTRY_AUTH_TOKEN=<upload token>
```

With `@sentry/nextjs`, pass `sentryUrl: process.env.SENTRY_URL`, `org`, `project` and `authToken` to `withSentryConfig`. Maps are matched by Debug ID, so they need an SDK and build plugin recent enough to inject one (JavaScript SDK 7.47 or later).

## Alerts

Phone push and chat channels get a short message: project, error, location, environment and link. **Email** also gets the error, stack, release, time, page, user, browser, system, device, recent breadcrumbs and IDs. A **webhook** gets the same under an `error` field beside `msg`; a custom webhook body can use `{{ error.url }}` and the like. These leave Status Board and can include a user's email address and the page address. Local variables, cookies and headers are never included.

An alert goes out when an issue is new, or when a resolved issue happens again. Ignored issues never alert. Events whose environment name contains `preview`, `dev`, `test` or `local` never alert. After 10 alerts from one project within an hour, one notice follows and the rest are held. The next alert says how many were held.

## Limits

| Limit                         | Value                                                               |
| ----------------------------- | ------------------------------------------------------------------- |
| Events per project per minute | 120, then the SDK is told to wait                                   |
| Size of one event             | 1 MB                                                                |
| Stored events per issue       | newest 100                                                          |
| Stored events age             | 90 days, or the monitor history period if shorter                   |
| Stored events per project     | newest 5000, very large events are stored without their context     |
| Issues per project            | 2000, then the oldest one-off, resolved or ignored issue makes room |

Counts stay correct after old events are removed.

## Not supported

Performance tracing, session replay, profiling, logs, cron check-ins, user feedback, attachments, custom dashboards, assigning issues, and native crash symbolication. SDKs are told to stop sending these.

If Status Board is down, errors raised during that time are mostly lost.
