# Mobile Alerts, App Side: Implementation Plan

> **For agentic workers:** Implement this plan task by task, in order. Steps use checkbox (`- [ ]`) syntax for tracking. Pure logic is test-driven: write the listed tests, run them and see them fail, then implement. Native glue and screens cannot be unit tested here; they must pass typecheck and lint.

**Goal:** Make the Status Board app receive the server's typed alerts, ring emergencies through alarm-routed Android channels, act on Acknowledge and Snooze, and show the alarm inside the app.

**Architecture:** Pure TypeScript modules under `mobile/src/core/` parse the payload, hold the alarm state and decide what a button press means. Thin native glue in `mobile/src/core/push/` (channels, category, background task, foreground handler) calls those modules. Two small components show the alarm above the tabs, and a new incident screen is the target of every notification tap.

**Tech stack:** Expo SDK 58, Expo Router, React Native 0.88, TypeScript strict, zustand, `expo-notifications`, `expo-task-manager` (new), jest with the `jest-expo` preset.

**Design reference:** `docs/mobile-app-alerts-design.md`. Server contract: `docs/superpowers/plans/2026-12-03-mobile-alerts-server.md`. Where they differ from this plan, this plan wins.

---

## Ground rules (read first)

- Work only inside `/Users/a12345/Desktop/AI/Uptime-Monitoring-Project/uptime-kuma-source/mobile`. Do not touch `server/`, `src/` (the repo root one), `db/`, `test/` or `docs/`. **Do not commit, push, stash or switch branches.**
- Read `mobile/AGENTS.md`. It is binding: add Expo packages with `npx expo install <package>` only, and check every Expo API you use against the installed type definitions in `node_modules/<package>/build/*.d.ts` before writing code. Do not trust memory for Expo APIs.
- **Machine load rules:** do not start `expo start`, a simulator, an emulator, a build (`expo run`, `expo export`, `eas`) or any long-running process. Allowed checks, run from `mobile/`:
  ```bash
  npx jest <path>          # one or a few test files
  npx jest                 # the whole app suite is small and allowed once per task
  npx tsc --noEmit
  CI=1 npx expo lint
  ```
- **No em dashes or en dashes** anywhere: code, comments, UI strings, test names.
- TypeScript strict with `noUncheckedIndexedAccess`. No `any`. Explicit return types on exported functions.
- UI rules already in this app: every screen uses `Screen` from `@/ui/Screen`; all text uses `Text` from `@/ui/Text`; colors come from `useTheme()`, never hex literals in components; spacing from `space` and radii from `radius` in `@/ui/tokens`; icons from `phosphor-react-native` only; touch targets at least 44 points; every interactive element has an `accessibilityRole` and label. Copy is sentence case, no exclamation marks.
- The React Compiler lint rules are on: do not read refs during render and do not call `Date.now()` during render. Use the existing `useNow(intervalMs)` hook from `@/ui/useNow` for live durations.
- Pure modules (anything with a `.test.ts`) must not import `expo-*` or `react-native`, so jest can run them without native mocks.
- The Alerts screen (`src/app/(tabs)/alerts.tsx`) already decides "This phone is registered" with `isThisPhoneRegistered` from `src/core/push/registered.ts`. Do not change that logic.
- The app suite currently has 134 passing tests in 16 files. It must never drop below that.
- If something in this plan is impossible or wrong against the real code or the installed Expo version, stop that step and say so in your report. Do not invent a silent workaround.

## What the server sends (contract)

Every alert carries a version 2 payload:

```ts
interface AlertPayload {
    v: 2;
    type: "emergency" | "alert" | "recovery" | "notice" | "test";
    ring: boolean;
    // emergency only:
    sessionId?: number;
    stage?: number;
    state?: "ringing" | "acknowledged" | "snoozed" | "gave_up";
    count?: number;
    incidents?: { key: string; monitorId: number; name: string }[];
    // alert, recovery, notice:
    incidentKey?: string;
    monitorId?: number;
}
```

How it reaches the app (verified in the installed `expo-notifications` 58 source):

