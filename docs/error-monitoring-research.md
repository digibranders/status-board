# Error monitoring in Status Board: research and scope

Date: 10 December 2026. Status: approved and built, source maps included. See [error-tracking.md](error-tracking.md) for setup and limits.

## Summary

- Build error tracking inside Status Board and keep the official Sentry SDKs in every app. Each app changes its DSN (the URL that says where to send events) and little else.
- Build errors, grouping, issue states, alerts, releases and source maps.
- Skip tracing, session replay, profiling, logs, cron monitors and custom dashboards. The account shows little or no use of them.
- Your volume is small: about 250 errors in 30 days. SQLite can hold that.

## What you use in Sentry today

Taken from the `fynix-digital` Sentry account and a search of your app code, 10 December 2026.

| Item | Finding |
|---|---|
| Projects | 13 |
| Errors, last 30 days | About 246, from 8 projects. `oyechat-fastapi-backend` sent 167 |
| SDKs that sent errors | Next.js, Node, Python (FastAPI) |
| Other SDKs in code | React (OyeChats), React Native (CurryCook mobile, no errors seen) |
| Spans (tracing), last 30 days | Sentry reports about 35 million (29.5 million from `cleanstart-cms`). These look like estimates scaled up from samples, not stored or billed counts |
| Trace sample rates in code | Mostly 10% in production, some 20% and 30%, a few off |
| Session replays | Configured in several apps. None returned for the last 30 days |
| Profiles | Configured in Alsonotify. None in the last 30 days |
| Logs | 232 lines, one project (`fynix-digital-web`) |
| Cron monitors | None |
| Metric alerts | None |
| Dashboards | The first 10 listed are Sentry's prebuilt ones, none ever visited |
| Releases | Used, with Vercel preview and production deploys |
| Issues active in the last 90 days that are resolved or assigned | None |
| Alert rules | "High priority issues" email defaults, one "pull requests ready" rule, and one custom rule: email when an issue containing "Template email delivery failed" is new, resolves, reappears or regresses. It has never fired |

Tracing is switched on in many apps. The data does not show whether anyone reads it.

OyeChats' observability doc records that on the free plan, profile hours ran out and Sentry paused ingestion for the whole project, errors included. A self-hosted setup removes that failure.

## Feature by feature

"How Sentry does it" for grouping, states, envelopes, rate limits and Debug IDs comes from Sentry's docs (links at the end). The rest is general product knowledge, not re-checked today.

### Build in version 1

| Feature | How it works | What we build |
|---|---|---|
| Ingest | SDKs POST an "envelope" (one JSON header line, then items) to `/api/<project_id>/envelope/`. The DSN key authenticates | The same endpoint. Keep `event` items, drop the rest |
| Rate limiting | The server answers 429 with `Retry-After`, or sends `X-Sentry-Rate-Limits` to switch off categories | Per project limit. Tell SDKs to stop sending spans, replays, profiles and logs |
| Projects and keys | One DSN per app. Sentry project IDs are numbers | Project list, DSN shown with copy button, key can be revoked |
| Grouping into issues | Order of preference: custom fingerprint, stack trace, exception, message | The same order. Message grouping matters: several of your busiest issues have no stack trace |
| Issue list | Count, users affected, first and last seen, project, environment | The same, with search and filters |
| Issue detail | Stack trace with code context, breadcrumbs, request, user, tags, SDK, release, past events | The same |
| States | New, ongoing, escalating, regressed, archived, resolved | Unresolved, resolved, ignored, plus "new" and "regressed" labels |
| Regression | A resolved issue that happens again reopens | Reopen and alert |
| Environments | Production, preview, development | Filter, and alert on production only by default |
| Alerts | Rules with triggers, filters and actions | Alert on new and regressed issues through the notification channels Status Board already has. A cooldown stops floods |
| Server-side scrubbing | Removes secrets before storage | Strip authorisation headers, cookies, passwords and tokens |
| Noise filters | Drops browser extension and bot errors | A short ignore list. `window.ethereum` errors on PhotonMatters are an example |
| Retention | Events expire by plan | Delete old events with the existing cleanup job. Keep issue totals |

### Build in version 2

| Feature | How it works | What we build |
|---|---|---|
| Source maps | The build adds a Debug ID to each minified file and its map, uploads the maps, and the server matches them by ID | The upload endpoints the Sentry build plugins call, then translate stack traces back to your source. The hardest part of the project |
| Releases | Each event carries a release, usually the git commit | Show release per event and the release an issue was first seen in |
| Phone alerts | Not a Sentry feature you configure today | Push to the Status Board mobile app. Its alerts are built around monitors, so this needs new code |
| Issues on status pages and monitors | Sentry does not link these to your uptime data | Show errors next to the outage window on the monitor page |

