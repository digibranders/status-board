# Mobile Alerts, Server Side: Implementation Plan

> **For agentic workers:** Implement this plan task by task, in order. Steps use checkbox (`- [ ]`) syntax for tracking. Follow test-driven development: write the listed tests, run them and see them fail for the stated reason, then implement.

**Goal:** Make the Status Board server send typed mobile alerts (emergency, alert, recovery, notice, update, test) and run an alarm engine that rings critical outages on a ladder until someone acknowledges.

**Architecture:** `push-payload.js` turns an alert into a platform-neutral "spec" and builds the Android (FCM) and iPhone (APNs) messages from it. A new `push-sender.js` delivers a spec to a user's devices. A new `alarm-engine.js` owns alarm sessions in the database and is driven by three calls (`open`, `resolve`, `onSilenced`) plus a 5 second tick. The existing `MobilePush` provider becomes a thin router into the engine and the sender.

**Tech stack:** Node (CommonJS), knex through `redbean-node` (`R.knex`), SQLite in tests, `node:test`. No new dependencies.

**Design reference:** `docs/mobile-app-alerts-design.md`. Where this plan and that document differ, this plan wins.

---

## Ground rules (read first)

- Work in `/Users/a12345/Desktop/AI/Uptime-Monitoring-Project/uptime-kuma-source` on the current branch. **Do not commit, push, stash or switch branches.** Do not touch `mobile/`, `src/` or `docs/` (except nothing: leave docs alone).
- **Machine load rules:** never run `npm test`, the whole test folder, `npm run build`, a dev server or Docker. Run only the test files named in each task, with one worker:
  ```bash
  TEST_BACKEND=1 node --import=tsx --test --test-concurrency=1 <file> [<file>...]
  ```
- Lint only the files you touch: `npx eslint --ext .js <files>`. `npx eslint --fix --ext .js <files>` is allowed. The config requires JSDoc on every function with typed `@param` and `@returns`, and rejects optional-bracket param names such as `@param {string} [name]`: write `@param {string} name` and describe the default in the text. Style: 4 spaces, double quotes, semicolons.
- **No em dashes or en dashes** anywhere: code comments, strings, test names. Use plain punctuation.
- Tests that need the database follow this exact pattern (the order of the first two requires matters):
  ```js
  // Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
  require("../../server/better-auth");
  const TestDB = require("../mock-testdb");
  const { R } = require("redbean-node");
  const testDb = new TestDB("./data/test-<unique-name>");
  // in describe(): before(async () => { await testDb.create(); ... }); after(async () => { await testDb.destroy(); });
  ```
  Insert fixtures with knex, not through the app:
  ```js
  const now = new Date().toISOString();
  await R.knex("better_auth_user").insert({ id: "user-a", name: "a", email: "a@x", emailVerified: false, createdAt: now, updatedAt: now });
  const [monitorId] = await R.knex("monitor").insert({ name: "Payments API", user_id: "user-a", type: "http", url: "https://example.com" });
  const [notificationId] = await R.knex("notification").insert({ name: "Phone push", user_id: "user-a", config: "{}" });
  ```
- All stored times are UTC text `YYYY-MM-DD HH:mm:ss`, made with `toSqlDateTime(date)` from `server/mobile/time.js`. Compare them as strings. Never use `R.isoDateTime()` (it writes local time).
- Existing modules you will use, do not change their behavior unless a task says so:
  - `server/mobile/devices.js`: `getEnabledDevices(userId)`, `recordPushResult(id, ok)`, `removeDeviceByToken(token)`, `registerDevice({userId, platform, pushToken, deviceName, capabilities})`.
  - `server/mobile/ack.js`: `acknowledge({userId, incidentKey})`, `snooze({userId, incidentKey, minutes})`, `isSilenced(incidentKey, now)`, `parseIncidentKey(key)`.
  - `server/mobile/delivery.js`: `recordDelivery({ result: { notificationId, name, status, error, latencyMs }, monitorId, incidentKey, kind })`.
  - `server/mobile/fcm.js`: `createFcmClient({ serviceAccount, axiosConfig })` with `.send(body)`; errors are `FcmError` with `.code` (`"UNREGISTERED"` for a dead token).
  - `server/mobile/apns.js`: `createApnsClient({ config })` with `.send({ token, headers, body })` and `.close()`; errors are `ApnsError` with `.code` (`"Unregistered"` for a dead token).
  - `server/mobile/push-settings.js`: `loadServiceAccount()`, `loadApnsConfig()` (each resolves to an object or null).
- An incident key is `"<monitorId>@<YYYY-MM-DD HH:mm:ss(.SSS)>"`, for example `"12@2026-12-03 09:14:02.000"`.
- If something in this plan turns out to be impossible or wrong against the real code, stop that task and say so in your report. Do not invent a workaround silently.

## File map

| File | Action | Responsibility |
|---|---|---|
| `server/mobile/push-payload.js` | Rewrite | Classify an alert, build specs, build FCM and APNs messages |
| `server/mobile/push-sender.js` | Create | Deliver one spec to a user's devices through FCM and APNs |
| `db/knex_migrations/2026-12-03-0100-mobile-alarm.js` | Create | Tables `alarm_session`, `alarm_incident`, `alarm_ring` |
| `server/mobile/alarm-engine.js` | Create | Sessions, ring ladder, tick, receipts, state |
| `server/mobile/alarm.js` | Create | The process-wide engine instance, tick starter, socket emitter hook |
| `server/notification-providers/mobile-push.js` | Rewrite | Route each send to the engine or the sender |
| `server/notification.js` | Modify | `configOf` also passes `notificationId` |
| `server/routers/mobile-router.js` | Modify | `receipt`, `alarm`, session-wide acknowledge and snooze |
| `server/server.js` | Modify | Start the tick, emit `alarmState` |
| `test/backend-test/test-mobile-push-payload.js` | Rewrite | |
| `test/backend-test/test-push-sender.js` | Create | |
| `test/backend-test/test-alarm-engine.js` | Create | |
| `test/backend-test/notification-providers/test-mobile-push.js` | Rewrite | |
| `test/backend-test/test-mobile-router.js` | Extend | |
| `test/backend-test/test-notification-send-all.js` | Extend | |

