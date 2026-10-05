# Status Board UI and UX refresh plan

Reviewed on 2026-10-05. Reference product: Better Stack Uptime (free plan account, dark theme, 1440x900). Our app: local build on a clean test instance (port 3401) with two seeded monitors, one up and one down, plus one status page. Screens I could not see live (the deployed instance needs a login) were read from source.

This plan covers the whole app, not only the dashboard. It builds on the design system already in the repo (`DESIGN_SYSTEM.md`, `src/assets/ui/theme.css`, `src/components/ui/`). The visual language is already close to Better Stack. The gap is mostly structure, information design and flow.

## 1. What Better Stack does well

| Area | Pattern worth copying |
|---|---|
| Shell | Two level navigation: a product rail, then a contextual section sidebar that collapses. Utility items pinned at the bottom (Notifications, Support, Theme, Command palette, team switcher). |
| Lists | One row per item: status icon, bold name, one line of secondary context ("Up · 1mo 23d 2h", "Timeout (no headers received)", "Started 1 week ago"), then quiet columns (interval, length, acknowledged). Search with a `/` shortcut hint, a filter icon button, one primary button top right. |
| Detail pages | Breadcrumb, status dot, title, one line of state ("Up · Checked every 3 minutes"), a row of quiet text actions (Send test alert, Incidents, Pause, Configure), three stat tiles (Currently up for, Last checked at, Incidents), chart, then an availability table by period. |
| Incident page | Cause shown as a code block, three tiles (Created by, Started at, Length), AI post-mortem card, the exact request that failed, timeline. |
| Charts | Region selector plus Hour / Day / Week / Month segmented control. Four lines (name lookup, connection, TLS, first byte) so slowness has a cause. |
| Availability table | Today, 7 days, 30 days, 365 days, all time, each with availability %, downtime, incidents, longest and average incident. Custom date range with Calculate. |
| Create monitor | One page, not a wizard. Each section has a title and one line of help on the left and a card of fields on the right. Sections: What should we monitor, How should we escalate, Advanced settings (collapsed), Metadata (collapsed). Only two required inputs (alert type, URL). After saving you land on the monitor with a success banner and a "Send test alert" link while it is still Pending. |
| Advanced settings | Grouped with sub headings: timing (recovery, confirmation, frequency), network (IP version), TLS and domain expiry, request (method, timeout, body, redirects, headers), auth, proxy, maintenance window, regions, badge. |
| Empty states | A short video or illustration, one sentence of value, one primary button. Never a bare "No items". |
| Onboarding | A dismissible "Get the most out of Better Stack, 6 of 7 steps left" checklist under the list. |
| Reporting | Filter chips row, date range top right, KPI tiles (Incidents, Total length, MTTA, MTTR), chart, table. |
| Speed | Skeleton rows while loading, command palette, keyboard shortcuts, relative times everywhere. |

What not to copy: plan gating labels sprinkled through every dropdown, the billing redirect on a plain "Create monitor" click, upsell cards, the pushy card-on-file prompt.

## 2. Status Board audit, screen by screen

Severity: **H** blocks understanding or trust, **M** slows people down, **L** polish.

### Shell and navigation
- **H** Sidebar has Dashboard and Monitor, which show nearly the same thing (Monitor goes to `/list`, built for mobile). Two entries for one concept.
- **M** No command palette, no keyboard shortcuts, no breadcrumbs. Deep pages (edit monitor, edit maintenance) have no path back except the browser.
- **M** No place for notifications or help. Settings is only reachable from the user menu.
- **L** Route change uses a slide-fade that leaves content dim for roughly 300 ms. Every screenshot I took mid-navigation showed washed out content.

### Login and setup
- **L** Already on the new system and good. The left panel claims "20+ monitor types, 100+ notification services, MIT, Open source". Confirm this copy is still wanted given the product is white labelled.

### Dashboard (Home)
- **H** Opens with "Quick Stats": five equal tiles (Up, Down, Maintenance, Unknown, Pause). On a healthy system four of them say 0 and tell you nothing. There is no overall uptime, no "all systems operational" statement, no list of what is wrong right now.
- **H** The events table (Name, Status, DateTime, Message) is a raw heartbeat log. It has no grouping into incidents, no duration, no way to open the monitor from a row.
- **M** "Clear All Events" is a red button at the top of the table. A destructive action should not be the loudest control on the home screen.
- **M** Empty state is the small line "No Monitors, please add one" inside the list column. No onboarding, no example.

