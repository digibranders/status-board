# Web acknowledge and "last emergency reached this phone": Implementation Plan

> **For agentic workers:** Implement task by task, in order. Steps use checkbox (`- [ ]`) syntax. Read `docs/superpowers/plans/2026-12-03-mobile-v1-ground-rules.md` first; it binds this plan. Server logic is test-driven: write the tests, see them fail, then implement.

**Goal:** (1) Let the web dashboard acknowledge an open incident of a critical monitor, with the same `incident_ack` rows and the same effect on phones as the phone's own Acknowledge. (2) Show "Last emergency reached this phone" on the app's Alerts tab, from the receipts the server already stores.

**Architecture:** One new socket event `acknowledgeIncident` in `server/socket-handlers/mobile-socket-handler.js` calls the existing `acknowledge()` and then `getAlarmEngine().onSilenced(userId)`. The web client already receives nothing about alarms, so it learns the open critical incidents from the existing `alarmState` socket event (which the server sends to every socket of the user on login and on every change) and shows a button where one is unacknowledged. For the readiness row, `listDevices` gains one computed field, `last_emergency_received_at`, taken from `alarm_ring.received_at`. `alarm-engine.js` is not touched.

**Tech stack:** Node CommonJS, knex through `redbean-node`, `node:test`; Vue 3 web app; Expo app in TypeScript.

**Decisions already made (do not reopen):**
- Snooze is not added to the web in this plan. The brief asks for acknowledge. Say in your report that web snooze was skipped on purpose.
- iPhones never post receipts (only the Android background task does, see `mobile/src/core/push/task.ts`), so the readiness row is shown on Android only and is never counted in the "N of M ready" figure. A phone that has never had a real emergency shows "Never". A test alert is not a session and leaves no receipt; the row says so in its help text.
- Why the web needs no new read endpoint: `server/server.js` line ~1513 sends `alarmState` to each socket after login and `setAlarmEmitter` (line ~386) sends it to the user's room on every change. Its `incidents` entries carry `incidentKey`, `monitorId`, `ackedAt`, `snoozedUntil`, `ringing`.

---

## File map

| File | Action | Responsibility |
|---|---|---|
| `server/mobile/devices.js` | Modify | `listDevices` adds `last_emergency_received_at` |
| `server/socket-handlers/mobile-socket-handler.js` | Modify | `acknowledgeIncident` event, injectable engine |
| `test/backend-test/test-mobile-devices.js` | Modify | Test for the new field |
| `test/backend-test/test-mobile-socket-handler.js` | Modify | Tests for the new event |
| `src/mixins/socket.js` | Modify | Keep `alarmState` in `$root` |
| `src/pages/Details.vue` | Modify | Acknowledge button on the monitor page |
| `src/pages/Incidents.vue` | Modify | Acknowledge button on an open incident row |
| `src/lang/en.json` | Modify | New strings |
| `mobile/src/core/api/mobileRest.ts` | Modify | `Device` type gains the field |
| `mobile/src/core/push/registered.ts` (+ `registered.test.ts`) | Modify | `lastEmergencyFor` |
| `mobile/src/app/(tabs)/alerts.tsx` | Modify | The row |

---

# Part 1: server (Tasks 1 and 2)

### Task 1: `last_emergency_received_at` on every device

**Files:** Modify `server/mobile/devices.js` (function `listDevices`, line ~127), test `test/backend-test/test-mobile-devices.js`.

Read the migration `db/knex_migrations/2026-12-03-0100-mobile-alarm.js` for the exact `alarm_session` and `alarm_ring` columns (`alarm_ring.form`, `sent_at`, `received_at`, `fallback_at`).

Behavior: `listDevices(userId)` returns the same rows as today (decoded, newest first) and each row also has `last_emergency_received_at`: the greatest non-null `alarm_ring.received_at` of that device, or `null`. It must be one extra query for all devices, not one per device. `getEnabledDevices` is unchanged. The field must not appear on the rows `registerDevice` returns (leave that as is).

