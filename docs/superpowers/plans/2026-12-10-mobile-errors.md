# Error tracking in the mobile app

> **For agentic workers:** one task per agent, in order. Read this whole file, then `docs/superpowers/plans/2026-12-03-mobile-v1-ground-rules.md` (its rules apply, with the differences below).

**Goal:** the mobile app can do what the web error pages do: list and triage issues, read one issue, manage error projects, set up an app, and open an issue from its push alert.

**Behaviour reference:** `docs/error-tracking.md`, `server/socket-handlers/error-socket-handler.js`, `server/errors/store.js`, `server/errors/projects.js`, `src/pages/Error*.vue`, `src/components/errors/`. Where this plan is silent, do what the web page does.

**Not built anywhere, do not add:** assignees, priority, releases page, tracing, replay.

## Differences from the ground rules

- Work only in the worktree `.claude/worktrees/mobile-errors` (branch `feat/mobile-error-tracking`). Do not commit or push.
- `node_modules` and `mobile/node_modules` are symlinks to the main checkout. Never run `npm install` or delete them.
- One test file or folder at a time, `--maxWorkers=1`, with `nice`.
- Modals and pickers use React Native `Modal`. Copying text uses `Share.share` and `selectable` text; `expo-clipboard` is not installed.
- All event data is untrusted: render it only inside `Text`, never open a URL from it without a press that shows the URL.

## Shared code

`src/util-error-platforms.js` (`PLATFORMS`, `platformOf`, `setupFor`, `agentPrompt`) and `src/util-error-report.js` (`fixPrompt`, `issueMarkdown`) are imported, not copied. Create `mobile/metro.config.js` (Expo default config plus `watchFolders` for `../src`) and `mobile/src/core/errors/shared.ts`, the only file that imports them, re-exporting with TypeScript types (add a `.d.ts` if `tsc` needs one). It must work in jest, `tsc` and `expo export`. If importing across the root cannot be made to work in all three, copy the two files into `mobile/src/shared/` and add a jest test that fails when a copy differs from its source.

## Types (`mobile/src/core/errors/types.ts`)

Use exactly these names.

```ts
export type IssueStatus = "unresolved" | "resolved" | "ignored";
export type IssueAction = IssueStatus | "delete";
export type IssueSort = "lastSeen" | "firstSeen" | "events" | "users";
export interface IssueFilter { status: IssueStatus | "all"; projectId?: number; monitorId?: number; environment?: string; search?: string; hours?: number; sort: IssueSort; trend: "24h" | "14d"; }
export interface Issue { id: number; projectId: number; projectName: string; projectPlatform: string; title: string; type: string; value: string; handled: boolean; culprit: string; level: string; platform: string; environment: string; status: IssueStatus; regressed: boolean; count: number; users: number; firstSeen: string; lastSeen: string; firstRelease: string; lastRelease: string; trend: number[]; }
export interface Frame { filename: string; abs_path: string; module: string; function: string; lineno?: number; colno?: number; in_app?: boolean; context_line?: string; pre_context: string[]; post_context: string[]; vars?: Record<string, unknown>; }
export interface ExceptionValue { type: string; value: string; module: string; handled: boolean; frames: Frame[]; }
export interface Breadcrumb { category?: string; type?: string; level?: string; message?: string; data?: unknown; timestamp?: number | string; }
export interface ErrorEvent { eventId: string; level: string; platform: string; environment: string; release: string; serverName: string; transaction: string; logger: string; message: string; exceptions: ExceptionValue[]; breadcrumbs: Breadcrumb[]; request: Record<string, unknown> | null; user: Record<string, unknown> | null; tags: Record<string, string>; contexts: Record<string, unknown>; extra: Record<string, unknown>; sdk: string; receivedAt: string; }
export interface TagSummary { key: string; total: number; values: { value: string; count: number }[]; }
export interface Activity { id: number; kind: "first_seen" | "regressed" | "resolved" | "unresolved" | "ignored" | "note"; note: string; time: string; }
export interface IssueDetail { issue: Issue; event: ErrorEvent | null; firstId: number | null; olderId: number | null; newerId: number | null; latestId: number | null; daily: number[]; tags: TagSummary[]; activity: Activity[]; }
export interface ErrorProject { id: number; name: string; slug: string; publicKey: string; hasToken: boolean; monitorId: number | null; notificationIds: number[]; platform: string; alertMode: "new" | "off"; unresolved: number; events: number; lastSeen: string | null; trend: number[]; }
export interface ErrorProjectInput { name: string; platform: string; monitorId: number | null; alertMode: "new" | "off"; notificationIds: number[]; }
```

Check each against `publicIssue`, `publicProject`, `getIssue` and `normalizeEvent`; the server wins, report differences. Times are UTC `YYYY-MM-DD HH:mm:ss`.

## Task 1: data layer and push deep link

Files: `mobile/metro.config.js`, `mobile/src/core/errors/{types,shared,api,view}.ts` with `api.test.ts`, `view.test.ts`, `shared.test.ts`; `mobile/src/core/push/{payload,actions}.ts` and their tests; `mobile/src/core/api/connection.ts` and `core/app/appStore.ts`; `server/errors/alerts.js`, `server/mobile/push-payload.js`, their tests.