### Monitor list (left column, and `/list` on mobile)
- **M** Rows show uptime pill, name and a dot. Missing: current state duration, check interval, group context.
- **M** Search and filters are present but compact. Filter component (`MonitorListFilter.vue`) still carries Bootstrap classes.
- **L** Selection checkbox for bulk actions is always visible with no explanation.

### Monitor detail
- **H** No incident concept. Downtime is a row in an events table at the very bottom of the page.
- **H** Down state draws the whole chart area as one flat red block. The chart is unreadable exactly when it matters.
- **M** Five uptime and response tiles plus certificate and domain expiry in one grid, all equal weight. Better Stack leads with "Currently up for / Last checked / Incidents".
- **M** Pause, Edit, Clone, Delete sit in one row at equal weight. Delete (red) is as prominent as Edit.
- **M** No availability by period table, no custom date range, no multi region view.
- **M** Error toasts default to never expire, so a failing monitor stacks red toasts over the chart.
- **L** Chart legend says "Avg Ping" only. Response time breakdown (DNS, connect, TLS, first byte) is not shown.

### Add and edit monitor (`EditMonitor.vue`, 4070 lines)
- **H** One long two column form in a single card. Type, name, URL, interval, retries, timeout and resend counts all appear together, followed by an Advanced block of about 15 toggles and inputs. A first time user has to read everything to create a basic monitor.
- **H** Raw validation text shows on a fresh form: `The domain "EMPTY DOMAIN" is not a candidate for domain expiry monitoring, because its public suffix "." is not managed by ICANN`.
- **M** Labels are long and carry state: "Resend Notification if Down X times consecutively (Resend disabled) *". Help text sits under every field.
- **M** Right column mixes unrelated things (Notifications, Proxy, HTTP Options, Authentication) with the empty copy "Not available, please set up."
- **M** No presets for interval (30 s, 1 min, 5 min), no "send test alert", no first run feedback after saving beyond a toast.
- **L** Input ids are generated (`ui-input-N`) and change on every render, which hurts label association, test selectors and autofill.

### Status pages
- **M** List page is a faint "No status pages" with a button. No preview of what a status page looks like.
- **M** Create form asks for name and slug and then drops you into the editor. Good flow, but the slug rules text is tiny and low contrast.
- **L** The editor (left settings drawer, live preview) is the best screen in the app. Keep the pattern. Needs a visible "unsaved changes" state and a clearer publish step.

### Maintenance
- **M** Empty state is a faint line plus a "Learn More" link. The create form is a long single column (title, description, affected monitors, status pages, strategy, date and time) with no summary of what will happen to monitors during the window.

### Settings (11 sections)
- **M** General mixes display settings with unrelated third party fields (API keys, tokens, browser executable path). Notifications mixes channel setup with toast timeouts and TLS expiry days.
- **M** No search, no grouping of the 11 tabs (Account, Monitoring, Integrations, Security).
- **L** Section pages are consistent and already use the new components. Reuse their structure.

### Cross cutting
- **H** Secondary and tertiary text contrast on the dark theme is low (`--text-tertiary: #6b7280` on `#08090b`). Helper text, table headers and empty states are hard to read.
- **M** No skeleton loaders. Empty and loading look the same.
- **M** Roughly 14 files still use Bootstrap era classes or `vue-multiselect`: `BadgeLinkGeneratorDialog.vue` (22 matches), `MonitorListFilter.vue` (13), `EditMonitor.vue` (7), `StatusPage.vue` (5), `Details.vue`, `AuthSplitLayout.vue`, `TagsManager.vue`, `Tag.vue`, `DashboardHome.vue`, `Layout.vue`, `settings/Proxies.vue`, `settings/APIKeys.vue`, `AddStatusPage.vue`, `notifications/GoogleSheets.vue`. The counts come from a grep and include a few false positives.
- **M** Light theme exists but dark is the tested path. Needs its own pass.

## 3. Design principles for the refresh

1. **State first.** Every screen answers "is anything wrong, since when, how long" before anything else.
2. **One primary action per screen**, placed top right. Destructive actions live in an overflow menu and always confirm.
3. **Progressive disclosure.** Creating a monitor needs a URL. Everything else is optional and collapsed.
4. **Same anatomy everywhere.** Page header (breadcrumb, title, state line, actions), stat tiles, content cards, footer help. Build it once as components.
5. **Useful empties.** Every empty state names the value, shows a sample, and has one button.
6. **Fast.** Skeletons, relative times with the exact time on hover, keyboard access, no blocking animations.
7. **Readable.** Contrast at or above WCAG AA for all text, including helper text.