### Build in version 3, only if wanted

| Feature | Why later |
|---|---|
| API and MCP server so Claude can read and resolve errors | Replaces the Sentry connector, if you use it |
| User feedback widget | No use found in your code |
| GitHub issue creation | No evidence you need it |
| Cron check-ins | None set up today. Status Board's push monitor already covers this |

### Do not build

| Feature | Reason |
|---|---|
| Performance tracing | A different product in size: 35 million spans a month against 250 errors. Uptime response times stay as they are |
| Session replay | No replays recorded. Large storage and privacy cost |
| Profiling | No data |
| Logs | 232 lines in a month |
| Custom dashboards, Discover queries | Only prebuilt ones seen |
| Metric alerts, escalation forecasting | None configured |
| "Resolved in next release" | Nothing was resolved |
| Message filter alert rules | The one such rule never fired, and any new issue alerts anyway |
| AI grouping and AI fixes (Seer) | You already work with coding agents |
| Assignment, comments, ownership rules, teams | Nothing assigned in 90 days |
| Native crash symbolication (iOS, Android) | CurryCook's JavaScript errors can still arrive. Revisit if native crashes matter |
| SSO, SCIM, billing, quotas | Internal tool |

Other tools (Rollbar, Bugsnag, Honeybadger, Raygun) add things such as crash-free session scores and real user monitoring. Nothing in your usage calls for them.

## How to build it

| Approach | Gain | Cost |
|---|---|---|
| **A. Inside Status Board (recommended)** | One login, one app, one alert setup, errors beside uptime | We write and maintain ingest, grouping and source maps |
| B. Run Bugsink or GlitchTip next to Status Board | Working in a day. Both accept Sentry SDKs | A second app and login, not inside your product |
| C. Self-host Sentry | Every feature | A large multi-service stack, far beyond what you use |

Bugsink is source-available under PolyForm Shield, which forbids competing products (from third-party summaries, not checked in the repository). GlitchTip's licence is reported as MIT and not checked. We should write our own code and copy none from Sentry or Bugsink. The Sentry SDKs are open source, so keeping them in your apps is fine.

### Design points for approach A

1. Keep the official SDKs. We write no SDK.
2. Ingest is a public endpoint. It needs its own body parser (browsers send `text/plain`, often compressed), CORS, a size cap and a per project rate limit.
3. Ingest shares a process and database with uptime checks. The limits above protect monitoring. If an error storm still slows it, move ingest to its own process.
4. Status Board must be reachable over HTTPS from your visitors' browsers.
5. If Status Board is down, errors from that period are mostly lost, and you lose uptime and error alerts together.

### Moving the apps

Production Next.js stack traces are minified, so without source maps they are hard to read. Move the Python and Node backends in version 1 (`oyechat-fastapi-backend` and `alsonotify-backend` alone sent 187 of the 246 errors). Move the other Next.js apps in version 2.

Change the DSN in one app, send a test error, then continue. Keep Sentry running for two weeks as a comparison.

Check these per app before switching:

- `tunnelRoute` (PhotonMatters, CleanStart website, Alsonotify) may only forward to sentry.io. The manual tunnel option is the fallback.
- `withSentryConfig` uploads source maps and releases to Sentry at build time. Turn upload off until version 2. The exact upload endpoints must be read from the `sentry-cli` source.
- Set `tracesSampleRate` to 0 and remove replay and profiling setup, so apps stop collecting data nothing reads.

## Cost of Sentry

Third-party sites report: free Developer plan (1 user, 5,000 errors, 5 million spans), Team about $26 a month, Business about $80 a month, billed yearly. I did not check sentry.io or your invoice. Your error volume fits the free error quota.

## Open questions

1. Do you open anything in Sentry besides the issue list and alert emails, such as performance pages?
2. Where does Status Board run, and is it public over HTTPS?
3. Which Sentry plan do you pay for?

## Sources

- [Envelopes](https://develop.sentry.dev/sdk/foundations/envelopes/)
- [Rate limiting](https://develop.sentry.dev/sdk/foundations/transport/rate-limiting/)
- [Issue states](https://docs.sentry.io/product/issues/states-triage/)
- [Event grouping](https://docs.sentry.io/concepts/data-management/event-grouping/)
- [Debug IDs](https://docs.sentry.io/platforms/javascript/sourcemaps/troubleshooting_js/debug-ids/)
- [Bugsink](https://www.bugsink.com/docs/) and [its source map support](https://www.bugsink.com/docs/sourcemaps/)
- [GlitchTip](https://glitchtip.com/documentation)
- [Sentry pricing, third party](https://fixter.dev/blog/sentry-pricing)
