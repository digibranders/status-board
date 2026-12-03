# Status Board mobile app: v1 scope and UI design

Companion to `docs/mobile-app-architecture.md`. That file covers backend changes, push delivery and the technical layers. This file covers what the app does in v1, how it looks, and how each screen maps to the existing backend.

Design read: native operations app for an on-call engineer or a small team admin, calm and professional, built on iOS and Android platform conventions with its own tokens. It does not reuse the web design system. Dials: low variance, light motion, medium density. Visual mockups of six screens were shared in the session; the specs below are the source of truth.

## 1. Scope

### In v1

| Area | What the user can do |
|---|---|
| Monitors | See all monitors and overall health, search and filter, open one for chart and history, create, edit, pause and resume, delete, send a test alert |
| Alerts | See and add channels (Phone push, Email, Teams, Webhook), attach channels to monitors, test a channel, run the emergency readiness check, manage registered devices |
| Incidents | Live list of open and past outages, acknowledge and snooze, see which alerts were delivered |
| Status pages | Create, view natively in the app, edit title and monitor list, post an update, share the link, delete |
| Settings | Account, appearance, alert sounds, server connection, about, sign out |

### Cut from v1 (still available on the web app)

Maintenance windows, tags, monitor groups, clone and bulk actions, monitor types beyond the five below, the other 100 channel types (existing ones stay visible, can be tested, attached and deleted), status page custom domain, CSS, analytics and logo upload, API keys, proxies, Docker hosts, remote browsers, enabling two-factor (v1 shows its state), database tools.

Monitor types in v1: Website (`http`), Keyword on a page (`keyword`), Server ping (`ping`), Port (`port`), Heartbeat (`push`). DNS is the first addition after v1.

## 2. Navigation

Five bottom tabs. Pushed screens hide the tab bar. Sheets are used for short tasks.

| Tab | Root screen | Pushed screens | Sheets |
|---|---|---|---|
| Monitors | List with health summary | Monitor detail, New monitor (type, then form), Edit monitor | Filter, Snooze, Delete confirm |
| Incidents | Open and history | Incident detail | Acknowledge note, Snooze |
| Pages | Status page list | Page view, New page, Edit page | Post update, Share, Delete confirm |
| Alerts | Readiness and channels | Add channel (type, then form), Channel detail, Devices, All checks | Test result |
| Settings | Grouped list | Account, Appearance, Alert sounds, Server | Sign out confirm |

First run: Connect (server address) then Sign in, then code if two-factor is on, then one screen explaining why alerts matter with a single button "Turn on alerts", then the readiness check, then the empty Monitors screen with "Add your first monitor". Permissions are requested in context, never at launch.

## 3. Screen specs and data mapping

Every call below already exists unless marked **new** (see section 6).

### Monitors list

- Summary card at the top: the plain sentence for current state ("All systems up" or "Payments API is down"), counts, 24 hour uptime. It doubles as the filter: chips All, Down, Up, Paused.
- Row: state dot, name, one secondary line (host in mono, or the state and cause when down), right column with 30 day uptime in mono and 20 mini bars of recent checks. Down rows get a tinted background and a ring on the dot. Swipe left: Pause. Swipe right: Acknowledge when down.
- Floating action button creates a monitor. Search opens a full-width field with recent searches.
- Data: `monitorList`, `updateMonitorIntoList`, `heartbeatList`, live `heartbeat`, `uptime`, `avgPing`, `pauseMonitor`, `resumeMonitor`.

### Monitor detail

- Open outage banner when down: duration, since time, cause, **Acknowledge** and **Snooze 1 h**. When up, the same slot shows "Up for 12 d 4 h".
- Response chart with 24 h, 7 d and 30 d. Outage periods are a light red band, not a red fill. Three tiles: uptime 30 d, average response, last check.
- Alerts sent for the latest outage, one row per channel with delivered, retrying or failed. This answers "did anyone get it".
- Bottom bar: Pause, Edit, Test. Delete and certificate details live in the overflow menu.
- Data: `getMonitor`, `getMonitorChartData`, `monitorImportantHeartbeatListPaged`, live `heartbeat`, **new** delivery log (B8), `testNotification`.