- [ ] **Step 1: Write the test** in `test-mobile-devices.js`, following the file's existing pattern and fixtures (its `describe`, `testDb`, user ids). Case: "listDevices() reports when each device last confirmed an emergency ring". Register two devices for one user. Insert, with knex, one `alarm_session` row for that user (`started_at` and `stage` set) and `alarm_ring` rows: device A with `received_at` `"2026-12-03 09:15:00"` and another ring with `received_at` `"2026-12-03 10:40:12"` and one with `received_at` null; device B only a ring with null `received_at`. Expect device A `"2026-12-03 10:40:12"` (the greatest), device B `null`. Also assert a device of another user never receives rows from this user's rings.
- [ ] **Step 2:** run `TEST_BACKEND=1 node --import=tsx --test --test-concurrency=1 test/backend-test/test-mobile-devices.js`. The new test fails (field is undefined).
- [ ] **Step 3: Implement** with `R.knex("alarm_ring as r").join("mobile_device as d", "d.id", "r.device_id").where("d.user_id", userId).whereNotNull("r.received_at").groupBy("r.device_id").select("r.device_id").max({ last: "r.received_at" })`, then merge into the decoded rows as `last_emergency_received_at: map.get(row.id) ?? null`. Update the JSDoc return description.
- [ ] **Step 4:** the same file passes in full. Also run `test-mobile-router.js` and `test-mobile-socket-handler.js` once each (both call `listDevices`); they must still pass. Then `npx eslint --ext .js server/mobile/devices.js test/backend-test/test-mobile-devices.js`.

### Task 2: `acknowledgeIncident` socket event

**Files:** Modify `server/socket-handlers/mobile-socket-handler.js`, test `test/backend-test/test-mobile-socket-handler.js`.

Contract:

```js
// Client: socket.emit("acknowledgeIncident", incidentKey, callback)
// Reply:  { ok: true, state: { incidentKey, ackedAt, ackedBy, snoozedUntil } }
//         { ok: false, msg } for: not logged in, invalid key, monitor not found or not the caller's
```

Rules:
- `mobileSocketHandler(socket, { engine } = {})`. The default is `getAlarmEngine()` from `../mobile/alarm`, looked up when the event first fires (not at module load, so requiring the handler does not create the engine). Update the JSDoc.
- Handler body, using the existing `handle(...)` wrapper (it already runs `checkLogin`): `const state = await acknowledge({ userId: socket.userID, incidentKey }); await engine().onSilenced(socket.userID); return { state };`. Import `acknowledge` from `../mobile/ack`.
- No change to `server/server.js`: it calls `mobileSocketHandler(socket)` and the default engine is the process-wide one.

