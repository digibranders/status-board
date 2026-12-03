# Edit a monitor from the phone: Implementation Plan

> **For agentic workers:** Implement task by task, in order. Steps use checkbox (`- [ ]`) syntax. Read `docs/superpowers/plans/2026-12-03-mobile-v1-ground-rules.md` first; it binds this plan. Pure logic is test-driven: write the tests, see them fail, then implement. Screens cannot be unit tested here; they must pass typecheck and lint.

**Goal:** Add an Edit screen for the five monitor types the app can create (website, keyword, ping, port, heartbeat), reusing the create form, with severity and alert channel selection. Also provide the one helper plan B needs: attach or detach a single channel on any monitor.

**Architecture:** The server's `editMonitor` event (`server/server.js` line ~507) overwrites every column from the object it receives, so the app must send the **full** object. It loads the monitor with `getMonitor` (the same object the web app edits), changes only the fields the form shows, and sends it back. A pure function `applyEdit` does the merge and touches a field only when the user changed it, so values the form cannot represent (an interval of 120 s, `maxretries` of 5, tags, headers, auth, conditions) survive untouched. The create form is extracted into one shared component used by both screens.

**Tech stack:** Expo SDK 58, Expo Router, TypeScript strict, zustand, jest with `jest-expo`.

**Server facts (verified, do not re-derive):**
- `getMonitor(monitorId, callback)` replies `{ ok, monitor }`, where `monitor` is `Monitor.toJSON(preloadData)` with sensitive data included, including `notificationIDList` as `{ "<channelId>": true }`.
- `editMonitor(monitor, callback)` replies `{ ok, msg, monitorID }` or `{ ok: false, msg }`. It reads `monitor.id`, throws when `monitor.parent !== null` and the parent is a descendant (so `parent` must stay `null` or a number as received, never `undefined`), requires `accepted_statuscodes` to be an array of strings, writes `severity` as `monitor.severity ?? bean.severity`, and replaces the monitor's channel links from `monitor.notificationIDList` (only truthy entries are linked). It restarts the monitor when active and pushes `updateMonitorIntoList`, so the app store updates by itself.
- The only key `editMonitor` reads that `toJSON` does not send is `manual_status`; that is the same as the web app and is not our concern.

---

## File map

| File | Action | Responsibility |
|---|---|---|
| `mobile/src/core/monitors/edit.ts` (+ `edit.test.ts`) | Create | Types, `monitorToInput`, `applyEdit`, `loadMonitor`, `saveMonitor`, `setMonitorChannel` |
| `mobile/src/features/monitors/MonitorForm.tsx` | Create | The form shared by create and edit |
| `mobile/src/app/monitor/new.tsx` | Modify | Keep the type picker, render `MonitorForm` |
| `mobile/src/app/monitor/edit.tsx` | Create | Load, edit, save |
| `mobile/src/app/monitor/[id].tsx` | Modify | Edit button |
| `mobile/src/app/_layout.tsx` | Modify | Register `monitor/edit` as a modal |

Reuse, do not change: `mobile/src/core/monitors/factory.ts` (exports used here: `MonitorType`, `Severity`, `NewMonitorInput`, `validateNewMonitor`, `retriesFromChecks`, `suggestName`, `MIN_INTERVAL_SECONDS`).

---

# Part 1: core logic

### Task 1: `mobile/src/core/monitors/edit.ts`

