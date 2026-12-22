# Platform research and upgrade plan

Date: 22 December 2026. Compares Sentry, Better Stack and UptimeRobot with Statusboard, and turns the gaps into a build plan.

**Status, 22 December 2026.** Phases 0 to 6 are built, with these exceptions:

- **6.3** (full logs, traces and session replay) waits for a decision by the owner.
- **2.4** Likely commits need a GitHub token on the server and source maps from the apps. Without them the issue only links the changes of the release.
- **4.5** `EditMonitor.vue` and `StatusPage.vue` are not split into smaller files.
- Crash-free sessions are not recorded.

**How this was done.** I used the live accounts for all three products (read-only), their public docs, the live Statusboard, and this repo. Marks used below:

- **[live]** seen in the product
- **[docs]** read in the vendor's docs
- **[nav]** only the title was seen in a docs menu or sitemap, so treat the detail as unconfirmed

## 1. The short version

Statusboard already covers more ground than any one of the three. It has 28 or so monitor types, about 100 alert channels, error tracking, a server agent, 14 status pages, a phone app with a ringing alarm, an MCP server and an auto-fix flow. It is behind in four places:

1. **Incidents have no page of their own.** They are worked out from heartbeats each time, so there is nowhere to keep evidence, comments or a history. The three products all centre on this page.
2. **Alerts are too noisy.** All 27 incidents on the live list are either background-job noise or one shared event (section 2).
3. **Clients get nothing except a status page.** There is no uptime report, SLA, subscriber list or private page.
4. **Errors can be collected but not triaged at scale.** There is no priority, escalation, assignee, release view, merge or saved view.

**Recommended order:** fix trust first (phase 0), then incidents and quiet alerts (1), errors (2), client reports (3), wider monitoring (4), servers and people (5). Traces, logs, replay and profiling come last, behind a decision, because they need a second database and more memory than the current 1 GB container.

**If you only do three things:** phase 0, the incident page (1.1 and 1.2), and the monthly client report (3.1 and 3.2).

## 2. Fix these first: found during the research

| # | Finding | Evidence | Action |
|---|---|---|---|
| F1 | **The last production deploy failed.** The fix for false "Missing" job alerts is merged but almost certainly not live. | GitHub Actions Deploy run for `a87f8de`, 22 Dec 06:50 UTC: `connect to host port 22: Connection timed out`. The commit contains `f87a714`. Social auto raised the same false alert at 13:47 today. | Find out why GitHub could not reach port 22, then rerun the deploy. |
| F2 | **CleanStart Partner Portal emails are failing.** | Statusboard Errors: `Brevo 401: unauthorized ... unrecognised IP address 201.18.204.36`. Issues first seen 2 days ago, last seen today at 10:05. | Add the IP to Brevo's authorised IPs. Then press Test on Statusboard's own "Email (Brevo)" channel: it sends from the same server, so it may be failing too. I did not test it. |
| F3 | **One error becomes several issues.** | Five "Unclosed client session" issues, three for the Brevo error, two for SocialAutoError. I ran `server/errors/grouping.js` on samples: a message containing a memory address gets a new fingerprint each time when the SDK sends it as `logentry.message`, because `messageTemplate` skips `parameterize()`. Next.js Turbopack chunk names (`_16hmq6onuyp25._.js`) also change the fingerprint between builds. | Parameterise the template, strip Turbopack hashes, upload source maps. This explains the five; the Brevo and SocialAutoError splits need a look at their stacks. |
| F4 | **One event raised 12 incidents.** On 20 Dec, between 22:36 and 23:03, monitors for seven brands failed with timeouts or 520. They run on different hosts, one of them on Vercel. | Live incident list. | The likely cause is the monitoring server's own network or a shared provider. Confirming from a second location and grouping (1.4, 1.5) would have made this one alert or none. |
| F5 | **`fynix-reminders.service` really is failing.** Five short failures in about 19 hours. | Incident list. Sentry also shows `GET /api/pavel/cron/reminders` failing with `CONNECT_TIMEOUT localhost:5432`. The two may be related; I did not confirm it. | Check that job's database connection. |
| F6 | **Better Stack shows a stale open incident** for `api.oyechats.com/health/full`, ongoing since 30 Nov. | The endpoint answered 200 in 2.0 s when I checked today. Its monitor there has been paused for about 22 days. | Resolve or delete it there. Statusboard checks `/health` and `/health/live`, not `/health/full`: decide if you want that one too. |