- [ ] **Step 1: Tests** in `test-mobile-socket-handler.js`. Extend `fakeSocket(user, options)` to pass `options` through to `mobileSocketHandler(socket, options)` and add `acknowledgeIncident` with args `["1@2026-12-03 09:14:02.000"]` to the "every event refuses a socket that is not logged in" list. New tests, each with a fake engine `{ onSilenced: async (userId) => calls.push(userId) }`:
  1. "acknowledgeIncident stores the acknowledgement and tells the engine": insert a monitor owned by `admin-1` with knex (columns as in the server plan's fixtures: `name`, `user_id`, `type: "http"`, `url`), build the key `` `${monitorId}@2026-12-03 09:14:02.000` ``, emit; expect `ok`, `state.ackedBy === "admin-1"`, an `incident_ack` row with `acked_at` set, `calls` equals `["admin-1"]`.
  2. "acknowledgeIncident refuses a monitor that is not the caller's": a monitor owned by `member-1`, emit as `admin-1`; expect `ok: false`, `msg` matches `/Monitor not found/`, no `incident_ack` row for that key, `calls` empty.
  3. "acknowledgeIncident rejects a malformed key": emit `"nope"`; expect `ok: false`, `/Invalid incident key/`, `calls` empty.
- [ ] **Step 2:** run the file; the new tests fail. **Step 3: Implement.** **Step 4:** the file passes in full, then `npx eslint --ext .js server/socket-handlers/mobile-socket-handler.js test/backend-test/test-mobile-socket-handler.js`.

---

# Part 2: web app (Task 3)

### Task 3: Acknowledge buttons on the monitor page and the incidents page

**Files:** Modify `src/mixins/socket.js`, `src/pages/Details.vue`, `src/pages/Incidents.vue`, `src/lang/en.json`.

Read first: how `socket.on("monitorList", ...)` and the `data()` block are written in `src/mixins/socket.js`; `$root.toastRes`, `toastSuccess`, `toastError` there; the `#actions` slot of `PageHeader` in `Details.vue` (it holds the Pause and Resume `AppButton`s); the status `<td>` with the `AppBadge` in `Incidents.vue`. Reuse the same components (`AppButton`) and the file's own style. Do not restyle anything.

- [ ] **Step 1: `socket.js`.** Add `alarmState: { session: null, incidents: [] }` to `data()` and `socket.on("alarmState", (state) => { this.alarmState = state; });` next to the other listeners. If the file resets state on logout, reset this too.
- [ ] **Step 2: `Details.vue`.** Add a computed `unacknowledgedIncident`: the entry of `this.$root.alarmState.incidents` with `monitorId === this.monitor.id` and no `ackedAt`, or `null`. Add a method `acknowledgeIncident()` that emits `"acknowledgeIncident"` with that entry's `incidentKey` and a callback: on `res.ok` call `this.$root.toastSuccess(this.$t("Incident acknowledged"))`, otherwise `this.$root.toastError(res.msg)`. No local state change: the server's `alarmState` event updates the button away. In the `#actions` slot, before the Pause button, add `<AppButton v-if="unacknowledgedIncident" variant="secondary" data-testid="acknowledge-incident" @click="acknowledgeIncident">{{ $t("Acknowledge") }}</AppButton>`.
- [ ] **Step 3: `Incidents.vue`.** Add a method `unacknowledged(incident)` returning the `alarmState` entry whose `incidentKey === incident.id` and has no `ackedAt` (null when the incident is resolved), and the same `acknowledge` method taking the key. In the Status cell, after the badge, add a small `AppButton` (`size="sm"`, `variant="secondary"`, label `$t("Acknowledge")`, `data-testid="acknowledge-incident"`) with `v-if="!incident.resolvedAt && unacknowledged(incident)"`. The row key and the alarm key use the same `"<monitorId>@<time>"` format.
- [ ] **Step 4: `en.json`.** Add `"Acknowledge": "Acknowledge"` if the key does not exist (search first, keys are sorted by nothing in particular, append near similar ones), and `"Incident acknowledged": "Incident acknowledged"`. Do not touch other language files.
- [ ] **Step 5:** `npx eslint --ext .js,.vue src/mixins/socket.js src/pages/Details.vue src/pages/Incidents.vue`; then `TEST_BACKEND=1 node --import=tsx --test --test-concurrency=1 test/backend-test/check-translations.test.js`. Both clean. Say in the report that the pages were not rendered.

---

# Part 3: app (Task 4)

### Task 4: The readiness row

**Files:** Modify `mobile/src/core/api/mobileRest.ts`, `mobile/src/core/push/registered.ts`, `mobile/src/core/push/registered.test.ts`, `mobile/src/app/(tabs)/alerts.tsx`.

```ts
// mobileRest.ts, interface Device: add
last_emergency_received_at: string | null;

// registered.ts
/**
 * When the phone with the saved id last confirmed an emergency ring, as the server's UTC text, or null when it never did
 * or is not in the list.
 */
export function lastEmergencyFor(
    devices: { id: number; last_emergency_received_at?: string | null }[],
    savedId: string | null
): string | null;
```

Rules: same id parsing as `isThisPhoneRegistered` (reuse it: when the phone is not registered, return null); a device without the field gives null.

- [ ] **Step 1: Tests** in `registered.test.ts`: returns the saved phone's time when the list holds it; ignores another phone's time; null for a null or non-numeric saved id; null when the field is null or missing; null when the id is not in the list.
- [ ] **Step 2:** `npx jest src/core/push/registered` fails (missing export). **Step 3:** implement, add the `Device` field (check `mobileRest.test.ts` and any other literal `Device` objects still typecheck). **Step 4:** passes.
- [ ] **Step 5: `alerts.tsx`.** The screen already loads `list = await rest?.listDevices()` and the saved id in `refresh`. Add state `lastEmergency: string | null` set from `lastEmergencyFor(list, await savedDeviceId())` in the same `try`. Under the readiness `checks` list and above the Do Not Disturb hint, render only when `Platform.OS === "android"`: a row with `Text` "Last emergency reached this phone" (flex 1) and on the right `Text` `variant="caption"` `mono`, `tone="secondary"` with `lastEmergency ? timeAgo(lastEmergency) : "Never"`, then a caption `tone="tertiary"` "From real emergencies. A test alert does not count." Same row styling as the checks (min height 44, hairline border). It is not added to `checks` and does not change "N of M ready". Import `timeAgo` from `@/ui/format`. Accessibility label of the row: `Last emergency reached this phone, ${value}`.
- [ ] **Step 6:** `npx tsc --noEmit`, `CI=1 npx expo lint`, `npx jest`: clean and totals not below baseline.

## Final verification

- [ ] The three backend test files run one at a time and pass: `test-mobile-devices.js`, `test-mobile-socket-handler.js`, `test-mobile-router.js`.
- [ ] `npx eslint --ext .js server/mobile/devices.js server/socket-handlers/mobile-socket-handler.js test/backend-test/test-mobile-devices.js test/backend-test/test-mobile-socket-handler.js` and the `.vue` eslint run from Task 3.
- [ ] `npx jest`, `npx tsc --noEmit`, `CI=1 npx expo lint` in `mobile/`.
- [ ] `grep -rnP "[\x{2013}\x{2014}]"` over the files you changed prints nothing.
- [ ] Report in the format of the ground rules file. State plainly that `alarm-engine.js` was not touched and that web snooze was skipped.
