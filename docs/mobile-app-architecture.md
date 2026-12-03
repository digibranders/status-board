# Status Board mobile app: backend review and architecture

Reviewed on 2026-12-03 against the `development` branch. File references are to this repo. Claims about iOS and Android rules were checked against current vendor documentation and are marked where they could not be confirmed.

## 1. Verdicts

| Question | Answer |
|---|---|
| Can the app use the existing backend? | Yes, with small additions. All management already runs over Socket.IO events, which a native client can use directly. No new REST layer is needed for the main screens. |
| Do we need to build "multiple alert types at once"? | No. It already works. `monitor_notification` links one monitor to many channels and `Monitor.sendNotification` loops over all of them. Email, Teams and Webhook providers exist. The only missing channel is the phone app. |
| Is the backend ready for emergency alerting? | No. Five gaps matter: no phone channel, no mobile login, a serial and unbounded send loop, no acknowledge state, and no record of whether an alert was delivered. Section 3 lists the fixes. |
| Can the app guarantee sound and vibration the instant an alert fires? | Not on iOS without Apple's approval, and not fully on Android without permissions the user must grant. Section 4 has the exact limits. The app is designed around them. |
| Recommended stack | React Native with Expo dev builds, TypeScript strict, one small native module for the Android alarm path. |

## 2. What the backend does today

| Area | Finding | Where |
|---|---|---|
| API shape | Management is Socket.IO only. REST exists for `/api/push/:token`, badges, status pages and better-auth. | `server/server.js`, `server/routers/` |
| Login | better-auth username and password, optional TOTP. `POST /api/auth/sign-in/username`, then `/api/auth/two-factor/verify-totp`. The session lives in an httpOnly cookie. | `server/better-auth.ts`, `src/auth-client.ts` |
| Socket auth | The handshake reads only `socket.request.headers.cookie`. A client with no cookie gets `loginRequired`. | `server/server.js:389` |
| Websocket origin check | Websocket connections with no `Origin` header are allowed. Native clients send none, so no change is needed here. | `server/status-board-server.js:160` |
| Login rate limit | 10 requests per 60 seconds in better-auth. Fine for a person, relevant for automated tests. | `server/better-auth.ts` |
| Realtime events | `monitorList`, `updateMonitorIntoList`, `heartbeat`, `heartbeatList`, `importantHeartbeatList`, `uptime`, `avgPing`, `maintenanceList`, `notificationList`, `statusPageList`, `info`. All sent to a per-user room. | `server/client.js`, `server/model/monitor.js` |
| Alert trigger | Only on state change (up to down, down to up, pending to down, maintenance to down). A repeat is sent every N down beats if `resendInterval` is set. Maintenance suppresses alerts. | `server/model/monitor.js:963` to `1006` |
| Send loop | `for (notification of list) { try { await Notification.send(...) } catch {} }`. Serial. No timeout. Errors are logged and dropped. | `server/model/monitor.js:1506` |
| Loop impact | `sendNotification` is awaited at line 974. The live `heartbeat` socket emit (line 1063) and the database store come after it. A slow SMTP server or webhook delays the next channel, the live update and the stored heartbeat. | `server/model/monitor.js:974`, `1063` |
| Payload | `send(notification, msg, monitorJSON, heartbeatJSON)`. Certificate and domain expiry alerts call it with the message only, so `monitorJSON` and `heartbeatJSON` are null. | `server/model/domain_expiry.js:157`, `monitor.js:1511` |
| Existing push | `Webpush` (browser VAPID) and `gorush` (a self-run FCM and APNs relay, one hardcoded token per channel). Neither supports a device registry. | `server/notification-providers/` |
| Acknowledge, snooze, escalation | None on the server. Searched models, handlers and migrations. | n/a |
| Incidents | Down periods are derived on the client from important heartbeats. The `incident` table is for status page announcements, not outages. | `src/util-incidents.js` |
| Delivery history | None. A failed email is only a log line. `notification_sent_history` tracks certificate and domain expiry deduplication only. | `db/knex_init_db.js:372` |
| User ids | better-auth ids are strings. The foreign key migration moved legacy `user_id` columns off the old table. New tables should use a string `user_id` that references `better_auth_user.id`. | `db/knex_migrations/2026-05-28-0010-better-auth-foreign-key.js` |