### New monitor (two steps)

1. Type picker: five rows with plain-language names and one line of help. No jargon like "TCP Port" as a heading.
2. One screen of fields, no wizard:

| Field | Maps to |
|---|---|
| Address (Website, Keyword), Host (Ping, Port), Port, Keyword and "alert when missing or present" | `url`, `hostname`, `port`, `keyword`, `invertKeyword` |
| Name, prefilled from the address | `name` |
| Check every: 1, 5, 15, 30 min, plus custom in Advanced | `interval` |
| Confirm failures before alerting: 1, 2 or 3 checks | `maxretries` = checks minus 1, `retryInterval` = the shorter of 60 s and the interval |
| Severity: Critical, Normal, Low | **new** `severity` (B5) |
| Alert through: toggle per channel, defaults preselected | `notificationIDList` |
| Advanced (collapsed): method, accepted status codes, timeout, repeat alert every N checks, SSL expiry alert | `method`, `accepted_statuscodes`, `timeout`, `resendInterval`, `expiryNotification` |

- Heartbeat type shows the generated URL with a copy button and a ready cURL line after creation. The token is generated on the device, as the web app does.
- The server has no defaults of its own, so the app ships a typed `newMonitor(type)` factory copied from `monitorDefaults` in `src/pages/EditMonitor.vue`. The `add` event needs the full object (status code list, conditions and so on), not only the fields above.
- After saving: land on the monitor, show "First check running", then the first result ("200 OK in 182 ms") and a "Send test alert" link.
- Data: `add`, `editMonitor`, `getMonitor`, `notificationList`.

### Incidents

- Sections: Open now, Today, Yesterday, older. Open rows are tinted and carry **Acknowledge** and **Open**. History rows show monitor, cause in mono, duration, time range and who acknowledged.
- Detail: cause block, timeline (started, alerts sent, acknowledged by, resolved), delivery rows, link to the monitor.
- Incidents are derived from important heartbeats, the same rule as `deriveIncidents` in `src/util-incidents.js`. A paged global feed needs **new** endpoint B13, because the existing event is per monitor.
- Data: **new** incident feed (B13), **new** acknowledge (B6), live `heartbeat`.

### Alerts tab

- Emergency alerts card: the readiness checklist from the architecture doc, count of ready checks, **Send test alert**, link to all checks. A failing row has a "Fix" action that opens the right system settings screen.
- Channels: icon by type, name, type and monitor count, state ("On", "Last send failed"). Tap opens detail with Test, edit, delete, and the list of attached monitors.
- Add channel: type picker, then a short form, then Test, then Save. Toggles "Use for all current monitors" (`applyExisting`) and "Use for new monitors" (`isDefault`).

| Channel | Fields in v1 |
|---|---|
| Phone push | Name only. Created automatically when the first device registers, and set as default |
| Email (Brevo) | API key, from email and name, to email, optional cc and bcc, subject |
| Email (SMTP) | Host, port, security, username, password, from, to |
| Teams | Webhook URL, include tags |
| Webhook | URL, method, content type, optional body, optional headers |

Channels of any other type already in the database appear in the list with their stored name, can be tested, attached and deleted, but not edited. Forms are hand built because the server publishes no form schema.

- Devices: this phone and others, last seen, last push delivered, revoke. A revoked device is deleted server side (B2).
- Data: `notificationList`, `addNotification`, `deleteNotification`, `testNotification`, **new** devices (B2).

### Pages tab

- List: title, address, overall state, monitor count, copy and share.
- New page: title, address (lowercased, checked by the server), theme, monitors to show. Two calls in order: `addStatusPage(title, slug)`, then `getStatusPage(slug)`, merge the chosen monitors into one group named "Services", then `saveStatusPage(slug, config, imgDataUrl, publicGroupList)`. The save needs the complete config object, so the app starts from what `getStatusPage` returns.
- View: rendered natively from `GET /api/status-page/:slug` and `GET /api/status-page/heartbeat/:slug`. Overall banner (All systems operational, Partial outage, Major outage), the pinned update, groups with a row per monitor, 24 h uptime and the last 45 beats. These endpoints are cached for one to five minutes, so the screen shows "Updated 14:06" and supports pull to refresh. The Monitors tab is the live source.
- Post update: sheet with title, message and style (Info, Warning, Critical), then `postIncident(slug, {title, content, style})`. A pinned update shows Edit and Resolve (`editIncident`, `resolveIncident`, `unpinIncident`).
- Edit page: title, theme, monitor picker with the option to name groups. Delete is in the overflow menu behind a confirm sheet (`deleteStatusPage`).
- The word "incident" means an outage everywhere in the app. Status page announcements are called updates, to avoid two meanings.

