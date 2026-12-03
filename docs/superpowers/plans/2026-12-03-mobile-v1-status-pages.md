# Status pages in the app: Implementation Plan

> **For agentic workers:** Implement task by task, in order. Steps use checkbox (`- [ ]`) syntax. Read `docs/superpowers/plans/2026-12-03-mobile-v1-ground-rules.md` first; it binds this plan. Pure logic is test-driven: write the tests, see them fail, then implement. Screens cannot be unit tested here; they must pass typecheck and lint.

**Goal:** Build the Pages tab of `docs/mobile-app-ui-design.md` section 3: a native view of a status page (overall banner, pinned update, groups, 24 h uptime, last 45 checks, "Updated hh:mm", pull to refresh), create a page, edit its title, theme and monitors, post, edit, resolve and unpin an update, share the link, delete a page.

**Architecture:** Reading goes through the two public REST routes (`GET /api/status-page/:slug` and `GET /api/status-page/heartbeat/:slug`), which need no login. Writing goes through the socket events of `server/socket-handlers/status-page-socket-handler.js`. All logic is in pure modules under `mobile/src/core/pages/` that take a `Requester` or a `fetch`, so it is tested without a server. Screens are thin.

**Tech stack:** Expo SDK 58, Expo Router, TypeScript strict, zustand, jest with `jest-expo`.

## Server facts (verified in the source, read the files again if in doubt)

- `addStatusPage(title, slug, cb)`: trims, lowercases the slug, rejects an empty title or slug and a slug that does not match `^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$`; a duplicate slug fails at the database. Creates the page with `theme: "auto"`. Replies `{ ok, slug }`.
- `getStatusPage(slug, cb)` (login needed) replies `{ ok, config }`. `config` is the page's `toJSON()`: `id, slug, title, description, icon, theme, autoRefreshInterval, published, showTags, domainNameList (array), customCSS, footerText, showPoweredBy, analyticsId, analyticsScriptUrl, analyticsType, showCertificateExpiry, showOnlyLastHeartbeat, rssTitle`. It does **not** include the groups.
- `saveStatusPage(slug, config, imgDataUrl, publicGroupList, cb)` copies every one of those config fields onto the page. Traps: `imgDataUrl` must be a string (it calls `.startsWith`), pass the existing `config.icon` to keep the logo; `config.domainNameList` must be an array; `config.analyticsType` must be `null` or one of google, umami, plausible, matomo, rybbit (`undefined` throws "Invalid analytics type"); `config.slug` must be valid. For each group: an entry with an `id` is looked up as a group of this page and **a stale or foreign id dereferences null and fails**, an entry without `id` is created; its monitors are replaced from `group.monitorList` (`{ id, sendUrl?, url? }`; `url` is stored as the custom link when it is defined); groups not in the list are deleted. It calls `apicache.clear()`. Reply `{ ok, publicGroupList }`.
- Existing group ids come **only** from the public route `GET /api/status-page/:slug` (`publicGroupList`: `[{ id, name, weight, monitorList: [{ id, name, sendUrl, type, url? }] }]`).
- `postIncident(slug, { title, content, style }, cb)` creates a pinned, active update and does **no validation**; the app validates. With `incident.id` it edits instead. Reply `{ ok, incident }` where `incident` is `{ id, style, title, content, pin, active, createdDate, lastUpdatedDate, status_page_id }`. `editIncident(slug, incidentId, { title, content, style, pin }, cb)` validates title and content, keeps `pin` unless it is `false`, and falls back to style `warning` when the style is not one of `info, warning, danger, primary, light, dark`; reply `{ ok, incident }`. `resolveIncident(slug, incidentId, cb)` sets `active` and `pin` to false, reply `{ ok, incident }`. `unpinIncident(slug, cb)` unpins every pinned update of the page, reply `{ ok }`. `deleteStatusPage(slug, cb)` removes the page, its updates and groups.
- **Only `saveStatusPage` and `deleteStatusPage` clear the server's response cache.** The two public routes are cached for 5 minutes (page) and 1 minute (heartbeats) by `apicache`, so after posting or resolving an update the public route can serve the old one. The cache is bypassed when the request carries the header `x-apicache-bypass` (any value). **The app sends that header on every public request**, so the screen is always current and pull to refresh does something. The "Updated hh:mm" label still tells the user when the data was fetched.
- **The server never re-sends `statusPageList` after add, save or delete** (it only sends it at login). The app store must update its own list from the replies.
- Public heartbeat route reply: `{ heartbeatList: { "<monitorId>": [{ status, time, msg, ping }] oldest first, up to 100 }, uptimeList: { "<monitorId>_24": 0.9983 } }`. Errors from the public routes are HTTP 404 `{ status: "fail", msg }` or 403 `{ status: "fail", msg }`; successful replies have no `ok` field.
- Status codes of a beat: 0 down, 1 up, 2 pending, 3 maintenance (`mobile/src/shared/status.ts`).
- The web app is the reference for saving: `save()` in `src/pages/StatusPage.vue` sends `config` as loaded, `imgDataUrl`, and the group list as loaded plus edits. The theme values are `auto`, `light`, `dark`.
- The word "incident" means an outage everywhere in the app. Status page announcements are called "updates" in the UI and `PageUpdate` in the code.