Of the 27 incidents: nine are "Missing" units, five are the reminders job, one is Postgres stopping for a minute, and 12 are the 20 Dec event.

## 3. How the three products work

### Sentry: from error to fix

- **Core idea.** Everything becomes an *issue*: errors, slow queries, missed crons, downtime. One triage list, one detail page, one alert builder. [live]
- **Navigation.** Issues, Explore, Dashboards, Monitors, plus a command palette. "Ask Seer" (AI) is on every page. [live]
- **Issue life cycle.** New, ongoing after 7 days, escalating, regressed, archived. Escalating compares the current rate with a forecast from the previous week. Priority starts from the log level and rises when an issue escalates; a manual change locks it. [docs]
- **Issue page.** Resolve and Archive are split buttons ("until it happens 10 more times"). The event chart carries release markers. Tag shares sit beside the chart. App frames are open and library frames closed. [live]
- **Ownership.** Suspect commits from GitHub, ownership rules by path, URL or tag, and CODEOWNERS. [docs]
- **Monitors and alerts are separate.** A monitor decides when something is a problem. An alert decides who hears about it: WHEN any trigger, IF filters match, THEN act. [live]
- **Crons.** SDK, CLI or HTTP check-ins with start, finish and failure, plus run time. If check-ins drop across all monitors, runs are marked "unknown" so that Sentry's own fault does not page anyone. [docs]
- **Uptime checks carry a trace header**, so a failed check links to the backend error that caused it. [docs]
- **Autofix.** Root cause, solution, code, then a pull request or hand-off. [docs]
- **Weak points.** Dense, many concepts, and the best parts are on paid plans.
- **Price.** All plans include one uptime and one cron monitor. Extra ones cost $1.00 and $0.78 each. [docs] The number Statusboard runs (62) would cost about $61 a month for uptime alone.

### Better Stack: from outage to people

- **Core idea.** The incident is the main object. Monitors, heartbeats, errors and metrics all open one.
- **Incident page.** Cause, start and length on top. Below that: the response, resolved IPs, request timing, headers and a screenshot. Then a **timeline** that mixes failures per region, emails sent, escalation steps and comments in one feed. [live] Post-mortems are comments on it. [docs]
- **Create monitor.** Starts with a sentence, "Alert us when...", then who to call and when to escalate. The rest is hidden. [live]
- **Escalation policies.** Steps with delays, time-of-day rules, metadata rules and instructions. Severities are presets of channel choices. [docs]
- **Noise control.** Confirmation period, recovery period, and grouping within a time window. The docs warn that grouping can hide a critical incident. [docs]
- **Reporting.** MTTA, MTTR, heatmap and on-call load, with business-hours filters, comparison and CSV. [live]
- **Status pages.** Translations; email, webhook and RSS subscribers; password, IP or SSO protection; an embeddable announcement. [docs]
- **Wider suite.** Logs, metrics, traces (eBPF collector), error tracking that accepts Sentry SDKs, web analytics and replay, and an AI SRE that can open pull requests. [docs]
- **Weak points.** A large promo covers content, there are two sidebars, and onboarding cards stay put. [live]
- **Price.** $29 per responder per month paid yearly, or $34 monthly. Free: 10 monitors and heartbeats, one status page. [docs]

### UptimeRobot: simple checks and client proof

