# Wake the screen for an emergency, and show alarm readiness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Android, an emergency ring lights and wakes a locked screen, and the Alerts tab shows which phone permissions the alarm still needs, each with a button that opens the right settings page.

**Architecture:** A device test on a Samsung S24 FE (Android 16, Always On Display and Edge lighting off) showed the emergency notification vibrates but never lights the locked screen, and the phone has not granted full-screen alerts, Do Not Disturb access or battery exemption. Expo's own notification path stays untouched. For each emergency ring the alert task also posts a short, silent "wake" notification through `react-native-notify-kit` (installed, exact version 10.10.2, a maintained fork of Notifee) with a full-screen action. Android launches that action on a locked screen, which turns the screen on so the real emergency notification and its Acknowledge and Snooze buttons are visible. The wake notification removes itself after 15 seconds. A readiness card on the Alerts tab reads the real permission state and opens the matching settings page.

**Tech Stack:** Expo SDK 58, React Native 0.88.1, `react-native-notify-kit` 10.10.2, `expo-notifications` (unchanged), TypeScript strict, jest-expo.

Read `docs/superpowers/plans/2026-12-03-mobile-v1-ground-rules.md` first. Its rules apply, with these changes:

- `react-native-notify-kit` is already installed and listed in `mobile/package.json`. Install nothing else.
- You may edit `mobile/app.config.ts` (Task 1 only) and `mobile/index.ts`.
- Do not commit, push or build. No `eas`, no `expo run`, no simulator.
- No em dashes or en dashes anywhere.
- Pure modules (anything with a `.test.ts`) must not import `react-native-notify-kit`, `expo-*`, `react-native` or `react`. The library's enums (`AndroidImportance`, `AndroidCategory`) are runtime values that need the native module, so only the impure wrappers touch them.

## Facts you can rely on (checked in the installed package)

- `import notifee, { AndroidImportance, AndroidCategory, AndroidNotificationSetting } from "react-native-notify-kit"`. The default export is called `notifee`.
- `notifee.createChannel({ id, name, importance, ... })`, `notifee.displayNotification({ id, title, body, android: { channelId, category, fullScreenAction: { id }, timeoutAfter, autoCancel, ... } })`, `notifee.cancelNotification(id)`.
- `notifee.getNotificationSettings()` resolves `{ authorizationStatus, android: { alarm, fullScreenIntent? } }`; `android.fullScreenIntent` is an `AndroidNotificationSetting` (`ENABLED`, `DISABLED`, `NOT_SUPPORTED`). Read `node_modules/react-native-notify-kit/src/types/NotificationAndroid.ts` around line 526 and `src/NotifeeApiModule.ts` around line 600 to confirm the exact shape before using it.
- `notifee.isBatteryOptimizationEnabled(): Promise<boolean>`, `notifee.openBatteryOptimizationSettings()`, `notifee.openNotificationSettings(channelId?)`, `notifee.getChannel(id)` (its result has `bypassDnd`), `notifee.onBackgroundEvent(handler)`.
- The library declares its own full-screen activity (`showWhenLocked`, `turnScreenOn`) in its manifest. It does NOT declare `android.permission.USE_FULL_SCREEN_INTENT`; the app must.
- Existing channels `emergency` and `emergency_repeat` are created by `mobile/src/core/push/channels.ts` with expo-notifications. Do not change them.
- The expo-notifications plugin in `mobile/app.config.ts` generates a small notification icon resource named `notification_icon`.

## File structure

- Modify `mobile/app.config.ts`: add the `USE_FULL_SCREEN_INTENT` permission.
- Modify `mobile/index.ts`: register a no-op `notifee.onBackgroundEvent` handler (the library logs an error for events when none is set).
- Create `mobile/src/core/push/wake.ts` + `wake.test.ts`: pure. `wakeSpecFor(payload, appState, platform)` returns a plain spec or null.
- Create `mobile/src/core/push/wakeNotification.ts`: impure. Creates the silent channel once and displays the wake notification with the full-screen action.
- Modify `mobile/src/core/push/task.ts`: call it for an emergency ring on Android.
- Create `mobile/src/core/alarm/readiness.ts` + `readiness.test.ts`: pure. Turns the raw permission facts into rows.
- Create `mobile/src/core/alarm/readReadiness.ts`: impure. Reads the facts from notify-kit.
- Modify `mobile/src/app/(tabs)/alerts.tsx` (and a small component under `mobile/src/features/alarm/` if cleaner): render the readiness card.

---

### Task 1: Permission, background handler, wake notification

**Files:** `mobile/app.config.ts`, `mobile/index.ts`, `mobile/src/core/push/wake.ts`, `wake.test.ts`, `wakeNotification.ts`, `task.ts`