### Settings

| Group | Items |
|---|---|
| Account | Username, change password (`/api/auth/change-password`), two-factor state with "Manage on web" |
| Appearance | System, Light, Dark. Text size follows the OS |
| Alerts and sound | Sound and vibration per severity, link to readiness |
| Server | Address, version, connection state and latency, server timezone (`setSettings`), switch server |
| About | App version, open source notices, link to docs |
| | Sign out (also deletes this device on the server) |

## 4. Design system

A new system defined in `mobile/src/ui/tokens.ts`. Color carries meaning only: status colors are for status, the single accent is for selection and links, and everything else is neutral. The primary button is monochrome, so a green or red element on screen always means state.

### Color (dark first, light supported, both tested)

| Token | Dark | Light |
|---|---|---|
| `bg` | `#0B0D10` | `#F6F7F9` |
| `surface` | `#12151A` | `#FFFFFF` |
| `surfaceHigh` | `#181C22` | `#FFFFFF` with `line` border |
| `line` | `#232830` | `#E3E6EB` |
| `text` | `#ECEFF3` | `#0E1116` |
| `textSecondary` | `#9AA3AF` | `#5A6472` |
| `textTertiary` | `#7D8794` | `#687180` |
| `accent` | `#6B9AFF` | `#2F66E0` |
| `up` fill and text | `#34C77B` | fill `#22A861`, text `#167A45` |
| `down` fill and text | `#F2575A` | fill `#E5484D`, text `#C62F34` |
| `warn` fill and text | `#E9A63A` | fill `#E39B1D`, text `#9A6208` |
| `paused` | `#4A525E` | `#A3ABB6` |
| `downTint`, `warnTint` | `#1B1113`, `#1D1710` | `#FDECEC`, `#FDF3E2` |
| `primary` button | fill `text`, label `bg` | fill `text`, label `#FFFFFF` |

Light mode uses separate fill and text values for status because the bright fill fails 4.5:1 as text on white. Contrast for body and secondary text was checked at 4.5:1 or better in both modes. Pure black and pure white are not used for backgrounds.

### Type

IBM Plex Sans for interface text and IBM Plex Mono for hosts, numbers, durations and causes. Two weights only, 400 and 500. Bundled with the app and loaded before first paint; the system font is the fallback.

| Style | Size and line | Use |
|---|---|---|
| Large title | 28 / 34, 500 | Tab roots |
| Title | 20 / 26, 500 | Banners, sheet titles |
| Headline | 16 / 22, 500 | Rows, buttons |
| Body | 15 / 22, 400 | Forms, text |
| Caption | 12 / 16, 400 | Secondary lines |
| Micro | 11 / 14, 400 | Tab labels, tile labels. Nothing smaller |

All text scales with the OS text size up to 200 percent.

### Shape and space

- One radius rule: 12 for controls (inputs, buttons, segmented controls), 16 for cards and the floating button, 24 for the top of sheets, full pill only for filter chips and toggles.
- 4 point grid. Screen gutter 16. Card padding 14 to 16. Rows at least 56 high. Touch targets at least 44 on iOS and 48 on Android.
- Elevation by surface color and a 1 px `line` border. Shadows only on sheets and the floating button, tinted to the background.

### Components

Screen, LargeTitleHeader, StatusSummaryCard, MonitorRow, SparkBars, StatusPill, SegmentedControl, Field, ToggleRow, ChannelRow, ReadinessChecklist, IncidentRow, DeliveryRow, StatTile, ResponseChart, BottomSheet, Toast, EmptyState, Skeleton, ConfirmSheet. Icons come from one family (Phosphor, one stroke weight). The mockups used a stand-in icon set.