Why emails get missed, from the code: one channel, no repeat until read, no priority, and no way to know whether the message arrived. The mobile app fixes the first three. The delivery log fixes the fourth.

## 3. Backend changes

Priority: **M** must have for v1, **S** should have soon after, **L** later.

| # | Change | Pri | Detail |
|---|---|---|---|
| B1 | Bearer auth for mobile | M | Add better-auth's `bearer()` plugin. Sign-in then returns a session token in the `set-auth-token` response header. In `io.on("connection")`, if there is no cookie session, read `socket.handshake.auth.token` and call `auth().api.getSession` with an `Authorization: Bearer` header. Set a longer session lifetime for mobile (for example 30 days with rolling refresh). The 2FA step already returns a session, so the same flow works. Reason: React Native does not reliably send a cookie on the websocket handshake. Confirm the header name and the 2FA response in the first spike. |
| B2 | Device registry | M | New table `mobile_device`: `id`, `user_id` (string), `platform` (`ios` or `android`), `push_token`, `device_name`, `app_version`, `os_version`, `capabilities` (JSON: critical alerts, DND bypass, full screen intent granted), `enabled`, `last_seen_at`, `last_push_ok_at`, `created_at`. Endpoints: `POST /api/mobile/devices` (upsert by token), `DELETE /api/mobile/devices/:id`. Delete on logout. Prune a token when FCM answers `UNREGISTERED`. Do not store a subscription inside one notification config, as `Webpush` does, because a user has several devices. |
| B3 | `mobile-push` provider | M | New `server/notification-providers/mobile-push.js`. Sends to every enabled device of the channel's owner through FCM HTTP v1 (FCM relays to APNs). Registered in `server/notification.js`. Needs a minimal `MobilePush.vue` form in the web app: name, severity floor, device count, test button. Android messages are high priority. iOS messages carry `interruption-level` and a sound name. See the payload below. |
| B4 | Harden the send loop | M | Replace the serial loop with `Promise.allSettled` and a per-provider timeout (10 seconds to start). Run `mobile-push` without waiting on slower channels. Keep the call where it is so ordering is unchanged, but it can no longer be held up by one bad provider. Same change for the expiry senders. |
| B5 | Severity per monitor | M | Add `monitor.severity` (`critical`, `normal`, `low`, default `normal`) by migration. Expose it in `Monitor.toJSON`, add one field to the web edit form. The push provider maps it to the sound and OS priority. Only `critical` uses the emergency channel. |
| B6 | Acknowledge and snooze | M | New table `incident_ack`: `id`, `monitor_id`, `incident_key`, `user_id`, `acked_at`, `snoozed_until`. `incident_key` is `${monitorId}@${downStartTime}`, the same id `deriveIncidents` already builds, so the app and web agree. Endpoints `POST /api/mobile/ack` with `{ incidentKey }` and `POST /api/mobile/snooze` with `{ incidentKey, minutes }` (1 to 1440) in the body (the key contains spaces and colons, so it is not a path segment). Built in the first backend pass; the `incidentAck` socket event that stops other devices ringing is not built yet. The push provider skips repeat sends for an acked incident. This is server state so it works for one person or a team. |
| B7 | Firebase credentials and admin page | M | Store the FCM service account in settings (encrypted with the better-auth secret, as `betterAuthEncrypt` does). Add a Settings page "Mobile app": status, device list with last seen, revoke, send test alert. |
| B8 | Delivery log | M | New table `notification_delivery`: `notification_id`, `monitor_id`, `incident_key`, `kind`, `status`, `error`, `latency_ms`, `created_at`. Written by the B4 loop. Shown in the app as "email failed, push delivered to 2 devices". This answers "was it seen". |
| B9 | Per-channel rules | S | Keep in the notification `config` JSON, no migration: `notifyOn` (`down`, `up`, `cert`, `domain`), `minSeverity`, `delaySeconds`. Lets email carry everything while the phone only rings for `critical`. |
| B10 | Summary endpoint | L | `GET /api/mobile/summary` with counts, open incidents and last heartbeat per critical monitor. Used when a notification opens a cold app, and later by widgets. |
| B11 | Per-channel repeat until acknowledged | M | Today `resendInterval` is per monitor and counts beats. Now designed as the alarm engine in `docs/mobile-app-alerts-design.md`: one session per user, a ring ladder at 0, 1 and 3 minutes, then every 3 minutes for up to 30. |
| B12 | Quiet hours and on-call rota | L | Critical alerts always override quiet hours. |
| B13 | Incident feed | M | `GET /api/mobile/incidents?state=open or resolved&before=<time>&limit=<n>` with bearer auth, built from important heartbeats with the same rule as `deriveIncidents`. The existing event is per monitor, so a global list would need one call per monitor. Added when scope was narrowed, see `docs/mobile-app-ui-design.md`. |