---

### Task 1: Payload version 2 (`server/mobile/push-payload.js`)

**Files:** rewrite `server/mobile/push-payload.js`; rewrite `test/backend-test/test-mobile-push-payload.js`.

Keep these exports exactly as they are today (other files import them): `SEVERITIES`, `resolveKind(heartbeatJSON, meta)`, `incidentKeyOf(kind, monitorId, heartbeatJSON)`. Remove `buildPushPayload`, `buildFcmMessage`, `channelFor`. Replace `CHANNELS` and `buildApnsRequest`. Keep the private `clip()` helper (200 characters).

**Exports to provide:**

```js
const CHANNELS = {
    emergency: "emergency",
    emergencyRepeat: "emergency_repeat",
    alerts: "alerts",
    recoveries: "recoveries",
    notices: "notices",
};

/** "45 s", "4 min", "1 h 18 min", "1 d 2 h". Negative input gives "0 s". */
function formatDuration(seconds) {}

/**
 * @returns {{ kind, severity, type, monitorId, monitorName, incidentKey, cause, downSeconds }}
 * kind: from resolveKind. severity: monitorJSON.severity if it is in SEVERITIES, else "normal".
 * monitorId: monitorJSON?.id ?? meta?.monitorId ?? 0. monitorName: monitorJSON?.name ?? meta?.monitorName ?? "Status Board".
 * incidentKey: incidentKeyOf(kind, monitorId, heartbeatJSON). cause: clip(heartbeatJSON?.msg ?? msg).
 * downSeconds: for kind "up" with both heartbeatJSON.time and heartbeatJSON.lastDownTime, the whole seconds between them, else null.
 *   Parse a time with Date.parse(text.replace(" ", "T") + "Z").
 * type:
 *   kind "test" -> "test"
 *   kind "cert" or "domain" -> "notice"
 *   kind "down": severity critical -> "emergency", normal -> "alert", low -> "notice"
 *   kind "up": severity critical or normal -> "recovery", low -> "notice"
 */
function describeAlert({ msg, monitorJSON, heartbeatJSON, meta = null }) {}

/**
 * Spec for the types alert, recovery, notice and test. Throws Error("Use buildEmergencySpec for emergencies") for type "emergency".
 * options.tag replaces the default tag (used when a recovery must replace an alarm notification).
 */
function buildAlertSpec(desc, options = {}) {}

/** Spec for an emergency ring or a quiet update of an emergency. */
function buildEmergencySpec({ sessionId, stage, state, ring, incidents, startedAt, now }) {}

function presentationFor(spec) {}
function buildAndroidMessage(device, spec, form = "data") {}
function buildApnsRequest(device, spec, bundleId) {}
```

**The spec object** (what both builders return, and what the message builders take):

```js
{
    type,      // "emergency" | "alert" | "recovery" | "notice" | "test"
    ring,      // boolean: true plays a sound
    stage,     // integer, 1 for everything except emergency repeats
    state,     // emergencies only: "ringing" | "acknowledged" | "snoozed" | "gave_up"
    tag,       // replace key
    title,
    message,
    payload,   // the version 2 object the app reads, see below
}
```

**`buildAlertSpec` rules:**

| type | title | message | default tag | ring | payload |
|---|---|---|---|---|---|
| alert | `` `${monitorName} is down` `` | `cause`, or `"Not responding"` when cause is empty | `incidentKey` | true | `{ v: 2, type: "alert", ring: true, incidentKey, monitorId }` |
| recovery | `` `${monitorName} is back up` `` | `` `Down for ${formatDuration(downSeconds)}.` ``, or `"Back to normal."` when `downSeconds` is null | `incidentKey` | true | `{ v: 2, type: "recovery", ring: true, incidentKey, monitorId }` |
| notice, kind down | `` `${monitorName} is down` `` | `cause` | `incidentKey` | false | `{ v: 2, type: "notice", ring: false, incidentKey, monitorId }` |
| notice, kind up | `` `${monitorName} is back up` `` | `cause` | `incidentKey` | false | same shape |
| notice, kind cert | `` `Certificate notice: ${monitorName}` `` | `cause` | `` `notice-cert-${monitorId}` `` | false | same shape, `incidentKey: ""` |
| notice, kind domain | `"Domain notice"` | `cause` | `` `notice-domain-${monitorId}` `` | false | same shape, `incidentKey: ""` |
| test | `"Test alert"` | `"This is how an emergency sounds on this phone."` | `"test"` | true | `{ v: 2, type: "test", ring: true }` |

All have `stage: 1`.

**`buildEmergencySpec` rules.** `incidents` is an array of `{ incidentKey, monitorId, monitorName, cause }`, at least one. `startedAt` and `now` are milliseconds.

- `tag`: `` `alarm-${sessionId}` ``. `type`: `"emergency"`.
- `title`: one incident: `` `${monitorName} is down` ``. Several: `` `${count} critical monitors down` ``.
- `message`:
  - `state === "acknowledged"`: `"Acknowledged. Still down."`
  - `state === "snoozed"`: `"Snoozed. Still down."`
  - `state === "gave_up"`: `"Not acknowledged for 30 min. Ringing stopped."`
  - `state === "ringing"` and `ring` and `stage >= 2`: `` `Still down after ${formatDuration((now - startedAt) / 1000)}. Not acknowledged.` ``
  - otherwise (`ringing`, stage 1 or a quiet update): one incident: its `cause`, or `"Not responding"` when empty. Several: the first five monitor names joined with `", "`, plus `` ` and ${count - 5} more` `` when there are more than five.