## Decisions (do not reopen)

- Banner rule mirrors `StatusPage.overallStatus` in `server/model/status_page.js`: take the last check of each monitor shown on the page; no checks at all gives "No monitors yet"; any maintenance gives "Under maintenance"; every monitor up gives "All systems operational"; no monitor up gives "Major outage"; otherwise "Partial outage". A pending check counts as not up, as on the server.
- Adding monitors to a page: new monitors go into the group named "Services" when one exists, else into a new group "Services" added after the existing groups; with no groups the new group is the only one. Unselected monitors are removed from every group; a group left empty is dropped. Existing groups keep their ids, names and order, and each kept monitor keeps its `sendUrl` and `url`.
- "Critical" in the update form is the server style `danger`. Styles `primary`, `light`, `dark` (set on the web) are shown with their own name and, when edited in the app, start as Info in the segmented control.
- No "copy link" button: no clipboard module is installed and none may be added. The link is shown as selectable text and "Share link" opens the system share sheet, which has Copy.
- New pages preselect no monitors, so nothing becomes public by accident.
- Reserved route names: the view screen lives under `status-page/[slug]` and the forms under `status-form/`, so a page whose slug is `new` still opens.

---

## File map

| File | Action | Responsibility |
|---|---|---|
| `mobile/src/core/pages/types.ts` | Create | Public and config types |
| `mobile/src/core/pages/publicClient.ts` (+ test) | Create | The two public routes |
| `mobile/src/core/pages/overview.ts` (+ test) | Create | Banner, health, counts, uptime, pinned update, labels |
| `mobile/src/core/pages/edit.ts` (+ test) | Create | Slug, validation, group merge, save config, update styles |
| `mobile/src/core/pages/api.ts` (+ test) | Create | Socket calls over a `Requester` |
| `mobile/src/core/app/appStore.ts` (+ test) | Modify | `upsertStatusPage`, `removeStatusPage` |
| `mobile/src/ui/format.ts` (+ test) | Modify | `formatClock` |
| `mobile/src/ui/SparkBars.tsx` | Modify | Accept beats without a monitor id |
| `mobile/src/ui/Screen.tsx` | Modify | Optional pull to refresh |
| `mobile/src/features/pages/usePublicPage.ts` | Create | Load and reload one page |
| `mobile/src/features/pages/PageBody.tsx` | Create | Banner, update, groups, "Updated" |
| `mobile/src/features/pages/MonitorPicker.tsx` | Create | Switch list of monitors, shared by new and edit |
| `mobile/src/app/(tabs)/pages.tsx` | Modify | List with state, New page, refresh |
| `mobile/src/app/status-page/[slug].tsx` | Create | View and actions |
| `mobile/src/app/status-form/new.tsx` | Create | Create |
| `mobile/src/app/status-form/edit.tsx` | Create | Edit title, theme, monitors |
| `mobile/src/app/status-form/update.tsx` | Create | Post or edit an update |
| `mobile/src/app/_layout.tsx` | Modify | Register the four routes |