### Alerts, alarms and popups

The notification types, sounds, vibration, lock screen and in-app alert surfaces are specified in `docs/mobile-app-alerts-design.md`. It adds an emergency card pinned above every tab, an acknowledged strip, a toast, a badge on the Incidents tab and an incident screen.

### Motion and feedback

Short and purposeful. Durations of 150 to 250 ms, spring for sheets. Haptics: light on toggles and segments, medium on Acknowledge, a warning haptic when a new outage arrives while the app is open. The dot of an open outage pulses slowly because it means "needs you"; nothing else loops. All motion collapses under the OS reduce motion setting.

### States

- Loading: skeletons with the final layout, not spinners.
- Empty: a headline that names the space, one line, one verb button. Examples: "Watch your first site", "Add a channel so alerts reach you", "No outages in 30 days".
- Error: a banner at the top of the screen, "Can't reach your server. Retrying", with last updated time, and cached data stays visible. Field errors sit under the field. Toasts only for transient confirmations.
- Offline: read-only from cache, actions that need the server are disabled with the reason shown.

### Copy

Sentence case, verb first, no terminal punctuation on labels, contractions allowed, no "successfully", "please" or exclamation marks, no em or en dashes. Status is always text plus shape plus color.

### Accessibility and no-overflow rules

- Status is never color alone: a dot plus a word ("Down 4 min").
- Labels read in full for screen readers: "Payments API, down for 4 minutes, 99.71 percent uptime".
- Every screen is built on one `Screen` primitive that owns safe areas, scrolling and keyboard avoidance. Sticky bottom bars use the safe area inset.
- Text has explicit limits: names one line with ellipsis, hosts one line with middle ellipsis, causes two lines. Filter chips scroll horizontally on purpose. Rows with a right column stack the column below the text at large text sizes. Lists are virtualized. Charts size from layout.
- Check list for every screen before merge: widths 320, 375 and 430 points, text size 100 and 200 percent, light and dark, a 60 character monitor name, 0 and 500 items, offline, error, and loading.

## 5. Build notes

- React Native with Expo, TypeScript strict. State in Zustand fed by the socket. Forms with React Hook Form and Zod schemas that mirror the server's required fields.
- The response chart uses `react-native-svg` with a plain polyline. A charting library is not needed for one line and a band.
- Tests per change: unit tests for `newMonitor(type)`, the status page merge, the retries mapping and incident derivation, plus a Maestro flow for create monitor and acknowledge. No full suites.

## 6. Backend delta for this scope

Replaces the priorities in the architecture doc where they differ.

| Item | Change from architecture doc |
|---|---|
| B1 token login, B2 devices, B3 `mobile-push` provider, B4 parallel send with timeouts, B5 severity, B6 acknowledge, B7 push credentials and admin page | Unchanged, must have |
| B8 delivery log | Promoted to must have. The monitor and incident screens show "alerts sent" |
| B13 incident feed (new) | Must have. `GET /api/mobile/incidents?state=open or resolved&before=<time>&limit=<n>`, built from important heartbeats with the same rule as `deriveIncidents`, bearer auth. Without it the app would call the per-monitor event once per monitor |
| Auto-create the Phone push channel | When a device first registers, create one `mobile-push` notification for that user if none exists and mark it default |
| B9 per-channel rules, B10 summary, B11 to B12 | Moved after v1. The summary endpoint is replaced by B13 |
| Maintenance, tags, groups | Not needed in v1 |

No change is needed for status pages: `addStatusPage`, `getStatusPage`, `saveStatusPage`, `postIncident`, `unpinIncident`, `resolveIncident`, `deleteStatusPage` and the two public endpoints cover the whole flow.

## 7. Open points

- Fonts: Plex is a proposal. Confirm licensing is acceptable (it is OFL) and that the brand has no required typeface.
- Light mode status values were computed, not yet checked on device. Verify on an OLED and an LCD phone.
- Whether Email v1 should show Brevo only. The product already sends its own mail through Brevo; SMTP adds a form with about 20 fields.