- **Android:** the server sends a data-only FCM message with string keys `title`, `message`, `channelId`, `tag`, `body` (the payload as a JSON string) and, for a ringing emergency, `categoryId: "emergency"` and `sticky: "true"`. When the app is in the background or closed, Expo shows the notification itself. When the app is in the foreground, Expo neither shows it nor calls the foreground handler. In both cases the task registered with `Notifications.registerTaskAsync` runs. On Android that task also runs when a notification button is pressed while the app is in the background or closed.
- **iPhone:** a normal APNs alert. The payload object is under the top-level key `body`, which Expo exposes as `notification.request.content.data`. `aps.category` is `"emergency"` for a ringing emergency. A button press reaches JavaScript only if the button opens the app.
- Android channel ids used by the server: `emergency` (first ring), `emergency_repeat` (later rings), `alerts`, `recoveries`, `notices`.
- REST routes (all need `Authorization: Bearer <token>`, base `/api/mobile`):
  - `GET /alarm` gives `{ ok, session, incidents }` (shape in Task 2).
  - `POST /ack` with `{ sessionId }` gives `{ ok, acknowledged }`; with `{ incidentKey }` gives `{ ok, state }` (exists today).
  - `POST /snooze` with `{ sessionId, minutes }` gives `{ ok, snoozed }`; with `{ incidentKey, minutes }` gives `{ ok, state }` (exists today).
  - `POST /receipt` with `{ deviceId, sessionId, stage }` gives `{ ok, recorded }`.
- Socket event `alarmState` with the same `{ session, incidents }` object, sent on connect and on every change.

## File map

| File | Action | Responsibility |
|---|---|---|
| `src/core/push/payload.ts` (+ test) | Create | Parse the payload out of every shape it arrives in |
| `src/core/alarm/alarmState.ts` (+ test) | Create | Alarm state type and the text the card shows |
| `src/core/push/actions.ts` (+ test) | Create | Decide what a tap or button press does |
| `src/core/push/channels.ts` (+ test) | Rewrite | The five Android channels |
| `src/core/api/mobileRest.ts` (+ test) | Extend | Alarm, session acknowledge and snooze, receipt |
| `src/core/api/connection.ts` (+ test) | Extend | `alarmState` socket event |
| `src/core/app/appStore.ts` (+ test) | Extend | `alarm` in the store |
| `src/core/push/register.ts` | Modify | Channels with alarm routing, the category, device id |
| `src/core/push/handler.ts` | Create | Foreground behavior |
| `src/core/push/task.ts` | Create | Background task: receipts, local presentation, Android buttons |
| `src/core/push/perform.ts` | Create | Carry out a planned action through REST |
| `index.ts`, `package.json` | Create, modify | Custom entry so the task is defined before the router |
| `src/features/alarm/EmergencyCard.tsx`, `AcknowledgedStrip.tsx`, `AlarmHeader.tsx` | Create | In-app alarm surfaces |
| `src/ui/Screen.tsx` | Modify | Drop the top inset when the alarm header covers it |
| `src/app/(tabs)/_layout.tsx` | Modify | Alarm header above the tabs, badge on Incidents |
| `src/app/incident/[key].tsx` | Create | Incident screen |
| `src/app/_layout.tsx` | Modify | Route, response handling, alarm sync |
| `src/app/(tabs)/incidents.tsx`, `alerts.tsx` | Modify | Rows open the incident screen; readiness rows |
| `app.config.ts`, `assets/sounds/` | Modify | Sounds, icon, permissions |

---

# Part 1: core logic and native glue

### Task 1: Parse the payload (`src/core/push/payload.ts`)

