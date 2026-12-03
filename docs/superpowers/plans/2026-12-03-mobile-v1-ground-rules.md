# Mobile v1 completion: ground rules for every plan

Read this file first. Every plan named `2026-12-03-mobile-v1-*.md` assumes it. Where a plan and this file differ, the plan wins.

Plans in this set, in the order they are built:

1. `2026-12-03-mobile-v1-web-ack-and-receipts.md` (piece D: server, web, app row)
2. `2026-12-03-mobile-v1-monitor-edit.md` (piece C)
3. `2026-12-03-mobile-v1-channels.md` (piece B)
4. `2026-12-03-mobile-v1-status-pages.md` (piece A)

Design sources: `docs/mobile-app-ui-design.md` (section 3 and 4), `docs/mobile-app-alerts-design.md`, `docs/mobile-app-architecture.md`. The two older plans in this folder show the level of detail expected.

## Repository and machine rules

- Repository root: `/Users/a12345/Desktop/AI/Uptime-Monitoring-Project/uptime-kuma-source`. App: `mobile/`. Server: `server/`. Web app: `src/`.
- **Do not commit, push, stash, reset or switch branches.** Leave every change uncommitted.
- **Do not edit** (another session prepares the device build): `mobile/app.config.ts`, `mobile/google-services.json`, `mobile/android/`, `mobile/ios/`, the dependency lists in `mobile/package.json`, `server/mobile/push-sender.js`, `server/mobile/apns.js`, `server/mobile/alarm-engine.js`. If a task seems to need one of them, stop and say so.
- Install nothing. No new dependency. Libraries named in the older docs are not installed and stay out: no react-hook-form, no zod, no `expo-clipboard`, no bottom-sheet library. Follow the plain `useState` form pattern of `mobile/src/app/monitor/new.tsx`, use `Share.share` from `react-native` for links, use modal routes and `Alert.alert` for confirmations.
- Never run: `npm test`, a whole test folder, `npm run build`, `expo start`, a simulator, an emulator, `expo run`, `eas`, Docker, or a dev server. Only the checks below.
- **No em dashes and no en dashes** in code, comments, strings, test names, plan reports. Use commas, colons, full stops. A hyphen inside a compound word is fine.

## Checks you may run

App (from `mobile/`):

```bash
npx jest <path>            # one or a few test files while working
npx jest                   # whole app suite, once per task at the end
npx tsc --noEmit
CI=1 npx expo lint
```

Baseline before this work: jest 194 tests in 20 files, `tsc` clean, lint clean. Totals may only go up.

Server (from the repository root), one test file at a time, one worker:

```bash
TEST_BACKEND=1 node --import=tsx --test --test-concurrency=1 test/backend-test/<file>.js
npx eslint --ext .js <files you touched>
```

Web app files (`.vue`, `src/`): `npx eslint --ext .js,.vue <files you touched>`. A web build is not run, so a `.vue` change cannot be seen: say so in your report. If you add keys to `src/lang/en.json`, run `TEST_BACKEND=1 node --import=tsx --test --test-concurrency=1 test/backend-test/check-translations.test.js` once.

Server eslint rules: JSDoc on every function with typed `@param` and `@returns`; write `@param {string} name`, never `[name]`; 4 spaces, double quotes, semicolons.

## App conventions (binding, from `mobile/AGENTS.md` and the existing code)

- TypeScript strict with `noUncheckedIndexedAccess`. No `any`. Explicit return types on exported functions.
- Routes live in `mobile/src/app/` (Expo Router). Typed routes are off. Navigate the way existing code does: `router.push({ pathname: "/monitor/[id]", params: { id: String(id) } })`, `router.push("/monitor/new")`, or `router.navigate(route as Href)` for a built string. New routes must be registered in `mobile/src/app/_layout.tsx` inside the signed-in `Stack.Protected` group (modals use `options={{ presentation: "modal" }}`).
- Every screen uses `Screen` from `@/ui/Screen`. All text uses `Text` from `@/ui/Text`. Colors only from `useTheme()`, never hex literals in components. Spacing from `space`, radii from `radius` in `@/ui/tokens`. Icons only from `phosphor-react-native`. Touch targets at least 44 points. Every pressable has `accessibilityRole` and an `accessibilityLabel`.
- Use the existing primitives: `Button`, `Card`, `Field`, `Header`, `SegmentedControl`, `EmptyState`, `Skeleton`, `StatusDot`, `SparkBars`. Do not add a primitive unless the plan names it.
- Copy: sentence case, verb first, no exclamation marks, no "please", no "successfully", no terminal full stop on labels. Status is text plus shape plus color, never color alone.
- React Compiler lint rules are on: no ref reads during render, no `Date.now()` during render (use `useNow` from `@/ui/useNow`). Do not add `eslint-disable` comments except where the plan says so.
- Pure modules (anything with a `.test.ts`) must not import `expo-*`, `react-native` or `react`, so jest runs them without native mocks.
- Server replies over the socket are `{ ok, msg?, ...fields }`. `request(event, ...args)` from `useApp((s) => s.request)` returns the reply or throws `ApiError` with the server's message. Use `messageOf(error)` from `@/core/errors` to show an error.
- Pure functions that take a `Requester` (type from `@/core/api/socketClient`) are tested with `const request = jest.fn()` and assertions on the event name and arguments.
- Tests: `*.test.ts` next to the module, jest globals (`describe`, `it`, `expect`, `jest`).
- Fixtures and test data must be realistic and non-generic (names like "Payments API", "storefront-status"), no "Acme".

## What you must not do silently

If something in a plan is impossible or wrong against the real code, stop that step and say so in your report. Do not invent a silent workaround. If an Expo or React Native API differs from what the plan assumes, check `mobile/node_modules/<package>/build/*.d.ts` and report what you used.

## Report format (every task)

1. Tasks done and files created or changed.
2. Exact output totals of: `npx jest` (suites and tests), `npx tsc --noEmit`, `CI=1 npx expo lint`, each server test file run, each eslint run.
3. Every deviation from the plan and why.
4. What you could not check (nothing here is run on a phone or a browser).
