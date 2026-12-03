# Alert channels from the phone: Implementation Plan

> **For agentic workers:** Implement task by task, in order. Steps use checkbox (`- [ ]`) syntax. Read `docs/superpowers/plans/2026-12-03-mobile-v1-ground-rules.md` first; it binds this plan. Pure logic is test-driven: write the tests, see them fail, then implement. Screens cannot be unit tested here; they must pass typecheck and lint. **This plan needs `mobile/src/core/monitors/edit.ts` from `2026-12-03-mobile-v1-monitor-edit.md` (function `setMonitorChannel`). Do not start Part 2 unless that file exists.**

**Goal:** Add alert channels from the phone: a type picker and short forms for Email (Brevo), Email (SMTP), Microsoft Teams and Webhook, a Test button before Save, the toggles "Use for all current monitors" and "Use for new monitors", a channel screen with test, edit (those four types only), delete, and attach or detach the channel on each monitor.

**Architecture:** The server's `addNotification(notification, id, cb)` stores the whole object as the channel's JSON config and replaces it on edit (`Notification.save` in `server/notification.js`), so edits must merge over the stored config or fields the phone does not show (SMTP DKIM, custom headers set on the web) are wiped. A data-driven module describes each type's fields once (`FieldSpec`); one generic form component renders any type from it. Pure functions validate and build the notification object. After a save or delete the server re-sends `notificationList`, which the app store already parses into `channels`.

**Tech stack:** Expo SDK 58, Expo Router, TypeScript strict, zustand, jest with `jest-expo`.

**Server facts (verified):**
- Events: `addNotification(notification, notificationID, cb)` replies `{ ok, msg, id }` (`notificationID` null or 0 creates). `testNotification(notification, cb)` replies `{ ok, msg }` where `msg` is the provider's success text; a provider failure replies `{ ok: false, msg }`. `deleteNotification(id, cb)`. The Phone push channel is type `MobilePush`.
- `notification.applyExisting` (true) links the channel to every existing monitor once and is not stored. `notification.isDefault` marks it for new monitors and is stored.
- Provider types and field names (from `server/notification-providers/` and `src/components/notifications/`, the names are case sensitive and differ per provider):
  - `Brevo` (capital B): `brevoApiKey`, `brevoFromEmail`, `brevoFromName`, `brevoToEmail`, `brevoCcEmail`, `brevoBccEmail`, `brevoSubject`. Cc and bcc are comma separated. Web defaults: from name "Status Board", subject "Notification from Your Status Board". The send URL is fixed to Brevo's API.
  - `smtp`: `smtpHost`, `smtpPort` (number), `smtpSecure` (boolean, true is TLS from the start, false is plain with STARTTLS), `smtpUsername`, `smtpPassword`, `smtpFrom`, `smtpTo`, `smtpCC`, `smtpBCC`, `customSubject`. The provider sends auth only when a username or password is present.
  - `teams`: `webhookUrl` (lowercase `rl`), `teamsEnableTags` (boolean).
  - `webhook`: `webhookURL` (uppercase `RL`), `httpMethod` (`"post"` or `"get"`), `webhookContentType` (`"json"`, `"form-data"` or `"custom"`, only for post), `webhookCustomBody` (only for custom), `webhookAdditionalHeaders` (a JSON object as text; the provider runs `JSON.parse` on it when it is truthy).

---

## File map

| File | Action | Responsibility |
|---|---|---|
| `mobile/src/core/channels/forms.ts` (+ test) | Create | Types, `FieldSpec`s, defaults, validation, `toNotification`, `valuesFromConfig`, `channelTypeLabel` |
| `mobile/src/core/channels/api.ts` (+ test) | Create | `saveChannel`, `testChannel`, `deleteChannel` over a `Requester` |
| `mobile/src/core/channels/usage.ts` (+ test) | Create | `monitorsUsingChannel` |
| `mobile/src/core/store/channels.ts` (+ test) | Modify | `Channel` gains `config` |
| `mobile/src/core/store/monitorState.ts` | Modify | `Monitor` gains `notificationIDList` (type only) |
| `mobile/src/features/channels/ChannelForm.tsx` | Create | Generic form: fields, toggles, Test, Save |
| `mobile/src/app/channel/new.tsx` | Create | Type picker then the form |
| `mobile/src/app/channel/edit.tsx` | Create | Edit form (param `id`) |
| `mobile/src/app/channel/[id].tsx` | Create | Channel screen |
| `mobile/src/app/(tabs)/alerts.tsx` | Modify | Rows open the channel, Add channel button |
| `mobile/src/app/_layout.tsx` | Modify | Register the three routes |