- [ ] **Step 1: Failing test** `mobile/src/core/push/wake.test.ts`. `wakeSpecFor(payload: AlertPayload | null, appState: string, platform: string)` returns `null` unless `platform === "android"`, `payload.type === "emergency"`, `payload.ring === true`, and `appState !== "active"` (an open app already shows the in-app card). Otherwise it returns `{ id: string; title: string; body: string; channelId: "emergency_wake"; timeoutMs: 15000 }` where `id` is `wake-<sessionId>` (`wake-0` when the session id is missing), `title` is `"Emergency"`, and `body` is `"1 monitor is down"` for count 1 (or when `count` is missing) and `"<n> monitors are down"` for more. Cases: iOS gives null; a recovery gives null; `ring: false` gives null; app active gives null; background and closed give a spec; the body singular and plural; the id uses the session id. Build payload fixtures with realistic data (monitor "Payments API", session 7).
- [ ] **Step 2:** Run `npx jest src/core/push/wake.test.ts` and see it fail because the module is missing.
- [ ] **Step 3:** Write `wake.ts` with the pure function and an exported `WakeSpec` interface. Run the test and see it pass.
- [ ] **Step 4:** Write `wakeNotification.ts` (impure, never throws). It exports `showWakeNotification(spec: WakeSpec): Promise<void>`. First it creates the channel `emergency_wake` once per process (named `"Emergency wake"`, importance `AndroidImportance.HIGH`, silent: no sound and no vibration, read the `AndroidChannel` type to set both correctly, `bypassDnd: true`, `lockscreenVisibility` public only if the type offers it). Then `notifee.displayNotification` with `id: spec.id`, `title`, `body`, `android: { channelId, category: AndroidCategory.ALARM, importance: AndroidImportance.HIGH, smallIcon: "notification_icon", color: "#6B9AFF", autoCancel: true, timeoutAfter: spec.timeoutMs, fullScreenAction: { id: "wake" }, pressAction: { id: "default" } }`. Wrap everything in try and catch with an ignoring comment.
- [ ] **Step 5:** In `task.ts`, inside the existing emergency ring block, after `playRingTone`, add `await showWakeNotification(spec)` when `wakeSpecFor(payload, AppState.currentState, Platform.OS)` returns a spec. Keep the existing receipt, local presentation and tone behaviour exactly as they are.
- [ ] **Step 6:** In `mobile/index.ts` register `notifee.onBackgroundEvent(async () => undefined)` once, before the app entry import order matters least but it must run at module load.
- [ ] **Step 7:** In `mobile/app.config.ts` add `"android.permission.USE_FULL_SCREEN_INTENT"` to `android.permissions`.
- [ ] **Step 8:** Run `npx jest` (whole suite once), `npx tsc --noEmit`, `CI=1 npx expo lint`, and `npx expo config --json` (must run; list the final `android.permissions`).

---

### Task 2: Readiness card on the Alerts tab

**Files:** `mobile/src/core/alarm/readiness.ts`, `readiness.test.ts`, `readReadiness.ts`, `mobile/src/app/(tabs)/alerts.tsx`

First read `alerts.tsx` and `mobile/src/core/push/registered.ts` to see the readiness rows that already exist (emergency channel status, this phone registered). Add the new card next to them, in the same visual style (`Card`, `Text`, `Button`, `StatusDot`, theme colors, no hex).

- [ ] **Step 1: Failing test** `readiness.test.ts` for `readinessRows(facts)` where `facts` is `{ notifications: boolean; fullScreen: "enabled" | "disabled" | "unsupported"; dndOverride: boolean; batteryRestricted: boolean }` and the result is rows `{ key: "notifications" | "fullScreen" | "dnd" | "battery"; label: string; ok: boolean; detail: string; action: "notifications" | "fullScreen" | "dnd" | "battery" | null }`. Labels: "Notifications", "Wake the screen", "Break through Do Not Disturb", "Battery". `ok` is true when notifications are allowed, full screen is `enabled` or `unsupported`, dndOverride is true, and battery is not restricted. Details are short and plain, for example "Allowed", "Not allowed. Emergencies cannot wake a locked screen", "Off. Emergencies are silenced by Do Not Disturb", "Optimized. Android may delay alerts when the phone sleeps". A row that is not ok has an `action`; an ok row has `null`. Test every combination that matters (all ok, each single failure, `unsupported` counts as ok).
- [ ] **Step 2:** Run it and see it fail. **Step 3:** Write `readiness.ts` (pure), run it and see it pass.
- [ ] **Step 4:** Write `readReadiness.ts` (impure, never throws, returns the facts). Notifications from `getNotificationSettings().authorizationStatus === AuthorizationStatus.AUTHORIZED`; full screen from `.android.fullScreenIntent` (missing means `"unsupported"`); `dndOverride` from `(await notifee.getChannel("emergency"))?.bypassDnd === true`; `batteryRestricted` from `await notifee.isBatteryOptimizationEnabled()`. Also export `openSettingsFor(action)`: `notifications` and `fullScreen` call `notifee.openNotificationSettings()`; `dnd` calls `notifee.openNotificationSettings("emergency")`; `battery` calls `notifee.openBatteryOptimizationSettings()`. Android only: on any other platform return facts that make every row ok.
- [ ] **Step 5:** Render the card in `alerts.tsx`: title "Alarm readiness", one row per `readinessRows` result, a `StatusDot` (up when ok, down when not) with the label and detail, and for a row with an action a secondary `Button` labelled "Open settings" with an `accessibilityLabel` such as "Open settings for Wake the screen". Load the facts on mount and again whenever the app returns to the foreground (`AppState` change to active), so the card updates after the user grants something. Show a `Skeleton` while loading. Use `useNow` rules: no `Date.now()` in render.
- [ ] **Step 6:** Run `npx jest` (whole suite once), `npx tsc --noEmit`, `CI=1 npx expo lint`.

---

## Not testable here (say so in the report)

Whether the screen actually wakes, whether Android grants the full-screen alert on this phone, and whether the library compiles with React Native 0.88.1. Those need an EAS build and the device.