## 4. Plan

Sizes: S under a day, M one to three days, L three to five days. Phases are ordered so each one ships on its own.

### Phase 0: Foundations (M)
Build the shared pieces first so later phases are mostly composition.

New components in `src/components/ui/` (registered in `index.js`):
- `PageHeader` (breadcrumb, title, state line, actions slot, overflow menu)
- `StatTile` (label, value, optional delta or sub label, tone)
- `FormSection` (left column title and help, right column card; the Better Stack create layout)
- `EmptyState` (icon or illustration, headline, one sentence, primary and secondary action)
- `StatusDot` and `StatusPill` (single source of truth for up, down, pending, maintenance, paused)
- `SegmentedControl` (Hour / Day / Week / Month, region selector)
- `DataTable` (sticky header, row hover, sortable headers, row link, skeleton state)
- `Skeleton` (row, tile, chart)
- `Kbd` (shortcut hint)
- `RelativeTime` (wraps the existing `Datetime.vue`, shows "3 min ago", full time in a tooltip)

Tokens in `theme.css`:
- Raise `--text-tertiary` and `--text-secondary` to pass AA on `--surface-base` and `--surface-raised`. Check light theme too.
- Add a type scale (page title, section title, body, caption, mono) and a spacing scale. Stop using ad hoc `rem` values in scoped styles.
- Replace the route slide-fade with a 120 ms opacity only transition, and none when `prefers-reduced-motion`.
- Toast policy: errors default to 8 seconds with a close button, grouped per monitor, never more than 3 visible.

Accessibility: stable ids for `AppInput`, `AppSelect`, `AppSwitch` (derive from the `label` or a `name` prop instead of a counter), visible focus ring, labels associated with controls.

Acceptance: a Storybook free "kitchen sink" route (`/__ui`, development only) shows every component in dark and light with all states.

### Phase 1: Shell and navigation (M)
Files: `layouts/Layout.vue`, `router.js`, new `components/CommandPalette.vue`.
- Rename Dashboard to **Overview** and remove the duplicate Monitors entry (the list is always visible beside the content). Keep `/list` for mobile only.
- Sidebar order: Search, Overview, Incidents (Phase 2), Status pages, Maintenance, Settings. Help and Logout stay in the user menu.
- Command palette on `Cmd/Ctrl + K`: jump to any monitor, status page or settings section, and run "Add monitor", "Pause all", "Toggle theme". Backed by data already in `$root.monitorList`.
- `/` focuses the monitor search. `g` then `m` goes to Monitors. Show hints with `Kbd`.
- Breadcrumbs on every page deeper than one level.
- Persist sidebar collapsed state in `localStorage` with a try and catch.
- Mobile: keep the bottom bar, add Incidents, move Add into the Monitors header.

Acceptance: every screen reachable in two clicks or one palette command; breadcrumb on edit and detail pages.

### Phase 2: Overview and Incidents (L)
Files: `pages/DashboardHome.vue`, new `pages/Incidents.vue`, new `components/IncidentRow.vue`, new composable `src/mixins/incidents.js`.

Overview:
- Replace "Quick Stats" with a headline: "All systems operational" or "2 monitors down" with the longest running problem.
- Row of StatTiles: Monitors up (n of m), 24 hour uptime, Open incidents, Average response (24 h).
- "Needs attention" card: down and pending monitors with state duration, link to detail. Hidden when empty.
- "Recent incidents" card: last 10 with monitor, cause, started, length, status.
- Move "Clear All Events" to the Incidents page overflow menu behind the confirm dialog.
- Empty state for zero monitors: onboarding checklist (Add a monitor, Add a notification channel, Create a status page, Schedule maintenance) with progress, dismissible and remembered.

Incidents page:
- Derive incidents on the client from the existing important heartbeat events: a run from the first Down to the next Up is one incident, with cause (the Down message), started, length, and monitor. No schema change needed for a first version.
- Table: status icon, monitor and cause, started (relative), length, status. Search, status filter, date range. Row opens a detail drawer showing cause as a code block, three tiles (Monitor, Started, Length), the heartbeat timeline around it.
- Follow up (optional, needs backend): persisted incidents with acknowledge and notes.

Acceptance: a down monitor shows up on Overview within one heartbeat, opens to an incident with correct length.

### Phase 3: Monitor list and detail (L)
Files: `components/MonitorList.vue`, `MonitorListItem.vue`, `MonitorListFilter.vue`, `pages/Details.vue`, `components/PingChart.vue`, `HeartbeatBar.vue`.