---

# Part 1: core logic

### Task 1: `mobile/src/core/channels/forms.ts`

```ts
export type ChannelType = "Brevo" | "smtp" | "teams" | "webhook";
export const EDITABLE_CHANNEL_TYPES: readonly ChannelType[] = ["Brevo", "smtp", "teams", "webhook"];
export function isEditableChannelType(type: string): type is ChannelType;

export type ChannelValues = Record<string, string | boolean>;

export interface FieldSpec {
    /** The server's field name, for example "smtpHost" */
    key: string;
    label: string;
    kind: "text" | "secret" | "number" | "multiline" | "switch" | "choice";
    required?: boolean;
    help?: string;
    placeholder?: string;
    keyboard?: "default" | "url" | "email" | "number";
    mono?: boolean;
    /** kind "choice" */
    options?: { value: string; label: string }[];
    /** The field is shown and validated only when this returns true. Absent means always. */
    showWhen?: (values: ChannelValues) => boolean;
}

/** One entry of the type picker */
export const CHANNEL_TYPES: { type: ChannelType; title: string; help: string }[];
export function fieldsFor(type: ChannelType): FieldSpec[];
export function defaultValues(type: ChannelType): ChannelValues;
/** Values for the form from a stored config. Missing or wrongly typed keys fall back to the defaults. */
export function valuesFromConfig(type: ChannelType, config: Record<string, unknown>): ChannelValues;
/** Errors by field key, plus `name`. Empty object means valid. */
export function validateChannel(type: ChannelType, name: string, values: ChannelValues): Record<string, string>;
export function toNotification(input: {
    type: ChannelType;
    name: string;
    values: ChannelValues;
    isDefault: boolean;
    applyExisting: boolean;
    /** The stored config when editing, so keys the form does not know are kept */
    base?: Record<string, unknown>;
}): Record<string, unknown>;
/** "Phone push", "Email (SMTP)" and so on; the raw type for anything unknown, "Unknown" for "unknown" */
export function channelTypeLabel(type: string): string;
```

`CHANNEL_TYPES` (picker, plain language, no jargon in the title): `Brevo` "Email (Brevo)" help "Send alerts by email through a Brevo account"; `smtp` "Email (SMTP)" help "Send alerts through your own mail server"; `teams` "Microsoft Teams" help "Post alerts to a Teams channel"; `webhook` "Webhook" help "Send alerts to any web address".

Fields, in order (label, kind, required unless said):
- `Brevo`: `brevoApiKey` "API key" secret; `brevoFromEmail` "From email" text email; `brevoFromName` "From name" text optional, help "Shown as the sender"; `brevoToEmail` "To email" text email; `brevoCcEmail` "Cc" optional, help "Separate several addresses with commas"; `brevoBccEmail` "Bcc" optional, same help; `brevoSubject` "Subject" optional.
- `smtp`: `smtpHost` "Host" text mono; `smtpPort` "Port" number; `smtpSecure` "Encrypt with TLS from the start" switch, help "Off uses STARTTLS, usually port 587. On is usually port 465"; `smtpUsername` "Username" optional; `smtpPassword` "Password" secret optional; `smtpFrom` "From" text, placeholder `Status Board <alerts@example.com>`; `smtpTo` "To"; `smtpCC` "Cc" optional; `smtpBCC` "Bcc" optional; `customSubject` "Subject" optional, help "Leave empty for the default subject".
- `teams`: `webhookUrl` "Webhook address" text url mono; `teamsEnableTags` "Include monitor tags" switch.
- `webhook`: `webhookURL` "Address" text url mono; `httpMethod` "Method" choice `post` "POST" and `get` "GET"; `webhookContentType` "Body" choice `json` "JSON", `form-data` "Form data", `custom` "Custom", `showWhen` method is post; `webhookCustomBody` "Custom body" multiline mono, required, `showWhen` method is post and content type is custom, help "Use {{ msg }} for the alert text"; `webhookAdditionalHeaders` "Extra headers" multiline mono optional, placeholder `{"Authorization": "Bearer token"}`, help "A JSON object".

Defaults: Brevo `brevoFromName: "Status Board"`, `brevoSubject: "Notification from Your Status Board"`, other text fields `""`; smtp `smtpPort: "587"`, `smtpSecure: false`, other text `""`; teams `webhookUrl: ""`, `teamsEnableTags: false`; webhook `webhookURL: ""`, `httpMethod: "post"`, `webhookContentType: "json"`, `webhookCustomBody: ""`, `webhookAdditionalHeaders: ""`.