- **Core idea.** A clear list of checks that anyone can read.
- **Monitor list.** Each row shows type, time in the current state, interval and a 24-hour bar. A side rail holds the overall numbers. [live]
- **Monitor page.** 7, 30 and 365 days plus a custom range, MTBF, and response time by region. The rail shows domain and SSL expiry, next maintenance, who gets notified, and *which status pages it appears on*. [live]
- **SLA.** A policy covers a group of monitors with a target and a warning level, by calendar month, quarter or rolling period. Maintenance is excluded. Reports go out as PDF, public link or scheduled email, and lead with a verdict and the budget left. [docs]
- **Slow response alerts.** Three of five checks over a limit, set by hand or learned over 7 days. [docs]
- **Third-party monitors.** More than 6,300 vendor status pages, filtered by component and severity. [docs]
- **Alert storm protection.** Many failures in a window send one message. [docs, beta]
- **Monitor Wizard.** Scans a site and proposes checks for subdomains, key pages and ports. [docs]
- **Weak points.** Many upgrade prompts, and useful types are locked. [live]
- **Price.** Free: 50 monitors at 5 minutes. Paid from EUR 10 (Solo), 41 (Team) and 77 (Scale) a month. [docs]

### Patterns worth copying

| Pattern | From | Where to use it |
|---|---|---|
| State first: is it down, since when, who knows | Better Stack | Every detail page |
| One timeline for machine events and human notes | Better Stack | Incident page, web and phone |
| Facts rail on the right | UptimeRobot, Sentry | Monitor, incident and issue pages |
| Forms that start with a sentence | Better Stack | Add monitor |
| Live chart above a threshold form | Sentry | Slow response and server alerts |
| "Test" before "Save" | Sentry | Add monitor |
| Report leads with a verdict | UptimeRobot | Client reports |
| Problem detection separate from routing | Sentry | Alert rules |

**Do not copy:** promo overlays, double sidebars, locked features shown as teasers, or three names for one concept.

## 4. Statusboard today: UI review

What works: one consistent look, the brand-first Projects page, the stacked "who is using this server" charts, the command palette, the plain-language Add Monitor sections, and an error page that is close to Sentry's in structure.

| Screen | Problem seen | Change |
|---|---|---|
| Incidents | A row opens the monitor, not the incident. Seven lines can describe one cause. "Older incidents may not appear." | Stored incidents with their own page; group repeats |
| Overview | Recent events are mostly job noise | Show incidents, not raw events |
| Monitor detail | "Current state 3 hours+" on a monitor that has been up for 2 days, because only loaded beats are counted | Use the last recorded status change |
| Monitor detail | 30-day and 1-year uptime show the same number, with no hint that a year of data does not exist | Say "since <date>"; add an availability table |
| Monitor detail | Server projects show a ping chart of about 3 ms, which says nothing about them | Show the project's CPU, memory and units |
| Monitor detail | The full monitor list takes a quarter of the width | Make it collapsible; use the space for a facts rail |
| Add monitor | One long type dropdown. Retries default to 0, so one failed check alerts | Type picker with a sentence each; default to 1 retry; Test button |
| Errors | Duplicate issues, culprit such as `y in /app/.next/...`, menu says Errors and page says Issues | F3, source maps, one name |
| Error issue | Breadcrumbs are dozens of identical lines | Collapse repeats with a count |
| Status pages list | Rows show only a name and path | Add current state, monitor count, subscribers |
| Public status page | Bars cover one to three hours and differ per monitor | 90 daily bars with uptime |
| Settings, General | Entry page is a list of 15 radio buttons | Use a select |
| Code | `EditMonitor.vue` is 4,198 lines, `StatusPage.vue` 1,927 | Split by section as each phase touches them |

Not reviewed live: maintenance, brand page, server project page, status page editor and the phone app.

## 5. Every feature, with a verdict

**Build** goes in the plan. **Light** means a smaller version. **Gate** needs a decision first (section 7). **Skip** is not worth it here. **Have** already exists. Sizes: **S** touches a few files, **M** adds a table or a page, **L** adds a subsystem. S, B and U stand for Sentry, Better Stack and UptimeRobot.

### Incidents and alerting