Not needed: new origin or CORS rules, a REST copy of the socket API, a new multi-channel model.

### Push payload (version 1)

Replaced by payload version 2 in `docs/mobile-app-alerts-design.md`, section 6.4. Version 1 is what the server sends today.

```json
{
  "v": 1,
  "kind": "down | up | cert | domain | test",
  "severity": "critical | normal | low",
  "monitorId": 12,
  "monitorName": "Payments API",
  "incidentKey": "12@2026-12-03 09:14:02",
  "status": 0,
  "startedAt": "2026-12-03T09:14:02.000Z",
  "msg": "Request timeout"
}
```

Rules:
- `kind` comes from the call site. A null `heartbeatJSON` with a real monitor means `cert`. A null monitor means `domain` or `test`. Only `down` with `critical` severity uses the emergency channel. Certificate and domain notices must never ring as an emergency.
- No secrets, no URLs with tokens. Stay well under the 4 KB push limit.
- `up` with the same `incidentKey` tells every device to stop its alarm.

## 4. What phones allow (verified)

| Platform | Rule | Consequence for design |
|---|---|---|
| iOS | A normal push plays its sound only as the ringer switch and Focus allow. | Not enough for emergencies on its own. |
| iOS | Time Sensitive breaks through Focus and Notification Summary, needs only a capability, but does not override the Silent switch. The user can turn it off per app. ([HIG mirror](https://developer-rno.apple.com/design/human-interface-guidelines/patterns/managing-notifications), [Apple forum](https://developer.apple.com/forums/thread/690081)) | Default for `critical` alerts. |
| iOS | Critical Alerts ignore Do Not Disturb and the mute switch, but need a special entitlement that Apple grants on request, plus a separate user opt-in. ([Apple forum](https://developer.apple.com/forums/thread/794822), [OneSignal](https://documentation.onesignal.com/docs/ios-focus-modes-and-interruption-levels)) Developers report weeks of waiting and no reply. One report says the sound is limited to about 30 seconds (unconfirmed). | File the request on day one. Ship without it. Do not promise it. |
| Android 14+ | `USE_FULL_SCREEN_INTENT` is only granted automatically to calling and alarm apps. Other apps must send the user to a settings screen. Play Console needs a declaration. ([AOSP](https://source.android.com/docs/core/permissions/fsi-limits), [Play help](https://support.google.com/googleplay/android-developer/answer/16965181)) The Play page is labeled a 2026 policy preview, so re-check wording before release. | An on-call alerting app can plausibly declare an alarm function. Treat it as a request, not a given. |
| Android | A channel can bypass Do Not Disturb only after the user grants notification policy access. If the channel is created before that, it is created without the bypass. ([plugin docs](https://pub.dev/documentation/u/1.1.1/utilities/AndroidFlutterLocalNotificationsPlugin/requestNotificationPolicyAccess.html)) | Ask for policy access before creating the emergency channel, or create a versioned channel afterwards. |
| Android | High priority FCM messages wake a sleeping device but can be downgraded if they do not produce a visible notification, and standby buckets cap them per day. Opening the app from a notification promotes the bucket. ([Firebase](https://firebase.google.com/docs/cloud-messaging/android/message-priority)) These docs describe older behavior in places. | Every critical push must show a visible notification. No silent data-only alarms. |
| Both | Silent pushes on iOS are throttled. | Do not build a background wake loop on them. |
| Both | If the server is down or unreachable, no push is sent. | Needs an outside watcher. See section 7. |

Design rule that follows: **the notification the OS shows is the guaranteed layer. The in-app alarm (looping sound, full screen, vibration pattern) is an upgrade that works when permissions are granted.** The app has an Alert Readiness screen so the user can see which layer is active.

## 5. Mobile app architecture

### 5.1 Stack

| Choice | Pick | Why |
|---|---|---|
| Framework | React Native, Expo dev builds with config plugins | Same language as the web app, `socket.io-client` is the same library, shared status constants and `deriveIncidents` can be reused. One small Kotlin module for the alarm path. |
| Language | TypeScript, strict, no `any` | Project standard. |
| Routing | Expo Router, deep links like `statusboard://incident/12@...` | Notifications open a screen directly. |
| State | Zustand store fed by the socket, TanStack Query for paged reads | Live data is event driven. History is request driven. |
| Storage | `expo-secure-store` for the token, MMKV for the cached snapshot | Cold start shows the last known state instantly. |
| Push | `expo-notifications` for tokens, channels, categories and actions, native FCM token | One FCM integration for both platforms. |
| Lists | FlashList | Hundreds of monitors without jank. |
| Tests | Jest and React Native Testing Library for logic, Maestro for flows | Light enough to run per change. |

Flutter would also work and has no advantage on the OS limits above. The decision rests on code reuse and team skills, not on features. If the team prefers fully native, the alarm path is easiest there, at the cost of two codebases.

### 5.2 Layers

```mermaid
flowchart TB
  subgraph App["Mobile app"]
    UI["Screens and design system"]
    FEAT["Features: monitors, incidents, alerts, maintenance, settings"]
    STORE["Store: monitors, heartbeats, incidents, connection state"]
    API["api: typed socket client, REST client"]
    AUTH["auth: sign in, 2FA, secure token"]
    PUSH["push: token, channels, handlers, actions"]
    ALARM["alarm: sound, vibration, full screen, dedupe"]
    READY["readiness: permission and delivery checks"]
  end
  UI --> FEAT --> STORE
  FEAT --> API
  API --> AUTH
  PUSH --> ALARM
  PUSH --> STORE
  READY --> PUSH
  API <-->|"Socket.IO plus bearer token"| SB["Status Board server"]
  SB -->|"FCM HTTP v1"| FCM["FCM"] --> APNS["APNs"]
  FCM --> PUSH
  APNS --> PUSH
```

Folder layout:

```
mobile/
  app/                   Expo Router screens
  src/
    api/                 socket.ts (typed event map), rest.ts, auth.ts
    store/               monitors, heartbeats, incidents, connection
    features/            monitors, incidents, alerts, maintenance, settings
    push/                register.ts, channels.ts, handlers.ts, actions.ts
    alarm/               engine.ts, sounds.ts, android native module
    readiness/           checks.ts
    ui/                  tokens.ts, primitives, components
    shared/              status constants, deriveIncidents (synced from ../src)
  modules/alarm-android/ Kotlin module
```

### 5.3 Connection model

- The socket is a **foreground feature only**. Connect on app start and resume, disconnect about 30 seconds after backgrounding. Phones kill background sockets and relying on one would create silent failures.
- States: `offline`, `connecting`, `authenticating`, `live`, `reconnecting`, `auth-expired`. The header shows the state. A stale banner appears if no heartbeat arrives for twice the longest interval.
- On `live`: receive the same bundle the web gets after login (`monitorList`, `heartbeatList`, `maintenanceList`, `notificationList`). Normalize into the store. Keep the last 100 heartbeats per monitor.
- Mutations use acknowledgement callbacks (`add`, `editMonitor`, `pauseMonitor`, `resumeMonitor`, `deleteMonitor`, `addNotification`, `testNotification`, `addMaintenance`, ...). A typed wrapper turns each into a promise with a timeout and a mapped error.
- Cold start from a notification: show the cached snapshot, open the incident screen from the payload, then reconcile when the socket is live. B10 covers the case where the socket is slow.

### 5.4 Auth

1. User enters the server URL once. The app validates it by connecting and reading `info`. Multiple server profiles are allowed later.
2. `POST /api/auth/sign-in/username`. If the response says two-factor is required, show the code screen and call `/api/auth/two-factor/verify-totp`.
3. Store the bearer token in the Keychain or Keystore. Optional biometric lock on app open.
4. Connect the socket with `auth: { token }`. On `loginRequired`, return to sign in.
5. On sign out: delete the device (B2), clear the token, clear the cache.
6. Forgot password uses the existing web flow in the system browser.

### 5.5 Alert handling

Superseded by `docs/mobile-app-alerts-design.md`, which defines the alert types, the alarm session, the ring ladder, payload version 2 and how Android messages are sent. The sequence and rules below are the earlier draft: the full screen alert is dropped, channels are no longer versioned, and Acknowledge on iPhone opens the app.

```mermaid
sequenceDiagram
  participant M as Monitor loop
  participant N as Send loop (B4)
  participant P as mobile-push
  participant F as FCM and APNs
  participant D as Phone
  M->>N: state change to DOWN, severity critical
  par every channel in parallel
    N->>N: email, Teams, webhook with timeouts
  and
    N->>P: send
    P->>F: one message per enabled device
  end
  F->>D: high priority push
  alt app in foreground
    D->>D: alarm sheet, sound, vibration
  else background or killed
    D->>D: OS notification on emergency channel
  end
  D->>M: Acknowledge (REST, bearer token)
  M-->>D: incidentAck to all devices, alarm stops
  M->>N: UP, same incident key
  N->>P: kind up
  P->>F: stop alarm, show recovery
```

Alarm rules:
- One alarm per `incidentKey`. Duplicates from resends are merged.
- The alarm stops on acknowledge from any device, on a matching `up`, or on dismiss. A dismissed but unacknowledged incident stays red on the Now screen and re-rings when the server repeats.
- Android: versioned channels (`emergency_v1`) because a channel's sound and importance cannot change after creation. Custom vibration pattern. Category alarm. Full screen intent only if the permission is granted. A looping alarm through a foreground service is an optional upgrade, to be proven on real devices before it is promised.
- iOS: bundled sound file (30 seconds or less), `interruption-level` set per severity, Critical Alerts only if the entitlement is approved and the user opted in.
- Actions on the notification: **Acknowledge** and **Snooze 1 hour** run without opening the app, through REST with the stored token.
- A per-device override lets the user choose sound and vibration per severity. Changing it creates a new channel version.

### 5.6 Alert Readiness screen (the feature that makes this trustworthy)

A checklist the app computes and also reports to the server (`capabilities` on the device row):

| Check | Source |
|---|---|
| Notifications allowed | OS permission |
| Emergency channel has sound and vibration | Channel settings |
| Bypasses Do Not Disturb | Policy access (Android), Critical Alerts (iOS) |
| Full screen allowed | Android setting |
| Battery optimization exempt | Android setting |
| Time Sensitive on | iOS settings |
| Push token registered | Device row, last seen |
| Last test alert delivered | `last_push_ok_at` |

Each failing row has a button that opens the exact settings screen. A **Send test emergency alert** button runs the whole path and reports delivered or not. The web admin page (B7) shows the same state for every device, so an admin can see who is not reachable.

### 5.7 Screens and navigation

Superseded by `docs/mobile-app-ui-design.md`. v1 uses five tabs: Monitors, Incidents, Pages, Alerts and Settings. The table below is the earlier, wider draft.

Bottom tabs, one-hand reachable actions, bottom sheets instead of dialogs.

| Tab | Content |
|---|---|
| Now | One-glance state ("All systems up" or "2 incidents open"), open incidents with Acknowledge, critical monitors strip, last server contact time. |
| Monitors | Search, filter chips (status, group, tag, severity), grouped list with swipe actions (pause, acknowledge), detail with response chart (24h, 7d, 30d), uptime tiles, recent events, certificate and domain expiry, edit, clone, delete, send test alert. |
| Incidents | Derived outage history with duration and cause, filter by monitor, incident detail with timeline, acknowledgement and delivery log (B8). |
| Alerts | Channels (list, test, attach or detach per monitor), Alert Readiness, devices, sounds, quiet hours later. |
| More | Maintenance windows (including "pause alerts for 1 hour" quick action), status pages and posting an incident, tags, security (password, 2FA status), server profile, about. |

### 5.8 Design system

A new mobile system, not a port of the web one. Tokens live in `mobile/src/ui/tokens.ts`. Concrete colors, type, components and screen specs are in `docs/mobile-app-ui-design.md`; the bullets below are the earlier direction.

- Direction: dark first with an OLED black option, plus light. Status is communicated by color, icon and text together, never color alone. One large state hero on Now.
- Severity has its own visual language (shape, motion, haptic) so an emergency never looks like a routine change.
- 8 point spacing grid. 48 point minimum touch targets. Tabular numerals for latency and uptime. Dynamic Type and font scaling up to 200 percent.
- No overflow by construction: every screen uses one `Screen` primitive that handles safe areas, scrolling and keyboard. Text has explicit line limits. Chips wrap. Lists are virtualized. Charts size from layout, not constants.
- Component set: StatusDot, SeverityBadge, IncidentCard, MonitorRow, StatTile, SegmentedControl, BottomSheet, FormSection, EmptyState, Skeleton, Toast, ConfirmSheet.
- Check list for "no broken UI": run each screen at 320, 375 and 430 point widths, font scale 100 and 200, light and dark, long names, 0 items and 500 items, offline and error states.

### 5.9 Security

- Token only in secure storage. Never in logs. HTTPS required except for a debug build against a local server.
- Optional biometric lock. Push payloads carry no secrets.
- Server credentials for FCM stay on the server (B7). The app holds only the public Firebase client config.
- Revoking a device in the admin page invalidates its token and session.

## 6. Scope tiers

v1 is now fixed by `docs/mobile-app-ui-design.md`: monitors (five types), alert channels, incidents, status pages and basic settings. Maintenance, tags, groups and the rest of the web features are out. The tiers below are kept for later phases.

| Tier | Contents | Backend |
|---|---|---|
| A. Alert first | Login with 2FA, push with sound and vibration, Alert Readiness, Now screen, monitor list and detail, acknowledge, snooze, pause and resume, incident history, send test alert, device list on web | B1 to B7 |
| B. Manage | Add and edit monitors for the common types (HTTP, keyword, ping, TCP port, DNS, push, group), tags, attach and detach channels, create Teams, Webhook, email and Mobile Push channels, maintenance windows | B8, B9 |
| C. Parity and extras | Remaining monitor types, status page editing, API keys, all provider forms, widgets, Apple Watch and Wear OS, on-call rota, escalation, quiet hours, multiple server profiles | B10 to B12 |

The size of tier C is the main cost risk. There are about 25 monitor types and over 100 provider forms in the web app, and the server sends no form schema, so each form is hand built. Types and providers outside tier B can open the web editor through a deep link.

Extra features worth having: Alert Readiness, lock screen acknowledge and snooze, one-tap "pause alerts for 1 hour", per-monitor severity, delivery log, home screen widgets, incident notes, post a status page incident from the phone, biometric lock, deep links, offline snapshot.

## 7. Risks and open items

| Risk | Plan |
|---|---|
| Apple does not approve Critical Alerts | Time Sensitive is the shipped default. Readiness screen tells the user to keep the ringer on and allow the app in Focus. |
| User denies a permission | Readiness screen shows what is lost and links to settings. |
| Server or network down means no push | Add an outside watcher (a second small checker on different infrastructure that alerts through another channel). The app shows "last server contact" and a stale banner. A phone-side silent heartbeat is not reliable on iOS. |
| Firebase credentials | Assumes one deployment owned by one organization. If the app is ever shared with many self-hosted installs, a relay service you run is needed, because the app build is tied to one Firebase project. |
| Alarm loop on Android depends on OS version and vendor battery rules | Spike on real devices from at least three vendors before promising it. |
| Bearer plugin details | Confirm header names and the 2FA response in the first spike. |
| Release friction | Apple developer account, Play Console declaration for full screen intents, Firebase project, APNs key. |
| Acknowledge model | Built as server state, so it works whether one or several people carry the app. |

## 8. Build order

1. **Spike (S):** Firebase project, APNs key, Apple Critical Alerts request, bearer login and socket connect from a bare Expo app, one real push with a custom Android channel and an iOS Time Sensitive push on physical devices (silent switch, Focus and Do Not Disturb cases).
2. **Backend (M):** B1, B2, B3, B4, B5, B6, B7 with unit tests for the provider, payload kinds and the new send loop. Targeted tests only.
3. **App tier A (L):** design tokens and primitives, auth, store, Now, Monitors, Incidents, alarm, readiness.
4. **Tier B (L):** monitor forms and channel management, B8 and B9.
5. **Tier C (open ended):** by demand.

## 9. Implementation status

Built and tested: backend B1 to B8 and B13, the web screens (Phone push channel form, severity field, Mobile app
settings page) and the app scaffold in `mobile/`. The scaffold signs in, streams monitors live, creates the five
monitor types, lists and acknowledges incidents and registers the phone for push. An end-to-end script drove a real
server with the app's own code: sign in, a live socket, all five monitor types accepted, an outage turning into an
incident, acknowledge and snooze, the alert reaching the Phone push channel and its delivery being logged.

Open items found while building:

- **iPhones are sent to through APNs directly.** Expo returns an APNs token on iOS and FCM v1 only accepts FCM
  registration tokens, so the provider sends Android phones through FCM and iPhones through an HTTP/2 APNs client
  (ES256 provider token, key id, team id, bundle id, sandbox or production). The key is stored encrypted and is added
  on the web admin page. It is tested against a local HTTP/2 server, not yet against Apple.
- The server now tells live clients when the first phone creates the Phone push channel, and plays `alarm.wav` on iOS,
  the file the app bundles.
- Built since: the alarm engine (sessions, ring ladder, repeat until acknowledged, receipts with a fallback form), payload version 2, the `alarmState` socket event that stops the alarm on the user's other devices, and in the app the channels, buttons, background task, emergency card and incident screen. See `docs/mobile-app-alerts-design.md` and the two plans under `docs/superpowers/plans/`.
- Not built: native status page view and editing, adding Email, Teams and Webhook channels from the phone.
- Not verified: anything on a real phone.