---

# Part 1: core logic

### Task 1: Types and the public client

**`mobile/src/core/pages/types.ts`** (types only, no logic):

```ts
export interface PublicBeat { status: number; time: string; msg?: string | null; ping?: number | null }
export interface PublicMonitor { id: number; name: string; type?: string; sendUrl?: boolean; url?: string }
export interface PublicGroup { id?: number; name: string; weight?: number; monitorList: PublicMonitor[] }
export interface PageUpdate {
    id: number; style: string; title: string; content: string; pin: boolean; active: boolean;
    createdDate: string | null; lastUpdatedDate: string | null;
}
export interface PublicPageConfig { slug: string; title: string; description?: string | null; icon?: string | null; theme: string; published?: boolean }
export interface PublicPage { config: PublicPageConfig; incidents: PageUpdate[]; publicGroupList: PublicGroup[] }
export interface PublicHeartbeats { heartbeatList: Record<string, PublicBeat[]>; uptimeList: Record<string, number> }
/** The full config the server's saveStatusPage needs, kept opaque so unknown fields round-trip */
export type PageConfig = { slug: string; title: string; theme: string; icon?: string | null; [key: string]: unknown };
/** A group as `saveStatusPage` takes it */
export interface SaveGroup { id?: number; name: string; monitorList: { id: number; sendUrl?: boolean; url?: string }[] }
export type PageTheme = "auto" | "light" | "dark";
export type UpdateStyle = "info" | "warning" | "danger";
```

**`mobile/src/core/pages/publicClient.ts`:**

```ts
export function createPublicPageClient(serverUrl: string, fetchImpl: typeof fetch = fetch): {
    getPage(slug: string): Promise<PublicPage>;
    getHeartbeats(slug: string): Promise<PublicHeartbeats>;
};
```

Both do `GET ${serverUrl}/api/status-page/${encodeURIComponent(slug)}` (and `/heartbeat/${...}` for the second) with the header `x-apicache-bypass: 1`. Errors, as `ApiError` from `@/core/api/socketClient`: a thrown fetch gives `ApiError("Can't reach the server. Check the address and your connection.", "network")`; HTTP 404 gives `ApiError("This status page was not found", "server")`; any other non-2xx gives `ApiError(<body.msg or "The request failed (<status>)">, "server")`. Use the same JSON-body-may-be-missing care as `mobileRest.ts`.

- [ ] **Step 1: `publicClient.test.ts`** with a fake `fetch` (`jest.fn`): URL and headers of both calls, slug encoding (`"a b"` becomes `a%20b`), parsed result, network failure, 404, 403 with a `msg`, 500 with a non-JSON body.
- [ ] **Step 2:** `npx jest src/core/pages/publicClient` fails (module missing). **Step 3:** implement. **Step 4:** passes.

### Task 2: Overview logic `mobile/src/core/pages/overview.ts`

```ts
import type { MonitorHealth } from "../store/monitorState";

export type BannerKind = "none" | "operational" | "partial" | "major" | "maintenance";
export interface Banner { kind: BannerKind; label: string }

/** Health of one monitor from its checks, oldest first: "unknown" without checks, else by the last status. */
export function healthOf(beats: Pick<PublicBeat, "status">[] | undefined): MonitorHealth;
export function overallBanner(groups: PublicGroup[], heartbeatList: Record<string, PublicBeat[]>): Banner;
/** Number of monitors shown on the page, counting a monitor once per group it is in. */
export function monitorCount(groups: PublicGroup[]): number;
/** 24 h uptime as a fraction, or undefined when the server sent none */
export function uptime24(uptimeList: Record<string, number>, monitorId: number): number | undefined;
/** The update shown at the top: the first one that is pinned and active, else null */
export function pinnedUpdate(updates: PageUpdate[]): PageUpdate | null;
export function themeLabel(theme: string): string;        // "Auto", "Light", "Dark", else the raw value capitalised
export function updateStyleLabel(style: string): string;  // info "Info", warning "Warning", danger "Critical", else capitalised raw
```