- `payload`: `{ v: 2, type: "emergency", ring, sessionId, stage, state, count, incidents: [first five as { key, monitorId, name }] }`.

**`presentationFor(spec)`** returns `{ channel, level, soundFile, volume }`:

| spec | channel | level | soundFile | volume |
|---|---|---|---|---|
| type emergency or test, `ring`, stage 1 | `emergency` | `"emergency"` | `"emergency_soft.wav"` | 0.4 |
| same, stage 2 | `emergency_repeat` | `"emergency"` | `"emergency_firm.wav"` | 0.7 |
| same, stage 3 or more | `emergency_repeat` | `"emergency"` | `"emergency_full.wav"` | 1.0 |
| type emergency, not `ring` | `notices` | `"passive"` | `null` | `null` |
| alert | `alerts` | `"active"` | `"alert.wav"` | `null` |
| recovery | `recoveries` | `"active"` | `"recovery.wav"` | `null` |
| notice | `notices` | `"passive"` | `null` | `null` |

**`buildAndroidMessage(device, spec, form)`.** Throws `Error("FCM is used for Android only, iPhones are sent through APNs")` when `device.platform !== "android"`. Every `data` value must be a string.

- `form === "data"` (the app shows it, which allows buttons):
  ```js
  {
      message: {
          token: device.push_token,
          android: { priority },   // "NORMAL" when spec.type === "notice", otherwise "HIGH"
          data: {
              title: spec.title,
              message: spec.message,
              channelId: presentation.channel,
              tag: spec.tag,
              body: JSON.stringify(spec.payload),
              // only when spec.type === "emergency" && spec.state === "ringing":
              categoryId: "emergency",
              sticky: "true",
          },
      },
  }
  ```
  There must be no `notification` key anywhere in the data form.