```ts
import type { Requester } from "../api/socketClient";
import { retriesFromChecks, validateNewMonitor, type MonitorType, type NewMonitorInput, type Severity } from "./factory";

export const EDITABLE_TYPES: readonly MonitorType[] = ["http", "keyword", "ping", "port", "push"];

/** True for the five types the app can edit. Other monitors can still be viewed, paused and deleted. */
export function isEditableType(type: string): type is MonitorType;

/**
 * The monitor object the server sends in `getMonitor`. Only the keys the app reads are typed. Every other key is kept
 * exactly as received, because `editMonitor` overwrites each column from this object.
 */
export interface ServerMonitor {
    id: number;
    type: string;
    name: string;
    url?: string | null;
    hostname?: string | null;
    port?: number | null;
    keyword?: string | null;
    invertKeyword?: boolean | null;
    interval: number;
    retryInterval: number;
    maxretries: number;
    severity?: Severity | null;
    notificationIDList?: Record<string, boolean>;
    [key: string]: unknown;
}

/**
 * The form's view of a monitor.
 * @throws Error "This monitor type cannot be edited in the app" for a type outside EDITABLE_TYPES
 */
export function monitorToInput(monitor: ServerMonitor): NewMonitorInput;

/**
 * Build the object for `editMonitor`.
 * @param target The monitor to change. Use the freshest copy from the server.
 * @param input What the form holds now
 * @param seen The monitor as the form first showed it. A field is written only when `input` differs from
 *   `monitorToInput(seen)`. Defaults to `target`.
 * @returns A new object. `target` is never mutated.
 * @throws Error with the message of `validateNewMonitor(input)` when the input is not valid, and the editable-type error
 */
export function applyEdit(target: ServerMonitor, input: NewMonitorInput, seen?: ServerMonitor): ServerMonitor;

export async function loadMonitor(request: Requester, monitorId: number): Promise<ServerMonitor>;
export async function saveMonitor(request: Requester, monitor: ServerMonitor): Promise<void>;
/** Attach (`on`) or detach one channel on any monitor, whatever its type, by sending the full monitor back. */
export async function setMonitorChannel(request: Requester, monitorId: number, channelId: number, on: boolean): Promise<void>;
```

Rules for `monitorToInput`:
- `address`: `url` for `http` and `keyword`; `hostname` for `ping` and `port`; `""` for `push`. A null or missing value gives `""`.
- `port`: the number, or `undefined` when null or missing.
- `keyword`: `keyword ?? ""`; `invertKeyword`: `invertKeyword === true`.
- `intervalSeconds`: `interval`.
- `confirmChecks`: `maxretries + 1` clamped into 1, 2 or 3 (0 or less gives 1, 5 gives 3).
- `severity`: `severity ?? "normal"`.
- `notificationIds`: the numeric keys of `notificationIDList` whose value is truthy, sorted ascending.
- `name`: the name as is.

Rules for `applyEdit` (compare each form field of `input` with the same field of `monitorToInput(seen)`; write only on a difference):
- Start with `next = { ...target }`. Run `validateNewMonitor(input)` first and throw on a problem. Reject non-editable `target.type` first.
- `name`: `input.name.trim()`.
- `address`: write `url` (types `http`, `keyword`) or `hostname` (types `ping`, `port`), trimmed.
- `port`: write `port` (type `port` only).
- `keyword` and `invertKeyword` (type `keyword` only).
- `intervalSeconds`: write `interval`, and set `retryInterval` to `Math.min(target.retryInterval, input.intervalSeconds)` (a retry never waits longer than the check interval; when `target.retryInterval` is not a finite number use `Math.min(60, input.intervalSeconds)`).
- `confirmChecks`: write `maxretries` as `retriesFromChecks(input.confirmChecks)`.
- `severity`: write it.
- `notificationIds`: when the sorted lists differ, replace `notificationIDList` with `{ [id]: true }` for each id.
- Never touch `type`, `id`, `parent`, `pushToken` or any other key.