Banner labels: none "No monitors yet", operational "All systems operational", partial "Partial outage", major "Major outage", maintenance "Under maintenance". `healthOf` maps 0 down, 1 up, 2 pending, 3 maintenance, anything else unknown. A monitor with no checks is ignored by `overallBanner` (the server also only counts monitors that have a heartbeat).

- [ ] **Step 1: `overview.test.ts`:** each banner outcome (one group with three monitors: all up; one down and two up; all down; one maintenance among ups; no monitors; monitors without checks; pending among ups gives partial; a monitor shown in two groups is counted once per group by `monitorCount`); `healthOf` for each status and for undefined and empty; `uptime24` lookup of `"7_24"`; `pinnedUpdate` picks the first pinned and active, ignores pinned but inactive, and unpinned; the two label functions including an unknown value.
- [ ] **Step 2:** fails. **Step 3:** implement. **Step 4:** passes.

### Task 3: Edit logic `mobile/src/core/pages/edit.ts`

```ts
export const PAGE_THEMES: { value: PageTheme; label: string }[];          // Auto, Light, Dark
export const UPDATE_STYLES: { value: UpdateStyle; label: string }[];      // Info, Warning, Critical
export const SERVICES_GROUP = "Services";

/** "Payments status" becomes "payments-status": lower case letters and digits, single hyphens, no hyphen at the ends, at most 40 characters. */
export function slugFromTitle(title: string): string;
/** Lower-case and trim an address typed by the user. */
export function normalizeSlug(value: string): string;
export function validateNewPage(input: { title: string; slug: string }): { title?: string; slug?: string };
export function validateUpdate(input: { title: string; content: string }): { title?: string; content?: string };
/** Groups for `saveStatusPage` after the user picked `selected` monitors. See the decisions section. */
export function selectMonitors(groups: PublicGroup[], selected: number[]): SaveGroup[];
/** The ids of every monitor in the groups */
export function selectedIds(groups: PublicGroup[]): number[];
/** The config to save: `config` with the edited title and theme, and the two fields the server cannot accept as undefined fixed. */
export function buildSaveConfig(config: PageConfig, changes: { title?: string; theme?: PageTheme }): PageConfig;
/** `config.icon` when it is a string, else "". Always a string, as saveStatusPage requires. */
export function iconFor(config: PageConfig): string;
```

Rules:
- `validateNewPage`: empty title after trim gives `title: "Enter a title"`; empty slug `slug: "Enter an address"`; a slug (after `normalizeSlug`) that does not match `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` gives `slug: "Use lowercase letters, numbers and single hyphens"`.
- `validateUpdate`: empty title gives "Enter a title", empty content "Enter a message".
- `selectMonitors` as in the decisions. Output entries are `{ id }` plus `sendUrl` and `url` only when they are defined on the input monitor. Output groups carry `id` only when the input group had one. Do not mutate the input.
- `buildSaveConfig` returns a new object: `{ ...config, title: changes.title?.trim() ?? config.title, theme: changes.theme ?? config.theme, analyticsType: config.analyticsType ?? null, domainNameList: Array.isArray(config.domainNameList) ? config.domainNameList : [] }`. All other keys are kept untouched.