| Feature | Seen in | Today | Verdict | Size | Item |
|---|---|---|---|---|---|
| Incident as a stored record | S B U | Derived from heartbeats | Build | M | 1.1 |
| Incident page with evidence and timeline | B U | None | Build | M | 1.2 |
| Comments and post-mortem | B U | Error notes only | Build | S | 1.3 |
| Acknowledge, snooze | B | Have (web, phone, API) | Have | | |
| Confirm from another location | B U | Globalping is a monitor type, not a second opinion | Build | M | 1.4 |
| Recovery period | B S | None | Build | S | 1.4 |
| Incident grouping, storm protection | B U | None | Build | M | 1.5 |
| Slow response alert | U S | None | Build | S | 1.6 |
| Learned thresholds | S U | None | Light: suggest from the last 7 days | S | 1.6 |
| Repeat alerts | U B | Have (resend interval) | Have | | |
| Escalation policy | B | None | Light: ordered steps with delays | M | 1.7 |
| Severity presets | B | Severity field only | Build with 1.7 | S | 1.7 |
| Quiet hours | B | None | Build with 1.7 | S | 1.7 |
| On-call calendar | B | None | Later, with several responders | L | 5.5 |
| Phone calls and SMS | B U | Providers exist; the phone alarm rings | Have | | |
| Alert rule builder (when, if, then) | S | Fixed rules | Light: errors first | M | 2.6 |
| Runbook on a monitor | B | Description field | Build | S | 1.3 |
| AI incident summary | B S | Auto-fix for errors only | Build | S | 1.8 |
| Two-way Slack incidents | B | One-way messages | Later | L | |
| MTTA, MTTR, MTBF, CSV | B U | None | Build | S | 3.4 |

### Errors

| Feature | Seen in | Today | Verdict | Size | Item |
|---|---|---|---|---|---|
| Better grouping, merge, split | S B | Splits too much, no merge | Build | M | 0.3, 2.1 |
| Escalating state and priority | S | New and regressed | Build | M | 2.2 |
| Archive until a condition | S B | Ignore forever | Build | S | 2.2 |
| Assignee | S | None | Build | S | 2.3 |
| Saved views, token search | S | Filters and text search | Light: views, then `is:` and `project:` | S | 2.3 |
| Releases and deploy markers | S B | Release stored per event | Build | M | 2.4 |
| Suspect commit | S | Repo link exists | Build | M | 2.4 |
| Resolve in next release | S | None | Build | S | 2.4 |
| Inbox by fix progress | S | Auto-fix runs, no overview | Build | S | 2.5 |
| Create a GitHub issue | S | None | Build | S | 2.5 |
| Ignore rules and inbound filters | S | Scrubbing only | Build | S | 2.6 |
| User feedback widget | S | Envelope type refused | Build | M | 2.7 |
| Attachments | S | Refused | Skip: storage cost, little use | | |
| Crash-free rate, adoption | S | Sessions refused | Light: per-release counts | M | 2.4 |
| Tag shares, breadcrumbs, source maps | S | Have | Have | | |
| Ownership rules, CODEOWNERS | S | None | Skip until there is a team | | |
| Autofix to pull request | S B | Have | Have | | |

### Monitoring

| Feature | Seen in | Today | Verdict | Size | Item |
|---|---|---|---|---|---|
| Heartbeats with schedule, grace and run time | S B U | Push monitor with an interval | Build | M | 4.1 |
| Sentry cron check-ins | S | Envelope type refused | Build | S | 4.1 |
| Third-party service status | U B | None | Build | M | 4.2 |
| Assertions on status, header, body, time | S U | JSON query, keyword, conditions on some types | Build | M | 4.3 |
| Browser flows (login, checkout) | B | Real browser loads one page | Build | M | 4.4 |
| Test before save | S | None | Build | S | 4.5 |
| Type picker, sentence form | B U | Dropdown | Build | M | 4.5 |
| Monitor wizard | U | None | Light: sitemap, `www`, API, SSL, domain | M | 4.6 |
| Bulk edit and import | U | Bulk pause and similar | Build | S | 4.6 |
| Multi-region response time | B U | Globalping type | Light: opt-in per monitor | M | 4.7 |
| Traceroute at failure | U | None | Build through Globalping | S | 1.4 |
| Trace header on checks | S | None | Build | S | 4.8 |
| SSL and domain expiry | U B | Have | Have | | |
| Monitor create, update, delete by API | S B U | Read, pause, resume | Build | M | 4.9 |
| Terraform, CLI | B U | None | Light: YAML export and apply | M | 4.9 |