- [ ] **Step 1: Write `edit.test.ts`.** Use one realistic full fixture builder, `serverMonitor(overrides)`, shaped like a real `getMonitor` reply: `id: 7, type: "http", name: "Payments API", url: "https://payments.example.com/health", hostname: null, port: null, keyword: null, invertKeyword: false, method: "GET", interval: 300, retryInterval: 60, resendInterval: 0, maxretries: 1, severity: "normal", parent: null, description: "Owned by the platform team", headers: '{"X-Env":"prod"}', accepted_statuscodes: ["200-299"], conditions: [], kafkaProducerBrokers: [], notificationIDList: { "3": true, "5": false }, maxredirects: 10, ignoreTls: false, upsideDown: false, tags: [{ id: 2, name: "prod" }]`. Tests:
  1. `isEditableType` is true for the five and false for `dns`, `group`, `docker`.
  2. `monitorToInput` for each of the five types (website, keyword with invert, ping with hostname, port with port 5432, push with empty address), including `notificationIds` `[3]` from `{ "3": true, "5": false }`.
  3. `confirmChecks` clamp: `maxretries` 0, 1, 2, 5 give 1, 2, 3, 3.
  4. `monitorToInput` throws for `dns`.
  5. `applyEdit` with an input equal to `monitorToInput(original)` returns an object deep-equal to the original but not the same reference, and does not mutate the original.
  6. A name change writes only `name` (compare against `{ ...original, name: "Payments API v2" }`).
  7. Values the form cannot represent survive: original `interval: 120`, `maxretries: 5`; change only the name: `interval` still 120 and `maxretries` still 5. Then change `confirmChecks` to 2 from the clamped 3: `maxretries` becomes 1 and `interval` is still 120.
  8. Interval change 300 to 60 keeps `retryInterval` 60; interval change 300 to 30 sets `retryInterval` 30 (original 60); original `retryInterval: 20` with interval changed to 900 stays 20.
  9. Address change for http writes `url` and leaves `hostname` null; ping writes `hostname` and leaves `url` as it was; port change writes `port`; keyword and invert change for a keyword monitor; a push monitor's `pushToken` is preserved when only the name changes.
  10. Severity change writes `severity`; channels: input `notificationIds` `[3, 8]` writes `notificationIDList` `{ "3": true, "8": true }`; the same set in a different order writes nothing; a removal of all writes `{}`.
  11. `seen` semantics: `target` is a fresher copy where `name` is "Payments API (renamed on web)" and `description` changed; `seen` is the older one; the input changes only `severity` to "critical": the result keeps the target's name and description and has severity "critical".
  12. Invalid input throws the `validateNewMonitor` message (empty name gives "Enter a name"); non-editable target type throws.
  13. `loadMonitor` calls `request("getMonitor", 7)` and returns `reply.monitor`; throws `Error("The server did not return the monitor")` when `monitor` is missing or not an object.
  14. `saveMonitor` calls `request("editMonitor", monitor)` with exactly that object.
  15. `setMonitorChannel`: attach channel 8 sends `editMonitor` with the full original plus `notificationIDList` containing `"8": true` and `"3": true`; detach channel 3 removes the key `"3"`; when the state already matches, `editMonitor` is not called; the `getMonitor` call comes first and every other key of the original is in the object sent.
- [ ] **Step 2:** `npx jest src/core/monitors/edit` fails with "Cannot find module". **Step 3: Implement.** **Step 4:** it passes; run `npx jest src/core/monitors` to see the factory tests still pass.

---

# Part 2: screens

### Task 2: Shared form `mobile/src/features/monitors/MonitorForm.tsx`

Move the form fields, the `Labeled` helper and their state out of `mobile/src/app/monitor/new.tsx` into this component without changing how the create screen looks or behaves.

```tsx
export interface MonitorFormProps {
    title: string;                       // Header title, for example "New website monitor" or "Edit website monitor"
    type: MonitorType;
    initial: NewMonitorInput;            // starting values; for create the defaults below
    submitLabel: string;                 // "Create monitor" or "Save changes"
    busy: boolean;
    error: string | null;                // error line above the button
    onSubmit: (input: NewMonitorInput) => void;
    /** Back or close control of the Header */
    close?: boolean;
}
export function MonitorForm(props: MonitorFormProps): JSX.Element;
```