- [ ] **Step 1: `edit.test.ts`:** `slugFromTitle` ("Payments status" to "payments-status", "  Kestrel & Co.  " to "kestrel-co", "Über uptime" to "ber-uptime" (non letters dropped, document it), "" to "", a 60 character title is cut to 40 without a trailing hyphen); `normalizeSlug`; both validators for every message and the valid case; `selectMonitors`: existing groups "Core" (id 4, monitors 1 and 2, monitor 2 with `sendUrl: true, url: "https://api.example.com"`) and "Edge" (id 9, monitor 3): selecting 1, 2, 3 keeps both groups and fields; selecting 1 only drops monitor 2 and 3 and drops the empty group "Edge"; selecting 1, 2, 3, 8 adds a group "Services" without id holding 8 after "Edge"; with an existing group named "Services" the new monitor is appended to it; with no groups and selection 5, 6 the result is a single "Services" group without id; with no groups and no selection the result is `[]`; the input is not mutated; `selectedIds`; `buildSaveConfig` (title trimmed, theme changed, unknown keys such as `footerText` kept, `analyticsType: undefined` becomes `null`, a missing `domainNameList` becomes `[]`, original not mutated); `iconFor` for a string, null and missing.
- [ ] **Step 2:** fails. **Step 3:** implement. **Step 4:** passes.

### Task 4: Socket calls, store actions, small UI helpers

**`mobile/src/core/pages/api.ts`** (all take `request: Requester` from `@/core/api/socketClient`):

```ts
import type { StatusPageSummary } from "../api/connection";

export interface CreatePageInput { title: string; slug: string; theme: PageTheme; monitorIds: number[] }
/**
 * addStatusPage, then getStatusPage, then (when monitors were chosen or the theme is not the default) saveStatusPage
 * with the merged config and one "Services" group. If the page was created but the second step fails, it does not throw:
 * it returns the page and a `warning` the screen shows.
 * @throws Error from `addStatusPage` or `getStatusPage` (nothing was created, or the page exists but cannot be read)
 */
export async function createStatusPage(request: Requester, input: CreatePageInput): Promise<{ page: StatusPageSummary; warning: string | null }>;
/** getStatusPage: the full config for saving */
export async function loadPageConfig(request: Requester, slug: string): Promise<PageConfig>;
/** Fresh config plus the given groups, saved. `groups` come from the public route. @returns the saved summary */
export async function saveStatusPageEdits(
    request: Requester,
    slug: string,
    groups: PublicGroup[],
    edits: { title: string; theme: PageTheme; selected: number[] }
): Promise<StatusPageSummary>;
export async function deleteStatusPage(request: Requester, slug: string): Promise<void>;
export async function postPageUpdate(request: Requester, slug: string, input: { title: string; content: string; style: UpdateStyle }): Promise<PageUpdate>;
export async function editPageUpdate(request: Requester, slug: string, id: number, input: { title: string; content: string; style: UpdateStyle }): Promise<PageUpdate>;
export async function resolvePageUpdate(request: Requester, slug: string, id: number): Promise<PageUpdate>;
export async function unpinPageUpdates(request: Requester, slug: string): Promise<void>;
```

Details: events and argument order exactly as in the server facts. `postPageUpdate` and `editPageUpdate` trim title and content, throw `Error(<first message>)` from `validateUpdate` before calling the server, and return `reply.incident` (throw `Error("The server did not return the update")` when it is missing). `editPageUpdate` sends `{ title, content, style, pin: true }`. `saveStatusPageEdits` loads the config with `loadPageConfig`, builds `buildSaveConfig(config, { title, theme })` and `selectMonitors(groups, selected)`, sends `saveStatusPage(slug, config, iconFor(config), saveGroups)` and returns a summary built from the saved config (`id`, `slug`, `title`, `description`, `icon`, `published`). The summary built in `createStatusPage` uses the config from `getStatusPage` with the final title and theme.

**`mobile/src/core/app/appStore.ts`:** add to `AppState` and the store `upsertStatusPage: (page: StatusPageSummary) => void` (replace the entry with the same `slug`, else append) and `removeStatusPage: (slug: string) => void`. Pure, no socket. Do not touch `emptyData` behavior.

**`mobile/src/ui/format.ts`:** add `formatClock(ms: number): string` returning the local time as `HH:mm` with a leading zero, 24 hour (`String(date.getHours()).padStart(2, "0")` and the same for minutes). Test it with a `new Date(2026, 11, 3, 9, 5).getTime()` giving `"09:05"` (local components, so it is timezone independent).