```ts
export type AlertType = "emergency" | "alert" | "recovery" | "notice" | "test";
export type AlarmSessionState = "ringing" | "acknowledged" | "snoozed" | "gave_up";

export interface AlertPayload { /* exactly the interface in the contract section */ }

/** What Expo needs to show an Android data message locally while the app is open. */
export interface AndroidDisplay {
    title: string;
    message: string;
    channelId: string;
    tag: string;
    categoryId: string | null;
    sticky: boolean;
}

/**
 * Find the version 2 payload in whatever the platform handed over. Accepts:
 *  - the payload object itself;
 *  - `{ body: "<json string>" }` (Android FCM data);
 *  - `{ body: { ...payload } }` (iPhone);
 *  - `{ dataString: "<json string of an object that has body>" }` (Expo background task on Android).
 * @returns The payload, or null when the input is not a version 2 alert
 */
export function parseAlertPayload(input: unknown): AlertPayload | null;

/** Read the display fields of an Android data message. Accepts the raw data map, or `{ dataString }` holding it. Null when title, message, channelId or tag is missing. */
export function parseAndroidDisplay(input: unknown): AndroidDisplay | null;
```

Validation in `parseAlertPayload`: the candidate must be an object with `v === 2`, a `type` from the five, and a boolean `ring`. Anything else (wrong version, unknown type, invalid JSON, null, a string) gives null. Never throws.

- [ ] **Step 1: Write `src/core/push/payload.test.ts`:** one test per accepted shape (four) returning the same payload; null for `v: 1`, an unknown type, a missing `ring`, invalid JSON in `body`, `null`, `"text"`, and `{}`; `parseAndroidDisplay` for a full data map (with `categoryId` and `sticky: "true"`), for one without `categoryId` (null, `sticky` false), for the `dataString` wrapper, and null when `channelId` is missing.
- [ ] **Step 2:** `npx jest src/core/push/payload` fails with "Cannot find module".
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** the same command passes.

### Task 2: Alarm state (`src/core/alarm/alarmState.ts`)

```ts
export interface AlarmSession { id: number; stage: number; startedAt: string; nextRingAt: string | null }
export interface AlarmIncident {
    incidentKey: string; monitorId: number; monitorName: string; cause: string | null;
    openedAt: string; ackedAt: string | null; snoozedUntil: string | null; ringing: boolean;
}
export interface AlarmState { session: AlarmSession | null; incidents: AlarmIncident[] }

export function emptyAlarmState(): AlarmState;
/** Incidents that are ringing now. Empty when there is no session. */
export function ringingIncidents(state: AlarmState): AlarmIncident[];
/** Open incidents that are not ringing: acknowledged, snoozed, or ringing stopped. */
export function quietIncidents(state: AlarmState): AlarmIncident[];

export interface AlarmCardText {
    title: string;            // "Payments API is down" or "3 critical monitors down"
    detail: string;           // one incident: its cause, or "Not responding". Several: names joined with ", "
    downSeconds: number;      // since the oldest ringing incident opened, never negative
    nextRingSeconds: number | null;  // until session.nextRingAt, never negative; null when there is none
    count: number;
}
/** Text for the emergency card, or null when nothing is ringing. `nowMs` is the current time in milliseconds. */
export function describeAlarm(state: AlarmState, nowMs: number): AlarmCardText | null;

/** "Acknowledged", "Snoozed" (snoozedUntil is after nowMs and not acknowledged) or "Not acknowledged". */
export function quietLabel(incident: AlarmIncident, nowMs: number): string;
```

Server times are UTC text `YYYY-MM-DD HH:mm:ss`. Parse them with the existing `parseServerTime` from `@/ui/format` (it is pure).

- [ ] **Step 1: Write `alarmState.test.ts`:** empty state; ringing and quiet split; `describeAlarm` for one incident (title, cause, `downSeconds` 240 when opened four minutes before `nowMs`, `nextRingSeconds` 52), for an empty cause (`"Not responding"`), for three incidents (title and joined names, `count: 3`), null when the session is null, `nextRingSeconds` 0 when `nextRingAt` is in the past and null when it is null; `quietLabel` for each of its three results.
- [ ] **Step 2:** run, fails. **Step 3:** implement. **Step 4:** passes.

### Task 3: Decide what a press does (`src/core/push/actions.ts`)