List:
- Row: StatusDot, name, one line "Up · 3d 4h" or "Down · 12 min", interval chip, overflow menu (Pause, Edit, Clone, Delete).
- Tabs: All, Groups. Convert `MonitorListFilter.vue` to `AppPopover` + `AppCheckbox` + `AppCombobox` (removes the last Bootstrap in the list).
- Skeleton rows while the first `monitorList` event is in flight.

Detail:
- `PageHeader` with breadcrumb, StatusDot, name, URL, state line. Actions: Send test notification, Pause, Edit; Clone and Delete in the overflow menu.
- Three tiles: Currently up for, Last checked, Incidents (30 days). Uptime and response averages move into the availability table.
- Chart: SegmentedControl for range, keep existing data sources. Down periods render as thin red bands behind the line instead of filling the plot. Legend lists every series.
- New availability table: Today, 7 days, 30 days, 365 days. Columns: availability, downtime, incidents. Uses the uptime values the socket already sends (24 h, 30 d, 1 y); extra periods are a follow up.
- Certificate and domain expiry become a small "Security" card, shown only for HTTPS monitors.
- Recent events table becomes the monitor's incident list (same row component as Phase 2).

Acceptance: detail page of a down monitor is readable at a glance; Delete needs two steps.

### Phase 4: Add and edit monitor (L, highest value)
Files: `pages/EditMonitor.vue` (split into section components under `components/monitor-form/`), `components/EditMonitorCondition*.vue`.

Keep every v-model target and method name (golden rule from `DESIGN_SYSTEM.md`). Only the template structure changes, extracted into child components that receive the same `monitor` object.

- Layout: single column of `FormSection`s with a sticky footer (Cancel, Save). Sections:
  1. **What to monitor**: type (grouped select with search), name (auto filled from the URL host, editable), URL or host and port, depending on type.
  2. **How often**: interval presets (30 s, 1 min, 5 min, 15 min) plus custom; retries.
  3. **Who to notify**: notification channels as checkable rows with a "Set up notification" inline action; resend setting.
  4. **Advanced** (collapsed): timeout, redirects, accepted status codes, IP family, TLS and domain expiry, method, body, headers, auth, proxy, group, tags, description.
- Creating a basic HTTP monitor needs only the URL. Name defaults to the host.
- Suppress domain expiry validation until the URL is a valid host. Rewrite error copy in plain language.
- Shorten labels; move state into helper text ("Resend off" becomes a switch plus a number).
- After save: navigate to the monitor with a "Monitor created, first check running" banner and a "Send test notification" link, as Better Stack does.
- Type specific forms (DNS, Docker, MQTT and so on) get the same section anatomy; do them last.
- Stable input ids from Phase 0.

Acceptance: a new user creates an HTTP monitor with one input and one click; the advanced block stays closed unless opened or the edit has non default values.

### Phase 5: Status pages and maintenance (M)
Files: `pages/ManageStatusPage.vue`, `AddStatusPage.vue`, `StatusPage.vue`, `PublicGroupList.vue`, `IncidentEditForm.vue`, `pages/ManageMaintenance.vue`, `EditMaintenance.vue`.
- Status page list becomes cards with a mini preview, public URL with copy button, and last updated. `EmptyState` with a sample preview.
- Editor: add an unsaved changes indicator, a Preview / Edit toggle, and a "Publish" wording on Save. Convert the remaining Bootstrap classes in `StatusPage.vue`.
- Public page: component status rows with 90 day uptime bars (reuse `HeartbeatBar`), an incident history section, and a subscribe slot for later. Check light theme and mobile.
- Maintenance: list grouped by Active, Scheduled, Past. Form gets a plain language summary card ("Monitors A and B will pause every Sunday 02:00 to 03:00 UTC").

### Phase 6: Settings and notifications (M)
Files: `pages/Settings.vue`, `components/settings/*`, `NotificationDialog.vue`, `components/notifications/*`.
- Group the 11 sections: Account (General, Appearance, Security, API keys), Monitoring (Notifications, Monitor history, Tags, Proxies, Docker hosts, Remote browsers), System (Reverse proxy, About).
- Split General: display and timezone stay; third party tokens move under their own "Integrations" card or the section that uses them.
- Notifications settings: channels list with test button and "used by n monitors"; toast and TLS expiry preferences move to Monitoring defaults.
- Notification dialog: searchable provider picker with the 8 most used pinned (Email, Slack, Discord, Telegram, Webhook, Teams, PagerDuty, Pushover).