**`mobile/src/ui/SparkBars.tsx`:** change the prop type to `beats: Pick<Heartbeat, "status" | "time">[]`. No behavior change.

- [ ] **Step 1: tests** `api.test.ts` (fake `request = jest.fn()` returning canned replies by event name): `createStatusPage` happy path (events in order `addStatusPage`, `getStatusPage`, `saveStatusPage` with a config whose `title` and `theme` are set, `iconFor` string, and groups `[{ name: "Services", monitorList: [{ id: 3 }, { id: 5 }] }]`), no save when no monitors and the theme is `auto`, save when only the theme changed, `addStatusPage` failure throws and nothing else is called, a failing `saveStatusPage` returns `warning` with the server message and still returns the page; `saveStatusPageEdits` sends the freshly loaded config merged with the edits and the merged groups, and `iconFor`; update calls (arguments, trimming, validation error thrown without a server call, `pin: true`, missing incident throws); `resolve`, `unpin`, `delete`. Add the `appStore.test.ts` cases (upsert replaces by slug, appends a new one, remove drops by slug) and the `formatClock` test.
- [ ] **Step 2:** the new tests fail. **Step 3:** implement. **Step 4:** pass; then the whole `npx jest`, `npx tsc --noEmit`, `CI=1 npx expo lint` clean.

---

# Part 2: screens

### Task 5: Shared pieces and the Pages tab

**`mobile/src/ui/Screen.tsx`:** add optional props `onRefresh?: () => void` and `refreshing?: boolean`. When `scroll` and `onRefresh` are set, pass `refreshControl={<RefreshControl refreshing={refreshing === true} onRefresh={onRefresh} tintColor={t.textSecondary} />}` to the `ScrollView`. Nothing else changes.

**`mobile/src/features/pages/usePublicPage.ts`:**

```ts
export function usePublicPage(slug: string, refreshKey?: number): {
    page: PublicPage | null;
    beats: PublicHeartbeats | null;
    loading: boolean;          // first load, no data yet
    refreshing: boolean;       // a reload while data is shown
    error: string | null;
    updatedAt: number | null;  // ms, when the data was last fetched successfully
    reload: () => Promise<void>;
};
```

Builds the client once with `createPublicPageClient(session.serverUrl)` (`useMemo` on the server url, from `useApp((s) => s.session)`). Loads page and heartbeats with `Promise.all` on mount and whenever `slug` or `refreshKey` change. A failed reload keeps the old data and sets `error`. Guard against setting state after unmount or after the slug changed (a local `cancelled` flag in the effect). Do not call `Date.now()` during render: set `updatedAt` inside the async function.

**`mobile/src/features/pages/MonitorPicker.tsx`:** `MonitorPicker({ selected, onChange }: { selected: number[]; onChange: (ids: number[]) => void })`. Lists the app's monitors (`useApp((s) => s.monitorState.monitors)`, type not `group`, sorted by name case-insensitively) as rows of a `Card`: name on one line and a `Switch` (`accessibilityLabel` `` `${name} on the page` ``, `trackColor={{ true: t.up, false: t.line }}`). Empty: `Text tone="tertiary"` "You have no monitors yet. Add one first." Same visual style as the channel switches in `mobile/src/app/monitor/new.tsx`.