### Status pages, reports and clients

| Feature | Seen in | Today | Verdict | Size | Item |
|---|---|---|---|---|---|
| SLA targets and error budget | U | None | Build | M | 3.1 |
| Client reports: link, PDF, email | U | None | Build | M | 3.2 |
| 90-day daily bars | B U | Recent beats | Build | S | 3.3 |
| Subscribers with double opt-in | B U | RSS only | Build | M | 3.5 |
| Password-protected page | B | None | Build | S | 3.6 |
| IP allowlist, SSO on pages | B | None | Skip: a password covers it | | |
| Incident updates as a thread | B U | One editable post | Build | S | 3.7 |
| Update templates | none seen | None | Build | S | 3.7 |
| Draft update from an incident | B U | None | Build | S | 3.7 |
| Embeddable announcement | B | Badges | Light: one script tag | S | 3.8 |
| Page translations | B | Interface has about 80 languages | Later | M | |
| Custom domain, CSS, themes, analytics | B U | Have | Have | | |

### Servers, telemetry and platform

| Feature | Seen in | Today | Verdict | Size | Item |
|---|---|---|---|---|---|
| CPU, memory, disk alerts | S B | Charts only; in the phase 2 spec | Build | M | 5.1 |
| Server posture findings | none | "Reboot required"; in the spec | Build | M | 5.2 |
| Deploy and event markers on charts | S | Server events exist | Build | S | 5.3 |
| Users, roles, notify-only seats | S B U | One admin | Build | L | 5.4 |
| Audit log | S | None | Build with 5.4 | S | 5.4 |
| SSO, SCIM | S B | 2FA and OAuth for MCP | Skip | | |
| Web vitals | S B | None | Light: sampled | M | 6.1 |
| Log tail | B S | None | Light: failing units only | M | 6.2 |
| Logs with search | S B | Refused | Gate | L | 6.3 |
| Traces, slow queries, N+1 | S B | Refused | Gate | L | 6.3 |
| Session replay | S B | Refused | Gate | L | 6.3 |
| Custom metrics and dashboards | S B | Prometheus export | Skip: point Grafana at `/metrics` | | |
| Profiling, eBPF, size analysis, snapshots | S B | None | Skip | | |
| AI agent monitoring | S | None | Skip for now | | |
| Feature flag tracking | S | None | Skip | | |
| Cloud hosting, databases | B | None | Skip: a different business | | |

## 6. The plan

Every phase ships on its own. Each ends with tests for the changed files, both themes, the phone layout, and strings in `src/lang/en.json`.

### Phase 0: trust the board

| Item | Work | Done when |
|---|---|---|
| 0.1 | Fix the deploy connection and redeploy (F1) | A deploy of current `main` passes and `/api/entry-page` returns 200 |
| 0.2 | Fix Brevo and test the alert email channel (F2) | A test alert arrives |
| 0.3 | Fix grouping in `server/errors/grouping.js` (F3) | Tests: two memory addresses give one issue; two Turbopack builds give one issue |
| 0.4 | Upload source maps for the Next.js apps | A CleanStart issue shows a real file name |
| 0.5 | Jobs never open an incident between runs. A failed run does, once | 48 hours without a false "Missing" |
| 0.6 | Fix "3 hours+", default to 1 retry, collapse repeated breadcrumbs, use one name for Errors | Checked on the live board |

0.3 changes fingerprints. Existing issues will not match new events, so expect one round of "new" alerts, or merge the old rows in the migration.

### Phase 1: incidents and quiet alerts

**1.1 Stored incidents.** Call the table `outage`, because `incident` already belongs to status pages.

```
outage        id, key (same "monitorId@start" key as today), monitor_id, group_id,
              cause, severity, started_at, acked_at, resolved_at, evidence (JSON)
outage_event  id, outage_id, at, kind, user_id, body
              kind: failed, confirmed, notified, acked, snoozed, escalated,
                    comment, recovered, postmortem
```