### Phase 7: Quality pass and cleanup (M)
- Finish removing Bootstrap and `vue-multiselect` from the 14 files above, then delete unused rules from `assets/app.scss` and `vars.scss`.
- Light theme pass on every screen.
- Responsive pass at 375, 768, 1024, 1440 and 1920 wide.
- Accessibility pass: keyboard path through every form, focus trapping in dialogs, `aria-live` for status changes, run the shadcn audit checklist and an axe scan.
- Playwright smoke tests (config already exists): login, add monitor, pause, create status page, schedule maintenance, command palette.
- Performance: measure the dashboard with 200 monitors; virtualise the monitor list if scrolling drops below 60 fps.

## 5. Sequencing and delivery

| Order | Phase | Size | Why now |
|---|---|---|---|
| 1 | 0 Foundations | M | Everything else reuses it |
| 2 | 4 Add and edit monitor | L | Largest first run friction, self contained |
| 3 | 1 Shell and navigation | M | Makes the rest discoverable |
| 4 | 2 Overview and Incidents | L | Biggest change in how the product feels |
| 5 | 3 Monitor list and detail | L | Depends on the incident row and tiles |
| 6 | 5 Status pages and maintenance | M | Public face of the product |
| 7 | 6 Settings and notifications | M | Lower traffic |
| 8 | 7 Quality pass | M | Closes the loop |

Work on the `development` branch, one PR per phase, each with before and after screenshots at 1440 wide in dark and light. Before every PR: `npm run lint`, `npx tsc --noEmit` if TypeScript files changed, `npm run build`.

## 6. Constraints and risks

- `DESIGN_SYSTEM.md` golden rules apply to restyling work: no script logic changes, no renamed props or v-models, no server changes. The new features (command palette, derived incidents, availability table) need new script code. Keep it in new components and composables so existing logic is untouched.
- `EditMonitor.vue` is 4070 lines with many monitor types. Split it by section behind the same data object and compare saved payloads before and after to catch regressions.
- Derived incidents depend on the retention of important heartbeats (Settings, Monitor history). Show the retention window on the Incidents page.
- Do not copy Better Stack branding, illustrations, copy or video. Take the structure, not the assets.

## 7. Decisions (made 2026-10-05)

1. **Incidents:** derived on the client from existing important heartbeats for v1. Persisted incidents with acknowledge and notes are a later backend phase.
2. **Layout:** keep the permanent monitor list column beside the detail page on wide screens. The sidebar therefore has no separate "Monitors" entry; it is replaced by Overview. `/list` stays for mobile.
3. **Login panel:** remove the "MIT, Open source" claim (the product is white labelled).
4. **Theme:** dark first. Light theme is checked in Phase 7.
5. **Monitor types:** HTTP, keyword, ping and TCP port get the new form first.

## 8. Progress

| Item | Status |
|---|---|
| Phase 0: contrast tokens (dark and light), type, spacing and motion scales, opacity-only route transition, 8 second error toast default | Done |
| Phase 0: StatusDot, StatTile, PageHeader, EmptyState, Skeleton, Kbd, SegmentedControl, FormSection | Done |
| Phase 1: command palette, sidebar cleanup, Settings and Incidents in the nav, mobile bar | Done |
| Phase 2: Overview and Incidents page (derived, with unit tests) | Done |
| Phase 3: monitor list rows, detail header, tiles, events table, outage strip in the chart | Done |
| Phase 4: add and edit monitor form in sections, only a URL needed | Done |
| Phase 5: status page and maintenance lists; status page editor sidebar groups, banner and notices; maintenance form sections | Done |
| Phase 6: settings navigation grouped; General split into Display and time, Server and Integrations; notification dialog popular services | Done |
| Phase 7: light theme status colours, mobile check of Overview, translations test, e2e specs updated for collapsed sections | Done (see note) |
| Phase 7: Bootstrap leftovers | Mostly done. The status filter dropdown rows and the proxy radios in the monitor form still use Bootstrap-era class names, themed through the compatibility layer in `theme.css`. `app.scss` and `vars.scss` are kept for that reason. |
| Phase 7: axe accessibility scan | Not done (no axe package in the repo) |

Note: Playwright was run locally (26 of 27 specs passed on the first run; the failing status page spec needed `openMonitorAdvanced` and `openStatusPageAdvanced` calls, which have since been added). The final full re-run was interrupted, so the last spec fixes are not yet confirmed.