**`mobile/src/features/pages/PageBody.tsx`:** `PageBody({ page, beats, updatedAt, onEditUpdate, onResolveUpdate, onUnpinUpdate, updateBusy }: {...})` renders, in a vertical stack:
1. The banner `Card` from `overallBanner`: tint `warn` for partial and maintenance, `down` for major, none otherwise; a `StatusDot` (up for operational, pending for partial and maintenance, down for major, unknown for none) and the label as `Text variant="title" weight="medium"`.
2. The pinned update (`pinnedUpdate(page.incidents)`) as a `Card` with `tint` `down` for `danger`, `warn` for `warning`, none otherwise: the style label (caption, `updateStyleLabel`), the title (headline), the content (body, selectable), and a row of three small buttons "Edit", "Mark resolved", "Unpin" (`variant="secondary"`, disabled while `updateBusy`) calling the callbacks. Render the update's `createdDate` as `timeAgo(...)` in the caption.
3. For each group: its name as a caption `tone="secondary"` and a `Card` of rows. A row: `StatusDot state={healthOf(beats list)}`, the monitor name (headline, one line), on the right the 24 h uptime (`formatUptime`, mono caption) and below the name `SparkBars beats={list} count={45}` (it needs a wrapper `View` with `overflow: "hidden"`; 45 bars of 2 points plus gaps fit a 320 point screen, if not, use `count={30}` on narrow screens and say so). `accessibilityLabel` per row: `` `${name}, ${health word}, ${uptime} uptime` `` (use `healthLabel` from `@/ui/StatusDot`). An empty group list shows `Text tone="tertiary"` "No monitors on this page yet."
4. A caption "Updated {formatClock(updatedAt)}" when `updatedAt` is not null.

**`mobile/src/app/(tabs)/pages.tsx`:** keep the `FlatList` structure and the `Screen padded={false}`. Add a "New page" `Button` in the header block under the title (`router.push("/status-form/new")`), `refreshing` and `onRefresh` on the `FlatList` which bump a `refreshKey` state passed to each row, and replace the row with a `PageRow` component (same file): the row is a `Pressable` (role button, label `` `${title}, ${banner label}` ``) that pushes `{ pathname: "/status-page/[slug]", params: { slug } }`; content: title (headline, one line), address `/status/${slug}` (mono caption), a line with a `StatusDot` and the banner label and `` `${monitorCount} monitors` `` (caption; "1 monitor" singular) taken from `usePublicPage(slug, refreshKey)`; while loading show a `Skeleton` line; on error show the caption "Can't load this page's state". A share `Pressable` at the right (phosphor `ShareNetwork` icon, 44 point target, `accessibilityLabel` `` `Share ${title}` ``) calls `Share.share({ message: `${serverUrl}/status/${slug}` })` from `react-native` (ignore a rejected promise). Empty state: icon `Globe`, title "Show your status to customers", description "Create a page that lists the monitors you choose.", child `Button` "Create a status page". Remove the "opens in the browser" behavior and the `expo-web-browser` import from this file.

- [ ] **Step 1:** write the files. **Step 2:** `npx tsc --noEmit`, `CI=1 npx expo lint` clean.

### Task 6: View, create, edit and update screens, routes

**`mobile/src/app/status-page/[slug].tsx`.** Param `slug`. `usePublicPage(slug)`, `Screen scroll edges={["top", "bottom"]} onRefresh={reload} refreshing={refreshing}`, `Header title={page?.config.title ?? "Status page"}`. States: loading shows three `Skeleton` blocks; an error with no data shows the error (tone down) and "Try again"; an error with data shows a caption line above the content ("Can't reach your server. Showing the last data."). Content: `PageBody`. Under it:
- The link as selectable mono text `${serverUrl}/status/${slug}` (`selectable`), and `Button variant="secondary" label="Share link"` that calls `Share.share({ message: link })`.
- `Button label="Post an update"` that pushes `{ pathname: "/status-form/update", params: { slug } }`; `Button variant="secondary" label="Edit page"` that pushes `{ pathname: "/status-form/edit", params: { slug } }`; `Button variant="danger" label="Delete page"` that opens `Alert.alert("Delete this page?", "The page and its updates are removed. Your monitors are not deleted. This cannot be undone.", [Cancel, Delete (destructive)])` and on confirm calls `deleteStatusPage`, then `removeStatusPage(slug)` from the store, then `router.back()`; errors shown in an error line.
- The pinned update callbacks: Edit pushes `/status-form/update` with params `slug`, `id` (String), `title`, `content`, `style`; Mark resolved calls `resolvePageUpdate` then `reload()`; Unpin calls `unpinPageUpdates` then `reload()`; both set `updateBusy` and show errors in the error line.
- Reload on returning to the screen: `useFocusEffect` that calls `reload()` except on the first focus (track the first focus with a ref that is only read and written inside the effect).