`valuesFromConfig`: for each spec: kind `switch` takes a boolean; kind `number` takes a number or numeric string and returns it as a string; other kinds take a string; null, undefined or any other type uses the default.

`validateChannel` (only for fields whose `showWhen` is absent or true):
- `name` empty after trim: "Enter a name".
- Required text, secret, multiline and number fields empty after trim: `Enter ${label in lower case}` (for example "Enter api key"); the message for the choice and switch kinds is never needed.
- Email fields `brevoFromEmail` and `brevoToEmail`: when non-empty, must match `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, else "Enter a valid email address". `brevoCcEmail` and `brevoBccEmail`: when non-empty, every comma separated part (trimmed) must match the same pattern, else "Enter valid email addresses separated by commas".
- `smtpPort`: integer from 1 to 65535, else "Enter a port from 1 to 65535".
- `webhookUrl` and `webhookURL`: must match `/^https?:\/\/\S+$/i`, else "Enter an address that starts with http:// or https://".
- `webhookAdditionalHeaders`: when non-empty, must parse with `JSON.parse` to a plain object (not an array, not null), else `Enter the headers as a JSON object`.

`toNotification`: `{ ...base, ...(every spec key and its value, with the number kind converted to Number), name: name.trim(), type, isDefault, applyExisting }`. String values are trimmed except `webhookCustomBody` and `webhookAdditionalHeaders` (kept as typed). Fields whose `showWhen` is false are still written (the web app does the same). `base` keys the form does not own are preserved, including `userId`.

- [ ] **Step 1: Write `forms.test.ts`.** Tests: `isEditableChannelType`; `CHANNEL_TYPES` order and that every type has fields; `fieldsFor` field keys per type exactly as listed above (assert the key arrays); `defaultValues` per type; `valuesFromConfig` (a stored smtp config with `smtpPort: 465` number gives `"465"`; a webhook config with an unknown `httpMethod` type number falls back to the default; empty config gives defaults); `validateChannel`: valid Brevo, SMTP, Teams, webhook configs give `{}`; each message above once (empty name, "Enter api key", bad email, bad cc list, port 0 and 70000 and "abc", url without scheme, headers `[1]` and `{bad`); a webhook with method `get` ignores the content type and custom body fields; a webhook with content type `custom` and an empty body gives an error on `webhookCustomBody`; optional empties are fine; `toNotification`: smtp values become numeric `smtpPort`, `smtpSecure` boolean, `type`, trimmed `name`, `isDefault`, `applyExisting`; `base` with `smtpDkimDomain: "example.com"` and `userId: "u1"` survives and form keys win over base keys; a custom body is not trimmed; `channelTypeLabel` for `MobilePush` ("Phone push"), `smtp` ("Email (SMTP)"), `Brevo` ("Email (Brevo)"), `teams` ("Microsoft Teams"), `webhook` ("Webhook"), `telegram` ("telegram"), `unknown` ("Unknown").
- [ ] **Step 2:** `npx jest src/core/channels/forms` fails (module missing). **Step 3: Implement.** **Step 4:** passes.

### Task 2: API, usage, store types

**`mobile/src/core/channels/api.ts`:**

```ts
import type { Requester } from "../api/socketClient";

/** Create (id null) or replace a channel. @returns The channel id */
export async function saveChannel(request: Requester, notification: Record<string, unknown>, id: number | null): Promise<number>;
/** Send a test through the settings in `notification`, saved or not. @returns The provider's success text */
export async function testChannel(request: Requester, notification: Record<string, unknown>): Promise<string>;
export async function deleteChannel(request: Requester, id: number): Promise<void>;
```

`saveChannel` calls `request("addNotification", notification, id)` and returns `reply.id` as a number, throwing `Error("The server did not return the channel id")` when it is not a finite number. `testChannel` calls `request("testNotification", notification)` and returns `reply.msg` when it is a non-empty string, else `"Test sent"`. `deleteChannel` calls `request("deleteNotification", id)`.

**`mobile/src/core/channels/usage.ts`:**

```ts
import type { Monitor } from "../store/monitorState";
/** Monitors that send through the channel, sorted by name (case-insensitive). */
export function monitorsUsingChannel(monitors: Record<number, Monitor>, channelId: number): Monitor[];
```

A monitor uses the channel when `monitor.notificationIDList?.[String(channelId)] === true`.

**Store types:** in `mobile/src/core/store/monitorState.ts` add `notificationIDList?: Record<string, boolean>;` to `Monitor`. In `mobile/src/core/store/channels.ts` add `config: Record<string, unknown>` to `Channel`, filled by `parseChannels` with the parsed config object, or `{}` when the config is not a JSON object. Update `channels.test.ts` for the new field and add a case for an unparseable config.

- [ ] **Step 1: Write `api.test.ts`** (fake `request = jest.fn()`: arguments passed through, id returned, missing id throws, test message default, delete) and `usage.test.ts` (filters by id, sorts "alerts-api" before "Blog", ignores `false` and missing lists) and update `channels.test.ts`.
- [ ] **Step 2:** the three files fail. **Step 3: Implement.** **Step 4:** pass; then `npx jest` (whole suite), `npx tsc --noEmit`, `CI=1 npx expo lint` clean. Fix any code that built a `Channel` or `Monitor` literal.

---

# Part 2: screens

### Task 3: The form and the add and edit screens

**`mobile/src/features/channels/ChannelForm.tsx`**

```tsx
export interface ChannelFormProps {
    title: string;                          // "New Webhook channel" or "Edit Teams channel"
    type: ChannelType;
    initialName: string;
    initialValues: ChannelValues;           // defaultValues(type) or valuesFromConfig(type, config)
    initialIsDefault: boolean;
    /** Stored config when editing; keeps keys the form does not own */
    base?: Record<string, unknown>;
    /** Channel id when editing, null when creating */
    channelId: number | null;
    submitLabel: string;                    // "Save channel"
    onSaved: (id: number) => void;
}
```

One generic form built on `fieldsFor(type)`. Layout: `Screen scroll edges={["top", "bottom"]}` with the footer, `Header title close`, then in a `gap: space.lg` stack:
- `Field` "Name" (placeholder "Ops email").
- For each visible field (`spec.showWhen?.(values) ?? true`): kind `text`, `secret`, `number`, `multiline` render `Field` (secret: `secureTextEntry`, `autoCapitalize="none"`, `autoCorrect={false}`; number: `keyboardType="number-pad"`; keyboard `url` or `email` map to `keyboardType`; mono from spec; multiline: `multiline`, `numberOfLines={5}`, `textAlignVertical="top"`; `error={errors[key]}`, `help` from the spec; text inputs also `autoCapitalize="none"`, `autoCorrect={false}`). Kind `switch`: a row like the channel switches in `monitor/new.tsx` (label `Text`, `Switch` with `accessibilityLabel`, `trackColor={{ true: t.up, false: t.line }}`) with the help as a caption below. Kind `choice`: `SegmentedControl` with `label` and the options.
- A `Text variant="caption" tone="secondary"` "Use for new monitors" switch row bound to `isDefault`, and a switch row "Use for all current monitors" bound to `applyExisting` (state starts false, help "Turns this channel on for every monitor you have now").
- Footer: the result line (test result in `tone="up"`, an error in `tone="down"`, caption), then `Button variant="secondary" label="Send test"` and `Button label={submitLabel}`. Both validate with `validateChannel` first; on problems set `errors` and return. A test calls `testChannel(request, toNotification(...))` and shows the returned text prefixed "Test sent: " (or just the text when it already says "Sent"); a failure shows `messageOf(error)`. Save calls `saveChannel(request, toNotification(...), channelId)` then `onSaved(id)`. Separate busy flags for test and save. Reset the test result when any value changes (a simple `setResult(null)` in the change handlers).
- A test of an SMTP server that does not answer can take until the app's request timeout (about 15 seconds). Show the loading state on the button for that whole time and do nothing else.

**`mobile/src/app/channel/new.tsx`:** step 1 lists `CHANNEL_TYPES` as `Card` rows exactly like the type picker in `monitor/new.tsx` (`Header title="New channel" close`, an intro `Text` "Where should alerts go?" and caption "Pick a type. You can test it before you save."), with these phosphor icons: Brevo and smtp `EnvelopeSimple`, teams `MicrosoftTeamsLogo`, webhook `WebhooksLogo`. Check the installed `phosphor-react-native` for these names (`grep -l "MicrosoftTeamsLogo" node_modules/phosphor-react-native/lib/typescript/icons/*.d.ts` or the package's `lib` folder); use `Chat` and `Globe` if one is missing and say so. Step 2 renders `ChannelForm` with `initialName=""`, `defaultValues(type)`, `initialIsDefault={false}`, `channelId={null}`, `submitLabel="Save channel"`, `onSaved={(id) => router.replace({ pathname: "/channel/[id]", params: { id: String(id) } })}`.

**`mobile/src/app/channel/edit.tsx`:** param `id`. Find the channel in `useApp((s) => s.channels)`. When not found, or its type is not editable (`isEditableChannelType`), render a `Screen` with `Header` and an `EmptyState` (icon `BellRinging`) "This channel cannot be edited here" / "Edit it on the web app. You can still test and delete it." Otherwise `ChannelForm` with `initialName={channel.name}`, `valuesFromConfig(type, channel.config)`, `initialIsDefault={channel.isDefault}`, `base={channel.config}`, `channelId={channel.id}`, `submitLabel="Save changes"`, `onSaved={() => router.back()}`. Compute the initial values once (`useMemo` keyed on the channel id) so a `notificationList` push while typing does not reset the form.

- [ ] **Step 1:** write the three files. **Step 2:** `npx tsc --noEmit`, `CI=1 npx expo lint` clean.

### Task 4: The channel screen, the Alerts tab, routes

**`mobile/src/app/channel/[id].tsx`.** Param `id`. The channel comes from the store; when it disappears (deleted, or on another device) go back, as `monitor/[id].tsx` does. Use `Screen` (not scroll) with a `FlatList` of monitors so a long list is virtualized, `ListHeaderComponent` holding the rest. Content:
1. `Header title={channel.name}`.
2. A `Card`: `Text` headline with `channelTypeLabel(channel.type)`, caption "Used for new monitors" when `isDefault`, caption "Created automatically when you registered this phone. It cannot be edited." for `MobilePush`.
3. A caption "Monitors using this channel" and the list. Each row: monitor name (one line), a `Switch` (`accessibilityLabel` `` `${monitor.name} uses ${channel.name}` ``), on when `monitor.notificationIDList?.[String(channel.id)] === true`. Changing it calls `setMonitorChannel(request, monitor.id, channel.id, on)` from `@/core/monitors/edit`; the row is disabled while its call runs (a `Set<number>` state), and an error is shown in an error line above the list (`messageOf`). The store updates itself when the server pushes `updateMonitorIntoList`. Empty list: `Text tone="tertiary"` "You have no monitors yet." Group monitors are listed like the others.
4. Buttons: `Send test` (secondary; `testChannel(request, { ...channel.config, name: channel.name })`, the result line like the form, error `tone="down"`, success `tone="up"` with the returned text); `Edit` (secondary, only for editable types, pushes `/channel/edit` with `id`); `Delete channel` (`variant="danger"`, hidden for `MobilePush`), which opens `Alert.alert("Delete this channel?", "Monitors stop sending alerts through it. This cannot be undone.", [Cancel, Delete (destructive)])` and on confirm calls `deleteChannel` then `router.back()`, errors in the error line.

**`mobile/src/app/(tabs)/alerts.tsx`:** each channel row becomes a `Pressable` (`accessibilityRole="button"`, label `` `${channel.name}, ${channelTypeLabel(channel.type)}` ``) that does `router.push({ pathname: "/channel/[id]", params: { id: String(channel.id) } })`, showing the name, `channelTypeLabel(...)` (replace the local `TYPE_LABEL`) and ", default" as now, plus a `CaretRight` icon at the right. Add `<Button variant="secondary" label="Add channel" onPress={() => router.push("/channel/new")} />` under the list, and change the empty text to "No channels yet. Add one to get alerts by email, Teams or webhook." Keep everything else on the screen exactly as it is (readiness card, other logic). Use `useRouter` from `expo-router`.

**`mobile/src/app/_layout.tsx`:** register `<Stack.Screen name="channel/[id]" />`, `<Stack.Screen name="channel/new" options={{ presentation: "modal" }} />`, `<Stack.Screen name="channel/edit" options={{ presentation: "modal" }} />` in the signed-in group.

- [ ] **Step 1:** write the changes. **Step 2:** `npx tsc --noEmit`, `CI=1 npx expo lint`, `npx jest`: clean, totals not below the totals after Task 2.

## Final verification

- [ ] `npx jest` (copy suites and test totals), `npx tsc --noEmit`, `CI=1 npx expo lint` in `mobile/`.
- [ ] `grep -rnP "[\x{2013}\x{2014}]" mobile/src` prints nothing.
- [ ] Confirm no hex colors were added to components (`grep -rn "#[0-9A-Fa-f]\{6\}" mobile/src/features mobile/src/app`).
- [ ] Report in the format of the ground rules file. Say plainly: the Phone push channel has no Delete button (a deleted one would be recreated by the next registration), copy to clipboard is not available (no clipboard module installed), nothing ran on a phone.