Behavior (keep what `new.tsx` does today):
- Renders `Screen scroll edges={["top", "bottom"]}` with the footer holding the error text and the submit `Button`, `Header title close`, then the field stack: address or host, port, keyword and "When to alert" (only for their types), Name with the placeholder `suggestName(address) || "Storefront"`, Check every, Confirm failures before alerting, Severity, Alert through.
- State is initialised once from `initial` with `useState(() => ...)`: address, name (`initial.name`), port as string (`initial.port === undefined ? "" : String(initial.port)`), keyword, invert, interval, checks, severity. Channel selection is `selected ?? initial.notificationIds`, where `selected` is `number[] | null` state, exactly as `new.tsx` does today, so default channels that arrive late still apply in create mode.
- On submit it builds a `NewMonitorInput` as `new.tsx` builds `input` today (name falls back to `suggestName(address)`), then calls `validateNewMonitor`; a problem is shown through a local error state, otherwise `onSubmit(input)`. The displayed error is the local one when set, else the `error` prop.
- "Check every" options are 1, 5, 15 and 30 minutes (60, 300, 900, 1800 s). When `initial.intervalSeconds` is not one of them, add one more option for it with the label `formatDuration(seconds)` from `@/ui/format`, placed in order, so a monitor checked every 2 minutes shows "2 min" selected. The confirm options stay 1, 2 and 3 checks.
- Channel switches work as today.

### Task 3: Create screen uses it

Modify `mobile/src/app/monitor/new.tsx`: keep the `TYPES` list and the type picker step. After a type is chosen render `MonitorForm` with `title={`New ${title.toLowerCase()} monitor`}`, `close`, `submitLabel="Create monitor"` and `initial` = `{ type, name: "", address: "", port: undefined, keyword: "", invertKeyword: false, intervalSeconds: 300, confirmChecks: 2, severity: "normal", notificationIds: <ids of channels with isDefault, computed each render from the store> }`. `onSubmit` builds the payload with `newMonitor(input, randomToken)` and sends `add`, then `router.replace` to the monitor, as today. Keep `randomToken`, the busy and error state in this file.

### Task 4: Edit screen, entry point, route

Create `mobile/src/app/monitor/edit.tsx`. Param `id` from `useLocalSearchParams<{ id: string }>()`.

- On mount `loadMonitor(request, Number(id))`. While loading render `Screen` with `Header title="Edit monitor" close` and three `Skeleton` blocks. On failure render the header, the error text (`tone="down"`) and a `Button` "Try again".
- When `isEditableType(monitor.type)` is false render an `EmptyState` (icon `Pulse` from phosphor) titled "This monitor type cannot be edited here" with description "Edit it on the web app. You can still pause it from the monitor screen." No form.
- Otherwise render `MonitorForm` with `title={`Edit ${typeTitle.toLowerCase()} monitor`}` (reuse the same plain-language names as the `TYPES` list in `new.tsx`: move that list to `mobile/src/features/monitors/types.ts` and import it in both files), `close`, `submitLabel="Save changes"`, `initial={monitorToInput(monitor)}` (computed once with `useMemo` on the loaded monitor).
- `onSubmit(input)`: set busy, then `const fresh = await loadMonitor(request, id)`; `await saveMonitor(request, applyEdit(fresh, input, monitor))`; `router.back()`. On error set the error text with `messageOf`. Always clear busy.
- Register `<Stack.Screen name="monitor/edit" options={{ presentation: "modal" }} />` in `mobile/src/app/_layout.tsx` next to `monitor/new`.
- `mobile/src/app/monitor/[id].tsx`: when `isEditableType(monitor.type)`, add `<Button variant="secondary" label="Edit" onPress={() => router.push({ pathname: "/monitor/edit", params: { id: String(monitorId) } })} />` between Pause and Delete in the actions block.

- [ ] **Step 5:** `npx tsc --noEmit`, `CI=1 npx expo lint`, `npx jest`: clean, jest total at least the baseline plus the new tests.

## Final verification

- [ ] `npx jest` (copy suites and test totals), `npx tsc --noEmit`, `CI=1 npx expo lint` in `mobile/`.
- [ ] `grep -rnP "[\x{2013}\x{2014}]" mobile/src` prints nothing.
- [ ] Read `mobile/src/app/monitor/new.tsx` once more and confirm it still creates a monitor the same way (type picker, defaults, `add`, redirect).
- [ ] Report in the format of the ground rules file. Name every behavior of the create form you could not keep identical.