**`mobile/src/app/status-form/new.tsx`** (modal route). Fields (plain `useState`): `Field` "Title" (placeholder "Payments status"); `Field` "Address" (`autoCapitalize="none"`, mono) that follows `slugFromTitle(title)` until the user edits it (track a `slugTouched` boolean), with `help` `` `${serverUrl}/status/${slug}` ``; `SegmentedControl` "Theme" from `PAGE_THEMES`; a caption "Monitors to show" with `MonitorPicker` and the help "Nothing is public until you pick monitors." On "Create page": `normalizeSlug`, `validateNewPage` (field errors under the fields), then `createStatusPage(request, { title, slug, theme, monitorIds })`; on success `upsertStatusPage(result.page)` and `router.replace({ pathname: "/status-page/[slug]", params: { slug } })`; when `result.warning` is set, show it as the message of an `Alert.alert("Page created", result.warning)` before navigating. Errors from the server (for example a taken address) show as the error line above the button. Footer button label "Create page".

**`mobile/src/app/status-form/edit.tsx`** (modal route). Param `slug`. Load in parallel on mount: `loadPageConfig(request, slug)` and `createPublicPageClient(serverUrl).getPage(slug)`; skeleton while loading, error plus "Try again" on failure. Form: `Field` "Title", `SegmentedControl` "Theme", `MonitorPicker` with `selected` starting at `selectedIds(page.publicGroupList)`. The address is not editable here (say so in a caption: "The address cannot be changed here"). "Save changes": re-fetch the groups (`getPage`) and call `saveStatusPageEdits(request, slug, groups, { title, theme, selected })`, then `upsertStatusPage(summary)` and `router.back()`. Validation: empty title gives the field error "Enter a title". Note in the screen's file a one-line comment: a monitor added to the page on the web between opening and saving is removed, because only the picked monitors are kept.

**`mobile/src/app/status-form/update.tsx`** (modal route). Params `slug` and optional `id`, `title`, `content`, `style` (all strings; `useLocalSearchParams`). Editing when `id` is present. Fields: `Field` "Title", `Field` "Message" (multiline, `numberOfLines={5}`, `textAlignVertical="top"`), `SegmentedControl` "Style" from `UPDATE_STYLES` (initial: the given style when it is one of info, warning, danger, else `info`). Header title "Post an update" or "Edit update". Footer button "Post update" or "Save update". On submit: `validateUpdate` for field errors, then `postPageUpdate` or `editPageUpdate`, then `router.back()` (the view screen reloads on focus).

**`mobile/src/app/_layout.tsx`:** register `<Stack.Screen name="status-page/[slug]" />`, and `<Stack.Screen name="status-form/new" options={{ presentation: "modal" }} />`, `<Stack.Screen name="status-form/edit" options={{ presentation: "modal" }} />`, `<Stack.Screen name="status-form/update" options={{ presentation: "modal" }} />` in the signed-in group.

- [ ] **Step 1:** write the files. **Step 2:** `npx tsc --noEmit`, `CI=1 npx expo lint`, `npx jest`: clean, totals not below the totals after Task 4.

## Final verification

- [ ] `npx jest` (copy suites and test totals), `npx tsc --noEmit`, `CI=1 npx expo lint` in `mobile/`.
- [ ] `grep -rnP "[\x{2013}\x{2014}]" mobile/src` prints nothing; `grep -rn "#[0-9A-Fa-f]\{6\}" mobile/src/features mobile/src/app` prints nothing.
- [ ] `expo-web-browser` is no longer imported in `pages.tsx` (leave the dependency in `package.json`; it may be used elsewhere, check with grep and report).
- [ ] Report in the format of the ground rules file. Say plainly: there is no copy button (no clipboard module), nothing ran on a phone, the screens' look was not seen, the 45-bar row width on a 320 point screen was not measured.