Keeping today's key means `incident_ack`, the phone app and the MCP tools go on working. Open and close the row in `server/model/monitor.js`, where the important beat is saved. Backfill from heartbeats with `deriveIncidents`.

**1.2 Incident page** at `/incidents/:id`, and the same data on the phone's `incident/[key]` screen.

```
Incidents / Brandbasket Platform app
● Down for 4 min   timeout after 48 s          [Acknowledge] [Snooze v] [...]

 Started 22:56   Length 4 min   Confirmed by 2 of 3 places   Notified: Phone, Email
┌─ What we saw ───────────────────────────┐ ┌─ Facts ──────────────────┐
│ Response | Headers | Timing | IPs | Shot│ │ Brand, server, severity  │
│ HTTP 520, first 2 KB of the body        │ │ Status pages showing it  │
└─────────────────────────────────────────┘ │ Runbook                  │
┌─ Timeline ──────────────────────────────┐ │ Last deploy: 12 min prior│
│ 22:56 Check failed (520)                │ │ Similar: 3 in 30 days    │
│ 22:57 Confirmed from Frankfurt, Mumbai  │ └──────────────────────────┘
│ 22:57 Phone delivered, email failed 401 │ ┌─ At the same time ───────┐
│ 22:58 Acknowledged by admin             │ │ 11 other monitors        │
│ [ Add a note...                       ] │ │ 2 new errors, CPU 92%    │
└─────────────────────────────────────────┘ └──────────────────────────┘
```

"At the same time" is the part none of the three gives you without buying their whole suite. Statusboard already holds uptime, errors and server data for the same brand. Delivery results come from `notification_delivery`, which has no screen today.

**1.3** Notes, a Markdown post-mortem and a runbook field on the monitor. These are event kinds plus one column.

**1.4 Second opinion.** Before a public HTTP monitor goes down, ask Globalping for two or three locations and run a traceroute. If they succeed, record "only failing from our server" and do not ring. If Globalping fails or is rate limited, alert as today: a second opinion must never block an alert. Add "recovered after N good checks".

**1.5 Grouping.** Failures that start within 2 minutes on the same server, or five or more anywhere, join one group and send one message with a list. Two safeguards: a critical monitor always sends its own alert, and a group that keeps growing sends an update.

**1.6 Slow response.** Alert when three of the last five checks pass a limit. Show the last 7 days above the field with a suggested value.

**1.7 Escalation policy.** Ordered steps: "Phone now, email after 5 minutes, WhatsApp after 15, repeat every 30", stopping at acknowledge. Add quiet hours for low severity. Store the next step's time on the outage row so a restart does not lose it. Reuse `alarm_session`.

**1.8 AI summary.** One button sends the evidence to the same routine that handles auto-fix and stores the reply as a timeline note. Response bodies are untrusted text, so apply the same escaping and scrubbing as errors.

*Success:* the 20 December event would send one message, and every alert opens a page that explains itself.

### Phase 2: errors you can work through

- **2.1 Merge and split.** Merging adds the old fingerprint as an alias of the kept issue.
- **2.2 Escalation, priority, archive.** Compare the last hour with the same issue's previous 7 days in `error_stat`. Priority is high, medium or low, starts from the level, and rises on escalation. Archive "until it escalates", "until N more events" or "until a date".
- **2.3 Assignee and saved views.** Defaults: Needs triage, High priority, Escalating, Fix ready.
- **2.4 Releases.** Table `error_release` (project, version, commit, deployed time), filled from events and an optional deploy call. Shows new issues per release, markers on charts, likely commits, and "resolve in next release".
- **2.5 Inbox.** Four columns: To triage, Being fixed, Pull request open, Fixed and watching. It reads the auto-fix results already stored. Add "Create GitHub issue".
- **2.6 Rules.** WHEN new, back or escalating; IF project, environment, level or text; THEN channel, auto-fix or ignore. Add filters for browser extensions and bots.
- **2.7 User feedback.** Accept the SDK's `feedback` item and link it to the issue. Personal data, so scrub it and give it a retention period.

*Success:* the 13 open issues seen today shrink to the real ones, and each has an owner or a state.

### Phase 3: show clients the value