```ts
export const ACTION_ACKNOWLEDGE = "acknowledge";
export const ACTION_SNOOZE = "snooze";
export const SNOOZE_MINUTES = 60;

export type PlannedAction =
    | { kind: "acknowledge-session"; sessionId: number; route: string }
    | { kind: "snooze-session"; sessionId: number; minutes: number; route: string }
    | { kind: "open"; route: string }
    | { kind: "none" };

/**
 * @param actionId The pressed button's identifier, or anything else for a plain tap on the notification
 * @param payload The alert's payload, or null when it could not be read
 */
export function planAction(actionId: string, payload: AlertPayload | null): PlannedAction;

/** The route of an incident: `/incident/${encodeURIComponent(key)}`. */
export function incidentRoute(incidentKey: string): string;
```

Rules: null payload or type `test` gives `none`. Emergency: the route is the incident route of `incidents[0].key`, or `/incidents` when the list is empty. With a `sessionId`, the acknowledge button gives `acknowledge-session` and the snooze button `snooze-session` with `minutes: SNOOZE_MINUTES`; a plain tap, or a button on an emergency without `sessionId`, gives `open`. Alert, recovery and notice give `open` with the incident route of `incidentKey`, or `/incidents` when it is missing or empty.

- [ ] **Step 1: Write `actions.test.ts`** covering every rule, including that the incident route encodes spaces, `@` and `:` (key `"12@2026-12-03 09:14:02.000"`).
- [ ] **Step 2:** fails. **Step 3:** implement. **Step 4:** passes.

### Task 4: The five channels (`src/core/push/channels.ts`)

Replace `ANDROID_CHANNELS` and its type. Keep `buildDevicePayload` and its tests unchanged.

```ts
export interface AndroidChannelSpec {
    id: string;                 // must equal the server's channel ids
    name: string;               // shown in the phone's settings
    description: string;
    importance: "max" | "high" | "low";
    sound: string | null;       // base name of a file in assets/sounds without extension
    audioUsage: "alarm" | "notification";
    vibrationPattern: number[];
    bypassDnd: boolean;
    lockscreen: "public";
}
```

| id | name | importance | sound | audioUsage | vibrationPattern | bypassDnd |
|---|---|---|---|---|---|---|
| `emergency` | Emergency | max | `emergency_soft` | alarm | `[0, 400, 150, 400, 150, 800]` | true |
| `emergency_repeat` | Emergency, repeat | max | `emergency_full` | alarm | `[0, 400, 150, 400, 150, 800, 400, 400, 150, 400, 150, 800]` | true |
| `alerts` | Alerts | high | `alert` | notification | `[0, 250, 120, 250]` | false |
| `recoveries` | Recoveries | high | `recovery` | notification | `[0, 120]` | false |
| `notices` | Notices | low | `null` | notification | `[]` | false |

Descriptions: "Critical monitors that go down. Rings on the alarm volume.", "Repeats of an emergency nobody acknowledged. Louder.", "Normal monitors going down.", "Monitors coming back up.", "Low severity monitors, certificate and domain expiry. Silent."

- [ ] **Step 1: Rewrite the `ANDROID_CHANNELS` tests in `channels.test.ts`:** the five ids in order; both emergency channels are max importance, alarm routed, bypass Do Not Disturb and have a vibration pattern longer than two entries; the repeat channel uses `emergency_full`; notices are low importance with no sound; every channel is public on the lock screen.
- [ ] **Step 2:** fails. **Step 3:** implement. **Step 4:** passes.

### Task 5: REST client additions (`src/core/api/mobileRest.ts`)

Add to the object returned by `createMobileRest`, with types imported from `../alarm/alarmState`:

```ts
getAlarm(): Promise<AlarmState>                       // GET /alarm, returns { session, incidents }
acknowledgeSession(sessionId: number): Promise<number>          // POST /ack { sessionId }, returns acknowledged
snoozeSession(sessionId: number, minutes: number): Promise<number>  // POST /snooze { sessionId, minutes }, returns snoozed
sendReceipt(input: { deviceId: number; sessionId: number; stage: number }): Promise<boolean>  // POST /receipt, returns recorded
```