- [ ] `api.ts`: one function per socket event, taking a `Requester` first: `listIssues(request, filter)` returns `{ issues, environments }`, `getIssue(request, id, eventRowId?)`, `updateIssues(request, ids, action)`, `addNote(request, id, text)`, `listProjects`, `getProject`, `addProject`, `saveProject`, `resetProjectKey`, `createUploadToken` (returns the string), `deleteProject`. Events and arguments as in the socket handler. Test event name and arguments of each, test first.
- [ ] `view.ts` (pure, tested): `parseServerTime(text): number`; `issueMarks(issue, now)` returning `{ isNew: boolean (first seen under 7 days), regressed, unhandled }`; `newestFirst(exceptions)` reversing both exceptions and frames without mutating; `isLibraryFrame(frame)` (the same rule as `src/components/errors/StackTrace.vue`); `highlights(event)` returning `{ label, value }[]` for environment, release, URL, user, browser, system, device, server, SDK (same sources as `src/pages/ErrorIssue.vue`, empty ones left out); `buildDsn(serverUrl, project)` returning `protocol//publicKey@host[/path]/id`.
- [ ] The server pushes `errorsChanged(projectId)`. Add `errorsVersion: number` to `AppState`, incremented on each event through the connection sink, so screens reload with it in an effect dependency. Test in the existing connection and store tests.
- [ ] Push: server adds `issueId` to the alert `meta` in `alerts.js`; `describeAlert` and `buildAlertSpec` carry it into the payload for kind `error` only, as an optional field. App: `AlertPayload.issueId?: number`; `planAction` opens `/error/<id>` for a notice with a positive integer `issueId`, otherwise as today. Confirm `handler.ts` and `task.ts` keep the field when they show an Android notification. Tests on both sides. Old apps must not break.

## Task 2: issue list and issue screen

Files: `mobile/src/app/(tabs)/errors.tsx`, `mobile/src/app/(tabs)/_layout.tsx`, `mobile/src/app/error/[id].tsx`, `mobile/src/app/_layout.tsx`, components under `mobile/src/features/errors/`, `mobile/src/ui/CountBars.tsx` (small bars from `number[]`, decorative), `mobile/src/ui/OptionSheet.tsx` (a `Modal` list to pick one value).

- [ ] Sixth tab "Errors" after Incidents, a phosphor `Bug` icon. The six labels must not wrap or clip on a 360 point wide screen.
- [ ] List (`FlatList`, pull to refresh, `Skeleton` while loading, `EmptyState` for no projects and for no matches, error text with retry): search, status `SegmentedControl`, chips for project, environment, time range and sort (each opens `OptionSheet`), header action to Projects. Row: level colour plus level word, type and value, culprit, project, last seen, events, users, `CountBars`, marks New, Regressed, Unhandled. Reload on filter change and `errorsVersion`; ignore a reply that arrives after a newer request.
- [ ] Long press starts multi-select: count, resolve, ignore, reopen, delete (confirm with `Alert.alert`), cancel. Android back leaves select mode.
- [ ] Issue screen: everything in the web issue page: type and message, status, resolve, ignore, reopen, delete (confirm), events and users, first and last seen with release, 30 day `CountBars`, first, older, newer and latest event, highlights, stack newest first (in-app frames open, runs of library frames folded), source lines with the failing line marked by more than colour, local variables, breadcrumbs, request, context, extra, tag distribution, activity and add note (1 to 2000 characters), share "Fix prompt" and "Markdown". Handle `event === null` and a deleted or unknown id.

## Task 3: projects, setup, settings, monitor section

Files: `mobile/src/app/error-project/{index,new,[id],edit}.tsx`, registration in `mobile/src/app/_layout.tsx` (`new` and `edit` are modals), components under `mobile/src/features/errors/`, `mobile/src/app/monitor/[id].tsx`.

- [ ] Projects list: name, platform chip, open issues, events, 24 hour `CountBars`, "Finish setup" until the first event, add button.
- [ ] New: platform picker from `PLATFORMS`, name suggested from the platform (do not overwrite what the user typed), alerts new or off, channels with default ones preselected and a warning when none, linked monitor. On success open the setup screen.
- [ ] Project screen: DSN (`buildDsn`), install command and code blocks from `setupFor` (horizontal scroll, selectable, share), share `agentPrompt`, live "Waiting for the first event" that turns into a link to the issues (reload on `errorsVersion`), button to settings.
- [ ] Settings: same fields, reset DSN key (confirm), create upload token (confirm; show once in a modal with share; never store it, clear it from state on close), delete project (confirm, then back to the list).
- [ ] Monitor screen: when a project is linked to this monitor, "Recent errors": `listIssues` with `{ status: "unresolved", monitorId, hours: 24, sort: "lastSeen", trend: "24h" }`, first 5, press opens the issue. Show nothing when there is none or the server does not know the event (an older server).

## Final checks (each task, for what it touched)

`cd mobile && npx jest <paths> --maxWorkers=1`, `npx tsc --noEmit`, `CI=1 npx expo lint`; server test files for server changes, one at a time, and eslint on touched server files.