This phase is the clearest commercial gain. Each brand gets proof of the service.

- **3.1 SLA.** A policy per brand: monitors, target such as 99.9%, warning level, period. Leave maintenance out and count grouped outages once. Show the budget left in minutes.
- **3.2 Monthly report.** One page per brand: verdict, uptime against target, outages with causes, response time, errors fixed, certificate and domain dates. Share by secret link and scheduled email. Use the browser's print to PDF first; add server-made PDFs only if clients ask.
- **3.3 90-day bars** on public pages, read from the daily stats table.
- **3.4 Reporting page:** MTTA, MTTR, MTBF, a heatmap, noisiest monitors, a custom range and CSV.
- **3.5 Subscribers** by email with double opt-in and one-click unsubscribe, sent through Brevo, only for posted updates. Never add an address without consent. Rate limit the form.
- **3.6 Password** for a page. It must also cover the page's API, RSS, badges and icon, or the data leaks around it.
- **3.7 Updates as a thread:** investigating, identified, monitoring, resolved, with templates and "Draft from this incident". A person always presses publish.
- **3.8 Embed:** one script tag that shows a banner on the client's site during an incident.

*Success:* every brand with a contract gets a report on the 1st without manual work.

### Phase 4: wider and easier monitoring

- **4.1 Heartbeats.** Cron expression or interval, time zone, grace, start, finish and fail calls, run time chart. Accept Sentry `check_in` items on the existing DSN so apps need no new library. Use `croner`, already installed. This is the right fix for jobs like `fynix-reminders`.
- **4.2 Third-party services.** Start with providers you depend on (Vercel, Cloudflare, Brevo, GitHub, Firebase) through their public status feeds. Pick components. Show "Cloudflare has an incident" on your own incident page.
- **4.3 Assertions.** One list for HTTP monitors: status, header, JSON path, body, response time. Build on `monitor-conditions`.
- **4.4 Browser flows.** A short list of steps (open, fill, click, expect), not free code, because running user scripts on the shared server is a security risk. Keep a screenshot per failure. Today one file per monitor is overwritten. Limit to one browser at a time.
- **4.5 New add and edit form.** Sentence first, type picker, Test, live preview. Split `EditMonitor.vue` into one file per section.
- **4.6 Wizard and bulk tools.** Enter a domain, review proposed checks, create them with a brand and a status page. This replaces most uses of the seed script. Only scan domains the user confirms they own.
- **4.7 Response by region** through Globalping, opt-in because of its rate limit.
- **4.8 Trace header** on checks, so a backend error during a check links to that incident.
- **4.9 API and config.** Create, update and delete in `/api/v1` with a scope of its own, the matching MCP tools, and YAML export and apply.

### Phase 5: servers and people

- **5.1** Alerts for disk, memory, CPU and swap, with a duration and a live chart above the form. Start with "disk full in N days".
- **5.2** Posture findings from the existing spec: updates, open ports, expired software.
- **5.3** Deploys, reboots and package upgrades as markers on every chart.
- **5.4** Users and roles: admin, member, viewer and notify-only, with optional limits by brand, plus an audit log. This touches every socket handler and query that checks `user_id`, so give it its own spec and a security review. Needed before client logins.
- **5.5** On-call calendar, only when two or more people share alerts.

### Phase 6: light telemetry, then a decision

- **6.1 Web vitals** (LCP, INP, CLS) per page from a small script, stored as hourly totals.
- **6.2 Log tail.** When a unit fails, the agent sends its last 50 journal lines, scrubbed, as incident evidence.
- **6.3 Gate:** full logs, traces and replay.

### Order and dependencies

```
0 trust ─> 1 incidents ─┬─> 3 client reports (needs stored outages)
                        ├─> 5.1 server alerts (open an outage)
                        └─> 6.2 log tail (evidence)
0.3 grouping ─> 2 errors ─> 2.4 releases ─> 5.3 markers
4 monitoring: independent, except 4.2 and 4.8 show best on the incident page
5.4 roles ─> 5.5 on-call, client logins
```

## 7. Earlier "do not build" decisions