- [ ] **Step 1: Add tests to `mobileRest.test.ts`** for the method, URL, body and returned value of each (use the file's existing `client(status, body)` helper).
- [ ] **Step 2:** fails. **Step 3:** implement. **Step 4:** passes.

### Task 6: Alarm state in the connection and the store

- `src/core/api/connection.ts`: add `onAlarmState: (state: AlarmState) => void` to `ConnectionSink`, and in `wire` add `target.on("alarmState", (state: AlarmState) => sink.onAlarmState(state));`.
- `src/core/app/appStore.ts`: add `alarm: AlarmState` to `AppState` (initial and after sign out: `emptyAlarmState()`), wire `onAlarmState: (alarm) => set({ alarm })`, and add an action `setAlarm: (alarm: AlarmState) => void` used after a REST refresh. Include `alarm` in `emptyData()`.

- [ ] **Step 1: Tests.** `connection.test.ts`: add `onAlarmState` to the sink in `setup()` and assert that `serverSends("alarmState", state)` reaches it. `appStore.test.ts`: the store starts with an empty alarm; `alarmState` from the socket lands in `alarm`; `setAlarm` replaces it; sign out resets it.
- [ ] **Step 2:** fails. **Step 3:** implement. **Step 4:** `npx jest` (whole app suite) passes, and `npx tsc --noEmit` is clean.

### Task 7: Sounds, icon and config

- [ ] Move the tones: `mv assets/sounds/proposed/*.wav assets/sounds/`, remove the now empty `assets/sounds/proposed` folder, delete `assets/sounds/alarm.wav`. The folder must then hold exactly `alert.wav`, `emergency_firm.wav`, `emergency_full.wav`, `emergency_soft.wav`, `recovery.wav`.
- [ ] In `app.config.ts`: in the `expo-notifications` plugin options set `sounds` to those five files (paths `./assets/sounds/<name>.wav`), `defaultChannel: "alerts"` and `icon: "./assets/images/notification-icon.png"` (the file already exists). Remove `"android.permission.USE_FULL_SCREEN_INTENT"` from `android.permissions`.
- [ ] `npx expo install expo-task-manager`. If it has a config plugin (check its `app.plugin.js`), add `"expo-task-manager"` to `plugins`.
- [ ] `npx expo config --type public` prints the config without an error.

### Task 8: Channels, category and device id (`src/core/push/register.ts`)

- `ensureChannels()`: build each channel from the new spec. Pass `sound` as `` `${spec.sound}.wav` `` or omit it for null; `audioAttributes: { usage: AndroidAudioUsage.ALARM, contentType: AndroidAudioContentType.SONIFICATION }` when `audioUsage === "alarm"`; keep `importance`, `vibrationPattern`, `enableVibrate`, `bypassDnd`, `lockscreenVisibility`. Check the exact option and enum names in `node_modules/expo-notifications/build/NotificationChannelManager.types.d.ts`.
- Add `ensureCategories(): Promise<void>`: `Notifications.setNotificationCategoryAsync("emergency", [...])` with two actions, identifiers `ACTION_ACKNOWLEDGE` and `ACTION_SNOOZE` from `./actions`, titles "Acknowledge" and "Snooze 1 h". Set `options.opensAppToForeground` to `Platform.OS === "ios"`: on iPhone a press reaches JavaScript only when the button opens the app, on Android the background task handles it without opening the app.
- Call `ensureCategories()` next to `ensureChannels()` in `registerThisDevice`.
- The device id saved at registration is already available: `savedDeviceId(): Promise<string | null>` is exported from this file (another change added it, together with `src/core/push/registered.ts`). Keep both exactly as they are and use `savedDeviceId()` wherever this plan needs the device id, converting with `Number(...)` and treating a null or non-integer result as "no device".
- Move `installForegroundHandler` out of this file (Task 9).

- [ ] Implement, then `npx tsc --noEmit` and `CI=1 npx expo lint` are clean.

### Task 9: Foreground handler (`src/core/push/handler.ts`)

`installForegroundHandler()` calls `Notifications.setNotificationHandler`. For each notification read `parseAlertPayload(notification.request.content.data)`:

- A ringing emergency on iPhone (`type === "emergency" && ring && Platform.OS === "ios"`): sound yes, banner no (the in-app card is on screen), list yes, badge no.
- Everything else: sound yes, banner yes, list yes, badge no.

Check the behavior field names in `node_modules/expo-notifications/build/NotificationsHandler.d.ts`. Update the import in `src/app/_layout.tsx`.

- [ ] Implement, typecheck and lint clean.

### Task 10: Carry out an action (`src/core/push/perform.ts`)

```ts
/** Carry out a planned action through the REST API. Does nothing for "open" and "none". Throws ApiError on failure. */
export async function performAction(action: PlannedAction, rest: MobileRest): Promise<void>;
```

`acknowledge-session` calls `rest.acknowledgeSession(action.sessionId)`; `snooze-session` calls `rest.snoozeSession(action.sessionId, action.minutes)`. This module is pure (it only takes `rest`), so test it.

- [ ] **Step 1: `perform.test.ts`** with a fake `rest` recording calls: one test per kind, and that an error from `rest` propagates. **Step 2:** fails. **Step 3:** implement. **Step 4:** passes.

### Task 11: Background task and custom entry (`src/core/push/task.ts`, `index.ts`)

Read the Expo 58 documentation for background notification tasks before writing this: `node_modules/expo-notifications/build/registerTaskAsync.d.ts` (its comment has a full example) and `node_modules/expo-task-manager/build/TaskManager.d.ts`.

`src/core/push/task.ts`:

- `export const ALERT_TASK = "status-board-alerts";`
- At module top level: `TaskManager.defineTask<Notifications.NotificationTaskPayload>(ALERT_TASK, async ({ data, error }) => { ... })`. The handler must never throw: wrap its body in try/catch and return the "no data" result the Expo example returns.
- If `error` is set or `data` is missing: return.
- **A button press** (`"actionIdentifier" in data`): `payload = parseAlertPayload(data.notification.request.content.data)`; `action = planAction(data.actionIdentifier, payload)`; load the session with `sessionStorage.load()` from `@/core/app/useApp`... do not import `useApp` here (it pulls in React). Instead build the storage directly: `createSessionStorage(secureStore).load()`. If there is a session, `await performAction(action, createMobileRest(session))`, then `await Notifications.dismissNotificationAsync(data.notification.request.identifier)`.
- **A received message** (otherwise): `payload = parseAlertPayload(data.data)`. If null, return.
  - Receipt: when `payload.type === "emergency" && payload.ring && payload.sessionId && payload.stage`, and there is a session and a saved device id (`savedDeviceId()` from `./register`, converted to a number), call `rest.sendReceipt({ deviceId, sessionId, stage })`. Ignore a failure.
  - Local presentation: when `Platform.OS === "android"` and `AppState.currentState === "active"`, read `display = parseAndroidDisplay(data.data)` and, if not null, call `Notifications.scheduleNotificationAsync` with identifier `display.tag`, content `{ title: display.title, body: display.message, data: payload, categoryIdentifier: display.categoryId ?? undefined, sticky: display.sticky }` and a trigger that only names the channel (`{ channelId: display.channelId }`). Check the exact input types in `Notifications.types.d.ts`; if an immediate trigger with a channel has a different shape in this version, use that shape.
- `export async function registerAlertTask(): Promise<void>` calling `Notifications.registerTaskAsync(ALERT_TASK)`. Call it from `registerThisDevice` after the channels, and once on app start for a signed-in user (Task 14).

Custom entry, so the task is defined even when Android starts the app headless for a push:

- Create `mobile/index.ts`:
  ```ts
  // Defines the background alert task before anything else, so it exists when Android starts the app for a push
  import "./src/core/push/task";
  import "expo-router/entry";
  ```
- In `package.json` set `"main": "./index.ts"`.

- [ ] Implement. `npx tsc --noEmit`, `CI=1 npx expo lint` and `npx jest` are all clean. `npx expo-doctor` still reports no issues.

---

# Part 2: screens

### Task 12: Screen inset switch (`src/ui/Screen.tsx`)

Add and export a context `TopCoveredContext = createContext(false)`. In `Screen`, when it is true, remove `"top"` from the `edges` passed to `SafeAreaView`. Nothing else changes.

### Task 13: Alarm header (`src/features/alarm/`)

`EmergencyCard.tsx`: shown while `ringingIncidents(alarm).length > 0`.

- Reads `alarm` with `useApp((s) => s.alarm)`, `now = useNow(1000)`, `text = describeAlarm(alarm, now)`.
- Layout (see the first phone of the in-app mockup in the design doc): a `Card` with `tint="down"`; a top row with a `StatusDot state="down"`, the label "Emergency, not acknowledged" (`tone="down"`, caption, medium) and the time down right-aligned in mono (`formatDuration(text.downSeconds)`); the title (`variant="title"`, medium, two lines at most); the detail in mono caption (`tone="down"`, two lines at most); a row of two equal buttons, "Acknowledge" (primary) and "Snooze 1 h" (secondary); and, when `nextRingSeconds` is not null, a caption "Rings again in {formatDuration(nextRingSeconds)} until someone acknowledges."
- Buttons call `rest.acknowledgeSession(alarm.session.id)` and `rest.snoozeSession(alarm.session.id, SNOOZE_MINUTES)` (`rest` from `useRest()`), show the pressed button's loading state, and show an error line (`tone="down"`) from `messageOf(error)` on failure. The card disappears by itself when the server's `alarmState` arrives; additionally call `rest.getAlarm()` and `appStore.getState().setAlarm(...)` after a successful press so it also updates when the socket is not live.
- `accessibilityRole="alert"` on the card container.

`AcknowledgedStrip.tsx`: shown while `quietIncidents(alarm).length > 0`. One pressable row (minimum height 44) with a `StatusDot state="pending"`, the text `` `${first.monitorName} is down. ${quietLabel(first, now)}.` `` (one line), `` `+${n - 1}` `` when there are more, and a caret icon. Background `t.warnTint`, border `t.warn`, radius `radius.card`. Pressing it navigates to `incidentRoute(first.incidentKey)`. Use `useNow(30_000)`.

`AlarmHeader.tsx`: renders nothing when both lists are empty. Otherwise a `View` with `paddingTop: insets.top + space.sm` (`useSafeAreaInsets()`), horizontal padding `space.md`, bottom padding `space.sm`, gap `space.sm`, background `t.bg`, containing the card and the strip. Export `useAlarmVisible(): boolean` (true when either list is non-empty).

### Task 14: Mount it, badge, sync and responses

- `src/app/(tabs)/_layout.tsx`: wrap the tabs:
  ```tsx
  <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AlarmHeader />
      <TopCoveredContext.Provider value={alarmVisible}>
          <Tabs ...>...</Tabs>
      </TopCoveredContext.Provider>
  </View>
  ```
  and give the Incidents tab `tabBarBadge` the count of monitors that are down (`summarize(monitorState).down`), `undefined` when zero, with `tabBarBadgeStyle` using `t.down` as background and `t.primaryLabel`... use `t.bg` as text color.
- `src/app/_layout.tsx`, inside `Navigator`:
  - **Alarm sync:** when `signedIn` becomes true and every time the app returns to the foreground, call `rest.getAlarm()` and `setAlarm`. Ignore errors (the socket also delivers it). Also call `registerAlertTask()` once when signed in.
  - **Responses:** replace the current `addNotificationResponseReceivedListener` effect. Handle a response with one function: `payload = parseAlertPayload(response.notification.request.content.data)`, `action = planAction(response.actionIdentifier, payload)`; if the user is signed in and `rest` exists, `await performAction(action, rest)` inside try/catch (ignore failure, the incident screen offers the buttons again); then if `action.kind !== "none"`, `router.navigate(action.route)`. Call it for the listener and, once on mount, for `Notifications.getLastNotificationResponse()` when it is not null (this is the iPhone path where a button opened a closed app), then clear it with the matching clear function. Check both names in `node_modules/expo-notifications/build/NotificationsEmitter.d.ts`.
  - Register the new screen in the signed-in `Stack.Protected` group: `<Stack.Screen name="incident/[key]" />`.

### Task 15: Incident screen (`src/app/incident/[key].tsx`)

Params: `key` (`useLocalSearchParams<{ key: string }>()`, already decoded by the router). Data:

- `monitorId = Number(key.split("@")[0])`; the monitor from `monitorState.monitors[monitorId]` (may be undefined).
- On focus, `rest.listIncidents({ limit: 100 })` and pick the item whose `incidentKey === key`; and `rest.deliveries(key)`.
- The alarm incident for this key from the store, if any (for live acknowledged state).

Layout with `Screen scroll edges={["top", "bottom"]}` and `Header title={monitorName ?? "Incident"}`:

1. A status `Card`, `tint="down"` while open: a `StatusDot`, then "Down for {duration}" (live, `useNow(1000)`) while open or "Resolved, down for {duration}" when resolved; the cause in mono, three lines at most; a caption "Started {timeAgo(startedAt)}".
2. While open and not acknowledged: buttons "Acknowledge" (primary) and "Snooze 1 h" (secondary) calling `rest.acknowledge(key)` and `rest.snooze(key, SNOOZE_MINUTES)`, then reloading. When acknowledged: a caption "Acknowledged {timeAgo(ackedAt)}".
3. A section "Alerts sent" listing each delivery: channel name, and on the right `Delivered` (`tone="up"`), `Failed` (`tone="down"`) or `Timed out` (`tone="warn"`) with `timeAgo(created_date)`; the error text under a failed one, two lines at most. Empty: "No alerts were sent for this outage."
4. A secondary button "Open monitor" navigating to `/monitor/[id]` when the monitor exists.

States: three `Skeleton` blocks while loading; an error line with a "Try again" button when loading fails; when the incident is not in the list, show the status card from what the key gives (monitor name and start time) and the deliveries.

### Task 16: Wire the remaining screens

- `src/app/(tabs)/incidents.tsx`: make each row a `Pressable` (role button, label "{monitor}, {open or resolved}") that navigates to `incidentRoute(item.incidentKey)`. Keep the Acknowledge button working without triggering the row press.
- `src/app/(tabs)/alerts.tsx`: on Android add two readiness rows after the existing three, read from `Notifications.getNotificationChannelAsync("emergency")`: "Emergency sound uses the alarm volume" (the channel exists) and "Breaks through Do Not Disturb" (`channel.bypassDnd === true`). When the second is false show a ghost button "Open emergency settings" that calls `Linking.sendIntent("android.settings.CHANNEL_NOTIFICATION_SETTINGS", [{ key: "android.provider.extra.APP_PACKAGE", value: <package from Constants.expoConfig?.android?.package> }, { key: "android.provider.extra.CHANNEL_ID", value: "emergency" }])`, with a caption "Turn on Override Do Not Disturb there." Put the readiness logic that needs `expo-notifications` in `src/core/push/register.ts` as `emergencyChannelStatus(): Promise<{ exists: boolean; bypassDnd: boolean } | null>` (null on iPhone).

### Task 17: Final verification

- [ ] `npx tsc --noEmit` prints nothing.
- [ ] `CI=1 npx expo lint` reports no problems.
- [ ] `npx jest` passes; copy the totals into your report.
- [ ] `npx expo-doctor` reports no issues.
- [ ] `grep -rnP "[\x{2013}\x{2014}]" src index.ts app.config.ts` prints nothing.

## Report back

For each part you were asked to do: which tasks are done and the files created or changed; the outputs of the final verification commands (totals copied from the output); every deviation from the plan with the reason; every Expo API that differed from what the plan assumed and what you used instead. Nothing here was run on a phone, so do not claim that any notification, sound or button works on a device. Say plainly if something fails or was left undone.