- `form === "system"` (Google's service shows it, no buttons):
  ```js
  {
      message: {
          token: device.push_token,
          data: { body: JSON.stringify(spec.payload) },
          android: {
              priority: "HIGH",
              notification: { title: spec.title, body: spec.message, channel_id: presentation.channel, tag: spec.tag },
          },
      },
  }
  ```

**`buildApnsRequest(device, spec, bundleId)`** returns `{ headers, body }`:

- `criticalAllowed = device.capabilities?.criticalAlerts === true`.
- `aps.alert = { title: spec.title, body: spec.message }`, `aps["thread-id"] = spec.tag`.
- `aps["interruption-level"]`: presentation level `"emergency"` gives `"critical"` when `criticalAllowed`, else `"time-sensitive"`. Levels `"active"` and `"passive"` pass through.
- `aps.sound`: critical: `{ critical: 1, name: "emergency_full.wav", volume: presentation.volume }`. Time-sensitive and active: `presentation.soundFile` (a string). Passive: no `sound` key.
- `aps.category = "emergency"` only when `spec.type === "emergency" && spec.state === "ringing"`.
- `headers`: `"apns-topic": bundleId`, `"apns-push-type": "alert"`, `"apns-priority"`: `"5"` for passive, else `"10"`, and `"apns-collapse-id": spec.tag` only when `Buffer.byteLength(spec.tag) <= 64`.
- `body`: `{ aps, body: spec.payload }`. The key is literally `body`: the Expo library on iPhone reads the app data from there.

- [ ] **Step 1: Write the tests.** Replace `test/backend-test/test-mobile-push-payload.js` with tests for every rule above. Required cases:
  - `formatDuration`: 0, 45, 60, 260, 3600, 4680, 93600, 259200, and a negative number.
  - `describeAlert`: type for each of the nine (kind, severity) combinations in the list; severity defaults to normal; monitor read from `meta` when `monitorJSON` is null; `downSeconds` 1020 for `time: "2026-12-03 09:31:02.000"` and `lastDownTime: "2026-12-03 09:14:02.000"`; `cause` is cut to 200 characters; `incidentKey` uses `downSince` for a down beat.
  - `buildAlertSpec`: one test per row of its table (title, message, tag, ring, payload); recovery with `options.tag: "alarm-7"` uses that tag; throws for an emergency.
  - `buildEmergencySpec`: single incident stage 1; three incidents (title and joined names); seven incidents (`"... and 2 more"`, payload holds five); stage 2 message with `startedAt` 180 seconds before `now` reads `"Still down after 3 min. Not acknowledged."`; each of the three non-ringing states; a quiet update (`ring: false`, state ringing) uses the stage 1 text.
  - `presentationFor`: every row of its table.
  - `buildAndroidMessage`: data form for a ringing emergency (no `notification` key, `categoryId`, `sticky`, `channelId: "emergency"`, `tag`, parsed `body` equals the payload, all data values are strings, priority HIGH); data form for an acknowledged update has no `categoryId` or `sticky` and `channelId: "notices"`; notice has priority NORMAL; system form shape; throws for an iPhone.
  - `buildApnsRequest`: critical with entitlement at stage 1 (volume 0.4), stage 2 (0.7), stage 3 (1.0); without entitlement time-sensitive with `emergency_soft.wav`, `emergency_firm.wav`, `emergency_full.wav` by stage; `category` only while ringing; alert and recovery sounds; a quiet update is passive with no sound and priority `"5"`; `body.body` equals the payload; collapse id present for a short tag and absent for a 70 character tag.
- [ ] **Step 2: Run and see them fail.** `TEST_BACKEND=1 node --import=tsx --test --test-concurrency=1 test/backend-test/test-mobile-push-payload.js`. Expected: failures such as `describeAlert is not a function`.
- [ ] **Step 3: Implement** `server/mobile/push-payload.js` to the rules above.
- [ ] **Step 4: Run the same command.** Expected: all pass.
- [ ] **Step 5: Lint** both files.

Note: after this task `server/notification-providers/mobile-push.js` no longer loads (it imports removed names). That is expected until Task 4. Do not run its tests before then.

---

### Task 2: Push sender (`server/mobile/push-sender.js`)

**Files:** create `server/mobile/push-sender.js`, create `test/backend-test/test-push-sender.js`.

This is the per-device delivery code that lives in `MobilePush.send` today, moved out so the alarm engine can use it too. Read the current `server/notification-providers/mobile-push.js` first: reuse its client caching and dead-token handling.

```js
/**
 * @param {object} deps
 * @param {() => Promise<?object>} deps.loadServiceAccount  default: push-settings.loadServiceAccount
 * @param {() => Promise<?object>} deps.loadApnsConfig      default: push-settings.loadApnsConfig
 * @param {(account: object) => {send: Function}} deps.createFcm   default: cached createFcmClient, keyed like today
 * @param {(config: object) => {send: Function, close: Function}} deps.createApns  default: cached createApnsClient, keyed like today
 * @returns {{ send: Function }}
 */
function createPushSender(deps = {}) {}

/** The shared instance used by the provider and the engine. Created on first use. */
function getDefaultPushSender() {}
```

The default FCM client must keep using the notification proxy: build the axios config with `new (require("../notification-providers/notification-provider"))().getAxiosConfigWithProxy({})`.

`sender.send(userId, spec, options)` where `options.androidForm` is `"data"` (default) or `"system"`, and `options.deviceIds` is null (default, all enabled devices) or an array of device ids to restrict to:

1. Load both credentials. If both are null, throw `Error("Phone push is not configured. Add a Firebase service account (Android) or an APNs key (iPhone) in the mobile app settings.")`.
2. `devices = await getEnabledDevices(userId)`, filtered by `deviceIds` when given. If none, throw `Error("No phone is registered. Sign in on the mobile app to register one.")`.
3. Send to all devices at once (`Promise.allSettled`). iPhone: `buildApnsRequest(device, spec, apns.bundleId)` then `apnsClient.send({ token, headers, body })`; with no APNs config that device fails with `Error("iPhone push is not set up on the server. Add an APNs key in the mobile app settings.")`. Android: `fcm.send(buildAndroidMessage(device, spec, androidForm))`; with no Firebase account it fails with `Error("Android push is not set up on the server. Add a Firebase service account in the mobile app settings.")`.
4. For each success call `recordPushResult(device.id, true)`. For a failure whose `code` is `"UNREGISTERED"` or `"Unregistered"` call `removeDeviceByToken(device.push_token)`.
5. Return `{ total, delivered, firstError, results }` where `firstError` is the message of the first failure or null, and `results` is `[{ deviceId, platform, ok, error }]` in device order (`error` is a message or null). It does not throw for per-device failures.

- [ ] **Step 1: Write the tests** in `test/backend-test/test-push-sender.js` (database pattern from the ground rules; register devices with `registerDevice`; use fake FCM and APNs clients that record what they receive and can be told to throw per token). Cases:
  - sends an Android phone through FCM and an iPhone through APNs in one call, and returns `{ total: 2, delivered: 2, firstError: null }` with two results;
  - only the given user's devices receive anything;
  - `androidForm: "system"` produces a message with `android.notification`, the default produces none;
  - `deviceIds` restricts delivery to those devices;
  - a dead FCM token (`FcmError` code `UNREGISTERED`) and a dead APNs token (`ApnsError` code `Unregistered`) are deleted from `mobile_device`, another failure code is kept;
  - `last_push_ok_at` is set after a success;
  - an iPhone with no APNs config fails while the Android phone still succeeds (`delivered: 1`, `firstError` mentions APNs);
  - throws the "not configured" error when both credentials are missing;
  - throws the "No phone is registered" error for a user without devices.
- [ ] **Step 2: Run and see it fail** (`Cannot find module '../../server/mobile/push-sender'`).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, all pass.**
- [ ] **Step 5: Lint** both files.

---

### Task 3: Alarm tables and engine

**Files:** create `db/knex_migrations/2026-12-03-0100-mobile-alarm.js`, `server/mobile/alarm-engine.js`, `server/mobile/alarm.js`, `test/backend-test/test-alarm-engine.js`.

**Migration.** Use knex schema methods only (the project supports SQLite and MariaDB). Model it on `db/knex_migrations/2026-12-03-0000-mobile-app.js`. `down` drops the three tables in reverse order.

| Table | Columns |
|---|---|
| `alarm_session` | `id` increments; `user_id` string(255) not null, references `better_auth_user.id`, on delete CASCADE, on update CASCADE; `notification_id` integer unsigned nullable, references `notification.id`, on delete SET NULL, on update CASCADE; `started_at` datetime not null; `stage` integer not null default 1; `next_ring_at` datetime nullable; `ended_at` datetime nullable; `end_reason` string(20) nullable; index on (`ended_at`, `next_ring_at`) |
| `alarm_incident` | `id` increments; `user_id` string(255) not null, same reference as above; `monitor_id` integer unsigned not null, references `monitor.id`, CASCADE both; `incident_key` string(255) not null unique; `monitor_name` string(255) not null; `cause` text; `opened_at` datetime not null; `resolved_at` datetime nullable; `muted_at` datetime nullable; index on `user_id` |
| `alarm_ring` | `id` increments; `session_id` integer unsigned not null, references `alarm_session.id`, CASCADE both; `device_id` integer unsigned not null, references `mobile_device.id`, CASCADE both; `stage` integer not null; `form` string(10) not null; `sent_at` datetime not null; `received_at` datetime nullable; `fallback_at` datetime nullable; index on (`session_id`, `stage`) |

**Engine.** `server/mobile/alarm-engine.js` exports `createAlarmEngine` and the constants.

```js
const RING_DELAYS_SECONDS = [60, 120];   // wait after ring 1, wait after ring 2
const REPEAT_SECONDS = 180;              // wait after ring 3 and every later ring
const GIVE_UP_SECONDS = 30 * 60;
const RECEIPT_TIMEOUT_SECONDS = 20;

/**
 * @param {object} deps
 * @param {{send: Function}} deps.sender          a push sender (Task 2)
 * @param {() => number} deps.now                 clock in milliseconds, default Date.now
 * @param {(userId: string, state: object) => void} deps.emitState   default: does nothing
 * @param {(row: object) => Promise<void>} deps.recordDelivery       default: does nothing
 */
function createAlarmEngine({ sender, now = Date.now, emitState = () => {}, recordDelivery = async () => {} }) {}
```

Definitions used below (`nowSql = toSqlDateTime(new Date(now()))`):

- **Open incident:** an `alarm_incident` row of the user with `resolved_at` null.
- **Active member:** an open incident with `muted_at` null that is not silenced. Silenced means its `incident_ack` row (joined on `incident_key`) has `acked_at` set, or `snoozed_until > nowSql`. Query:
  ```js
  R.knex("alarm_incident as i")
      .leftJoin("incident_ack as a", "a.incident_key", "i.incident_key")
      .where("i.user_id", userId)
      .whereNull("i.resolved_at")
      .whereNull("i.muted_at")
      .whereNull("a.acked_at")
      .where((q) => q.whereNull("a.snoozed_until").orWhere("a.snoozed_until", "<=", nowSql))
      .orderBy("i.id")
      .select("i.*");
  ```
- **Active session:** the `alarm_session` row of the user with `ended_at` null (at most one).
- **Per-user lock:** every public method that changes state for a user runs inside a per-user promise chain (a `Map` from user id to the tail promise), so two critical monitors failing in the same instant cannot create two sessions.
- **emit(userId):** `emitState(userId, await getState(userId))`.

Private helpers:

- `ring(session, members, stage)`: build `buildEmergencySpec({ sessionId: session.id, stage, state: "ringing", ring: true, incidents: members as { incidentKey: incident_key, monitorId: monitor_id, monitorName: monitor_name, cause }, startedAt: Date.parse(session.started_at.replace(" ", "T") + "Z"), now: now() })`. Call `sender.send(session.user_id, spec)`. If it throws, use `{ total: 0, delivered: 0, firstError: error.message, results: [] }`. For every result with `ok`, insert an `alarm_ring` row (`form`: `"apns"` for an iPhone, `"data"` for Android; `sent_at: nowSql`). Update the session: `stage`, and `next_ring_at` = now plus `RING_DELAYS_SECONDS[stage - 1] ?? REPEAT_SECONDS` seconds. Return the send result.
- `quietUpdate(session, state)`: take all open incidents of the user (not only active members). If there are none, do nothing. Build the spec with `ring: false`, `stage: session.stage`, that `state`, and send it. Swallow and log any error (`log.error("alarm", ...)` from `../../src/util`).
- `endSession(session, reason)`: set `ended_at: nowSql`, `end_reason: reason`, `next_ring_at: null`.

Public methods:

1. **`open({ userId, notificationId, monitorId, monitorName, incidentKey, cause })`** returns `{ status, delivery }`:
   - A row with that `incident_key` exists: return `{ status: "known" }`. No send.
   - Insert the incident (`opened_at: nowSql`).
   - `await isSilenced(incidentKey, new Date(now()))` is true: return `{ status: "silenced" }`.
   - There is an active session: `quietUpdate(session, "ringing")`, emit, return `{ status: "joined" }`.
   - Otherwise insert a session (`user_id`, `notification_id: notificationId ?? null`, `started_at: nowSql`, `stage: 1`), then `delivery = await ring(session, activeMembers, 1)`, emit, return `{ status: "rang", delivery }`.
2. **`resolve(incidentKey)`** returns `{ wasAlarm, replaceTag }`:
   - No row: `{ wasAlarm: false, replaceTag: null }`.
   - Set `resolved_at: nowSql` if it is null.
   - If the user now has no open incidents: take the user's newest session (highest id). `replaceTag` is `` `alarm-${id}` `` (null if the user never had a session). If that session is still active, `endSession(session, "recovered")`.
   - Otherwise, if there is an active session: when there are no active members left, `endSession(session, "acknowledged")`; when there are, `quietUpdate(session, "ringing")`. `replaceTag` is null.
   - Emit. Return `{ wasAlarm: true, replaceTag }`.
3. **`onSilenced(userId)`** (call after an acknowledge or snooze was stored):
   - With an active session: if there are no active members, the reason is `"snoozed"` when any open incident has `snoozed_until > nowSql` and no `acked_at`, else `"acknowledged"`; `endSession`, then `quietUpdate(session, reason)`. If members remain, `quietUpdate(session, "ringing")`.
   - Emit in every case.
4. **`tick()`** never throws: wrap each of the three parts in its own try/catch that logs. Ignore a call while a previous tick is still running.
   - **Due rings.** For every session with `ended_at` null and `next_ring_at <= nowSql`: no active members: `endSession(session, "acknowledged")`. Else if `now() - startedAtMs >= GIVE_UP_SECONDS * 1000`: set `muted_at: nowSql` on the active members, `endSession(session, "gave_up")`, `quietUpdate(session, "gave_up")`. Else `ring(session, members, session.stage + 1)`, and when `session.notification_id` is not null call `recordDelivery` once per member: `{ result: { notificationId: session.notification_id, name: "Phone push", status: delivery.delivered > 0 ? "ok" : "error", error: delivery.firstError, latencyMs: 0 }, monitorId: member.monitor_id, incidentKey: member.incident_key, kind: "down" }`. Emit for that user.
   - **Fallbacks.** For every `alarm_ring` row with `form = "data"`, `received_at` null, `fallback_at` null and `sent_at <= toSqlDateTime(new Date(now() - RECEIPT_TIMEOUT_SECONDS * 1000))`, whose session is still active and whose `stage` equals the session's `stage`: build the same ringing spec for the session's current members and call `sender.send(userId, spec, { androidForm: "system", deviceIds: [ring.device_id] })`, swallowing errors. Set `fallback_at: nowSql` whether or not the send worked. Skip (but still set `fallback_at`) when there are no active members.
   - **Wake-ups.** Find users that have at least one active member (the same query without the user filter, selecting distinct `i.user_id`) and no active session. For each, start a session as in `open` (reuse the `notification_id` of that user's newest earlier session, or null) and ring stage 1. This is what restarts the alarm when a snooze ends.
5. **`receipt({ userId, deviceId, sessionId, stage })`** returns a boolean. The device must belong to the user (`mobile_device` row with that `id` and `user_id`), else return false. Set `received_at: nowSql` on the `alarm_ring` rows with that session, device and stage where `received_at` is null. Return true when at least one row changed.
6. **`activeIncidentKeys(userId)`** returns the `incident_key` of each active member.
7. **`getState(userId)`** returns:
   ```js
   {
       session: null,   // or { id, stage, startedAt, nextRingAt } for the active session (the stored strings)
       incidents: [     // every open incident of the user, oldest first
           { incidentKey, monitorId, monitorName, cause, openedAt, ackedAt, snoozedUntil, ringing },
       ],
   }
   ```
   `ackedAt` and `snoozedUntil` come from `incident_ack` (null when absent). `ringing` is true when the incident is an active member and there is an active session.

**`server/mobile/alarm.js`:**

```js
let engine = null;
let emitter = () => {};

/** @returns the process-wide engine, created on first use with the default sender and recordDelivery from ./delivery */
function getAlarmEngine() {}

/** @param {(userId: string, state: object) => void} fn Called on every alarm state change */
function setAlarmEmitter(fn) { emitter = fn; }

/** Starts the tick. The timer is unref'd so it never keeps the process alive. @returns the timer */
function startAlarmTick(intervalMs = 5000) {}

module.exports = { getAlarmEngine, setAlarmEmitter, startAlarmTick };
```

The engine's `emitState` must call the current `emitter` at call time (`(userId, state) => emitter(userId, state)`), so `setAlarmEmitter` works after the engine was created.

- [ ] **Step 1: Write the tests** in `test/backend-test/test-alarm-engine.js`. Use a fake clock (`let clock = Date.parse("2026-12-03T09:00:00Z"); const now = () => clock;` and advance it by adding milliseconds) and a fake sender that records `{ userId, spec, options }` and returns `{ total: 1, delivered: 1, firstError: null, results: [{ deviceId, platform: "android", ok: true, error: null }] }` for a real registered device id (register one Android device per user with `registerDevice`). Write acknowledgements with the real `acknowledge` and `snooze` from `server/mobile/ack.js` (note: `snooze` uses the real clock, so for "snooze ended" tests update `incident_ack.snoozed_until` directly with knex to a time before the fake clock). Use a fresh user and monitor per test, or clear the three alarm tables and `incident_ack` in a `beforeEach`. Cases:
  - `open` on the first critical incident creates a session at stage 1, sends one ringing spec with tag `alarm-<id>`, stores an `alarm_ring` row with form `data`, and returns `status: "rang"` with the delivery;
  - `open` with the same incident key again returns `known` and sends nothing;
  - a second incident while the session rings returns `joined` and sends a quiet update (`ring: false`, title `"2 critical monitors down"`), with no new session;
  - two `open` calls for different incidents started together (`Promise.all`) create exactly one session;
  - `open` returns `silenced` and sends nothing when the incident was acknowledged beforehand;
  - `tick` before 60 seconds sends nothing; at 60 seconds it sends stage 2; 120 seconds later stage 3; 180 seconds later stage 4;
  - a ring from the tick calls `recordDelivery` once per member with the session's notification id, and not at all when the session has no notification id;
  - after `acknowledge` plus `onSilenced` the session ends with reason `acknowledged`, a quiet update with state `acknowledged` is sent, and later ticks send nothing;
  - after `snooze` plus `onSilenced` the session ends with reason `snoozed`; once the snooze is in the past, `tick` starts a new session and rings stage 1;
  - `resolve` of the only incident ends the session with reason `recovered` and returns `replaceTag: "alarm-<id>"`;
  - `resolve` of one of two incidents keeps the session, sends a quiet update, and returns `replaceTag: null`;
  - `resolve` of an unknown key returns `{ wasAlarm: false, replaceTag: null }`;
  - `resolve` of the last incident after the session was acknowledged still returns that session's tag;
  - after 30 minutes without acknowledgement `tick` ends the session with reason `gave_up`, sends a quiet update with state `gave_up`, and no new session starts on later ticks;
  - a ring that is not confirmed within 20 seconds is resent once with `androidForm: "system"` and `deviceIds` set to that device, and never again;
  - `receipt` marks the ring received (so no fallback is sent), returns false for another user's device, and false for an unknown stage;
  - `getState` returns the session and incidents with `ringing: true`, then `ringing: false` and an `ackedAt` after acknowledgement, and `{ session: null, incidents: [] }` after recovery;
  - `emitState` is called with the user id and the state after `open`, `onSilenced` and `resolve`;
  - a sender that throws on `send` does not make `open` throw: the result is `status: "rang"` with `delivery.delivered === 0` and `delivery.firstError` set;
  - `tick` does not throw when the sender throws.
- [ ] **Step 2: Run and see it fail** (`Cannot find module '../../server/mobile/alarm-engine'`).
- [ ] **Step 3: Implement** the migration, the engine and `alarm.js`.
- [ ] **Step 4: Run** `test/backend-test/test-alarm-engine.js`. All pass.
- [ ] **Step 5: Run** `test/backend-test/test-migration.js`. The SQLite case must pass. The MariaDB and MySQL cases need Docker and fail with "Could not find a working container runtime strategy": that is expected here, do not try to fix it and do not start Docker.
- [ ] **Step 6: Lint** the four files.

---

### Task 4: Route the provider through the engine and the sender

**Files:** rewrite `server/notification-providers/mobile-push.js`, rewrite `test/backend-test/notification-providers/test-mobile-push.js`, modify `server/notification.js`, extend `test/backend-test/test-notification-send-all.js`.

**`server/notification.js`:** change `configOf` to return `{ ...JSON.parse(row.config), userId: row.user_id, notificationId: row.id }` and update its JSDoc.

**`MobilePush`:**

```js
class MobilePush extends NotificationProvider {
    name = "MobilePush";

    /**
     * @param {object} deps Replaceable in tests
     * @param {{send: Function}} deps.sender          default: getDefaultPushSender()
     * @param {object} deps.engine                    default: getAlarmEngine()
     * @param {(incidentKey: string) => Promise<boolean>} deps.isSilenced   default: ack.isSilenced
     */
    constructor({ sender, engine, isSilenced } = {}) {}

    async send(notification, msg, monitorJSON = null, heartbeatJSON = null, meta = null) {}
}
```

Resolve the defaults lazily inside `send` (not in the constructor), because the provider is constructed at server start before the database is ready.

`send` logic:

1. No `notification.userId`: throw `Error("This Phone push channel has no owner. Delete it and register the phone again.")`.
2. `desc = describeAlert({ msg, monitorJSON, heartbeatJSON, meta })`.
3. `desc.type === "emergency"`: call `engine.open({ userId: notification.userId, notificationId: notification.notificationId ?? null, monitorId: desc.monitorId, monitorName: desc.monitorName, incidentKey: desc.incidentKey, cause: desc.cause })` and map the status:
   - `known`: return `"Already alarming for this outage"`.
   - `silenced`: return `"Skipped, outage acknowledged or snoozed"`.
   - `joined`: return `"Added to the active alarm"`.
   - `rang`: go to step 6 with `delivery`.
4. `desc.kind === "down"` and `desc.incidentKey` and `await isSilenced(desc.incidentKey)`: return `"Skipped, outage acknowledged or snoozed"`.
5. Everything else: `options = {}`; when `desc.kind === "up"`, `const { replaceTag } = await engine.resolve(desc.incidentKey)` and set `options.tag = replaceTag` when it is not null. Then `delivery = await sender.send(notification.userId, buildAlertSpec(desc, options))` (an error thrown by the sender propagates).
6. Summarise: with `noun = delivery.total === 1 ? "device" : "devices"`: if `delivery.delivered === 0`, throw `Error(delivery.total === 0 ? delivery.firstError : `Push failed for all ${delivery.total} ${noun}: ${delivery.firstError ?? "unknown error"}`)`. Otherwise return `` `Sent to ${delivery.delivered} of ${delivery.total} ${noun}` ``.

- [ ] **Step 1: Write the tests.** Replace `test/backend-test/notification-providers/test-mobile-push.js`. No database is needed: inject a fake sender (records `{ userId, spec }`, returns a configurable delivery), a fake engine (records calls, `open` returns a configurable result, `resolve` returns a configurable `{ wasAlarm, replaceTag }`) and a fake `isSilenced`. Use `DOWN = 0`, `UP = 1`. Cases:
  - a critical down goes to `engine.open` with the user id, notification id, monitor id, monitor name, incident key and cause, and the sender is not called directly;
  - the four `open` statuses map to the four results in step 3, including `"Sent to 2 of 2 devices"` for `rang` with `{ total: 2, delivered: 2 }`;
  - `rang` with `{ total: 2, delivered: 0, firstError: "try later" }` throws a message matching `/all 2 devices.*try later/`;
  - `rang` with `{ total: 0, delivered: 0, firstError: "Phone push is not configured..." }` throws that message;
  - a normal down sends an `alert` spec through the sender and returns `"Sent to 1 of 1 device"`;
  - a normal down that is silenced is skipped and the sender is not called;
  - an up calls `engine.resolve` with the incident key and sends a `recovery` spec; with `replaceTag: "alarm-7"` the spec's tag is `"alarm-7"`, with null it is the incident key;
  - a certificate notice (`meta: { kind: "cert", monitorId: 3, monitorName: "Shop" }`) sends a `notice` spec and does not touch the engine;
  - a test (`meta: { kind: "test" }`) sends a `test` spec;
  - a missing `userId` throws the "no owner" error;
  - an error thrown by the sender propagates.
  In `test/backend-test/test-notification-send-all.js`, add to the first test: `assert.strictEqual(calls[0].config.notificationId, rows[0].id);`.
- [ ] **Step 2: Run both files, see the new cases fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `test/backend-test/notification-providers/test-mobile-push.js test/backend-test/test-notification-send-all.js`. All pass.
- [ ] **Step 5: Lint** the touched files.

---

### Task 5: Routes, socket event and wiring

**Files:** modify `server/routers/mobile-router.js`, `server/server.js`; extend `test/backend-test/test-mobile-router.js`.

**Router.** `createMobileRouter({ onChannelsChanged, engine })`: `engine` defaults to `getAlarmEngine()`, resolved lazily on first use inside a route (not when the router is created). Changes:

- `POST /api/mobile/ack`: body is `{ incidentKey }` or `{ sessionId }`.
  - With `incidentKey`: as today (`acknowledge`), then `await engine.onSilenced(req.userId)`. Response unchanged: `{ ok: true, state }`.
  - With `sessionId` (must be a positive integer, else 400 `"sessionId must be a number"`): `keys = await engine.activeIncidentKeys(req.userId)`; acknowledge each; `onSilenced`; respond `{ ok: true, acknowledged: keys.length }`.
- `POST /api/mobile/snooze`: same two forms, `minutes` required in both. Session form responds `{ ok: true, snoozed: keys.length }`.
- `POST /api/mobile/receipt`: body `{ deviceId, sessionId, stage }`, all positive integers (else 400 `"deviceId, sessionId and stage must be numbers"`). Responds `{ ok: true, recorded: await engine.receipt({ userId: req.userId, deviceId, sessionId, stage }) }`.
- `GET /api/mobile/alarm`: responds `{ ok: true, ...(await engine.getState(req.userId)) }`.

Errors keep using `generalErrorResponse` (status 400 with `{ ok: false, msg }`).

**`server/server.js`:**

- Import: `const { getAlarmEngine, setAlarmEmitter, startAlarmTick } = require("./mobile/alarm");` next to the other mobile requires.
- Directly after the line `app.use(createMobileRouter({ onChannelsChanged: ... }));` add:
  ```js
  // Tell the signed-in apps and browsers when an alarm starts, changes or stops, and keep the ring ladder running
  setAlarmEmitter((userId, state) => io.to(userId).emit("alarmState", state));
  startAlarmTick();
  ```
  Check that `io` is in scope there (it is used as `io.to(...)` elsewhere in this file); if it is not, use the same accessor the neighbouring code uses.
- In `afterLogin(socket, user)`, add to the `Promise.allSettled([...])` list: `getAlarmEngine().getState(user.id).then((state) => socket.emit("alarmState", state)),`.

- [ ] **Step 1: Write the tests.** In `test/backend-test/test-mobile-router.js`, create the engine for the router with a fake sender (`createAlarmEngine({ sender: fakeSender })`, the fake returns one successful Android result for a device registered for the user) and pass it as `engine`. Keep every existing test passing. Add:
  - `GET /api/mobile/alarm` returns `{ session: null, incidents: [] }` when nothing is open;
  - after `engine.open(...)` for the caller's critical incident, `GET /api/mobile/alarm` returns the session and one incident with `ringing: true`, and another user gets an empty state;
  - `POST /api/mobile/receipt` with the registered device, session and stage answers `recorded: true`, and `recorded: false` when repeated;
  - `POST /api/mobile/receipt` with a missing field answers 400;
  - `POST /api/mobile/ack` with `{ sessionId }` answers `acknowledged: 1`, after which `GET /api/mobile/alarm` shows `session: null` and the incident with an `ackedAt`;
  - `POST /api/mobile/ack` with `{ incidentKey }` for an alarming incident also ends the session;
  - `POST /api/mobile/snooze` with `{ sessionId, minutes: 60 }` answers `snoozed: 1`;
  - the new routes answer 401 without a token.
- [ ] **Step 2: Run and see the new cases fail.**
- [ ] **Step 3: Implement** the router changes and the `server.js` wiring.
- [ ] **Step 4: Run** `test/backend-test/test-mobile-router.js`. All pass.
- [ ] **Step 5: Lint** `server/routers/mobile-router.js server/server.js test/backend-test/test-mobile-router.js`.
- [ ] **Step 6: Check that the server module graph loads:** `node --import=tsx -e "require('./server/notification'); require('./server/mobile/alarm'); require('./server/routers/mobile-router'); console.log('loads')"`. Expected output: `loads`.

---

### Task 6: Final verification

- [ ] Run these files together, one worker, and confirm zero failures:
  ```bash
  TEST_BACKEND=1 node --import=tsx --test --test-concurrency=1 \
    test/backend-test/test-mobile-push-payload.js test/backend-test/test-push-sender.js \
    test/backend-test/test-alarm-engine.js test/backend-test/notification-providers/test-mobile-push.js \
    test/backend-test/test-notification-send-all.js test/backend-test/test-mobile-router.js \
    test/backend-test/test-mobile-ack.js test/backend-test/test-mobile-devices.js \
    test/backend-test/test-mobile-incidents.js test/backend-test/test-mobile-push-settings.js \
    test/backend-test/test-mobile-socket-handler.js test/backend-test/test-fcm-client.js \
    test/backend-test/test-apns-client.js test/backend-test/test-notification-dispatch.js \
    test/backend-test/test-monitor-severity.js
  ```
- [ ] Lint every file you created or changed in one `npx eslint --ext .js ...` call. Zero errors and zero warnings.
- [ ] Confirm no test data was left behind: `ls data | grep "^test-"` prints nothing.
- [ ] `grep -rnP "[\x{2013}\x{2014}]" server/mobile server/notification-providers/mobile-push.js server/routers/mobile-router.js db/knex_migrations/2026-12-03-0100-mobile-alarm.js` prints nothing.

## Report back

End with a short report: which tasks are done, the final test totals (pass and fail counts copied from the output), anything you could not do or changed from the plan and why, and any place where the plan was wrong about the existing code. Do not claim a check passed unless you ran it and saw it pass.