[error-monitoring-research.md](error-monitoring-research.md) ruled out several features on 10 December because usage was near zero. You have now asked for everything, so here is each one again.

| Earlier no | Now | Why |
|---|---|---|
| Assignment | Build, small | One column; also needed by the inbox |
| Metric alerts | Build for response time and servers | The data is already stored |
| Logs | Tail only | Gives the evidence without the volume |
| AI grouping | Still no | Fixing the rules in 0.3 is cheaper and predictable |
| Dashboards | Still no | Grafana can read `/metrics` |
| Tracing, replay | Gate | See below |
| Profiling, SSO | Still no | No use case with one admin |

**The gate for logs, traces and replay.** Sentry estimated 1.8 million spans from your apps in 14 days, about 130,000 a day. SQLite in a 1 GB container is the wrong place for that. It would need ClickHouse or similar, and the current box is shared with CleanStart. Replay also records what visitors do, so it needs consent and masking.

*Recommendation:* keep sending traces to Sentry's free plan, and link to the trace from Statusboard issues. Revisit when someone looks at traces every week, or when Sentry's bill passes the price of a separate server.

## 8. Risks

| Risk | Handling |
|---|---|
| Quieter alerts hide a real outage | Critical monitors skip grouping; a failed second opinion still alerts; log every suppressed alert on the incident |
| Memory: 1 GB cap, about 250 MB used | One browser at a time; no telemetry store in this container |
| Statusboard goes down with its own server | Keep one free external check on it, for example the UptimeRobot account |
| Stored response bodies hold personal data | Cut to 2 KB, scrub, 90-day retention |
| Public pages, subscribe form and report links | Rate limits, long random links, no internal host names |
| Database growth | Add each new table to `clear-old-data.js` |

## 9. What I did not confirm

- Prices change; these were read on 21 and 22 December 2026. Sentry's base plan prices were not captured.
- Better Stack: some status page and on-call details come from doc menus only. Features marked [docs] were not all tried.
- Better Stack Telemetry and Sentry Logs and Replays had no data in these accounts, so I saw only empty screens.
- Whether production runs the older build is inferred from the failed deploy; I did not log in to the server.
- Sizes are relative scope, not time estimates.

## 10. Sources

- Sentry: [docs](https://docs.sentry.io/product/), [pricing](https://docs.sentry.io/pricing.md), [escalating issues](https://docs.sentry.io/product/issues/states-triage/escalating-issues/), [priority](https://docs.sentry.io/product/issues/issue-priority/), [crons](https://docs.sentry.io/product/monitors-and-alerts/monitors/crons/job-monitoring/), [uptime tracing](https://docs.sentry.io/product/monitors-and-alerts/monitors/uptime-monitoring/uptime-tracing/), [alerts](https://docs.sentry.io/product/monitors-and-alerts/alerts/create-alerts/)
- Better Stack: [pricing](https://betterstack.com/pricing.md), [escalation policies](https://betterstack.com/docs/uptime/escalation-policies/), [severities](https://betterstack.com/docs/uptime/severities/), [incident grouping](https://betterstack.com/docs/uptime/incident-grouping/), [confirmation and recovery](https://betterstack.com/docs/uptime/confirmation-and-recovery-period/), [status pages](https://betterstack.com/docs/uptime/getting-started-with-status-pages/), [reporting](https://betterstack.com/docs/uptime/reporting/), [errors](https://betterstack.com/docs/errors/using-the-product/)
- UptimeRobot: [pricing](https://uptimerobot.com/pricing.md), [SLA](https://help.uptimerobot.com/en/articles/17225684), [SLA reports](https://help.uptimerobot.com/en/articles/18937399), [slow response](https://help.uptimerobot.com/en/articles/11358782), [regions](https://help.uptimerobot.com/en/articles/11358522), [third-party services](https://help.uptimerobot.com/en/articles/18183453), [storm protection](https://help.uptimerobot.com/en/articles/15433157), [subscribers](https://help.uptimerobot.com/en/articles/16160090), [wizard](https://help.uptimerobot.com/en/articles/12088359)
- Statusboard: this repo at `f87a714`, the live board, and GitHub Actions
