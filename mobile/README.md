# Statusboard mobile app

React Native app (Expo SDK 58, Expo Router, TypeScript strict) that gives Statusboard push alerts with sound and
vibration, and lets you watch and manage monitors from a phone. It talks to the existing Statusboard server over
Socket.IO, plus a few REST routes under `/api/mobile`. See `docs/mobile-app-architecture.md` and
`docs/mobile-app-ui-design.md` in the repo root for the design.

## What works now

- Connect to a server, sign in (with a two-factor code if enabled), stay signed in with the token in the
  Keychain or Keystore.
- Monitors: a list with a one-line summary, filters, search, uptime and recent-check bars. A monitor shows its response chart, 24 hour, 30 day and 1 year uptime, certificate and domain expiry, job runs and regions. Pause, resume and delete.
- Create and edit a monitor: Website, Keyword, Server ping, Port and Heartbeat, with severity, check interval, failure confirmation and alert channels. The app sends back only the fields you touched, so settings the form does not show are kept.
- Incidents: search, older incidents, acknowledge, notes, what the check saw, the screenshot, results from other places, the runbook, what else happened, and who is on call now.
- Errors: list, filters and saved views shared with the web app, assign, priority, ignore until, the pull request with a fix, and what users wrote.
- Servers: fleet, projects, usage charts, software, and security findings with "Accept risk".
- Runners: machines that run GitHub Actions jobs, with what runs now, every run with its steps and log, usage by repo and job, and the GitHub connection. Only admins can open logs or change the connection.
- Maintenance windows: create, edit and pause single windows, with the monitors and status pages they affect. Repeating windows keep their schedule. Change it in the web app.
- Alerts (in the menu): readiness checks, register this phone, send a test alert, and the channels. Email (Brevo or SMTP), Microsoft Teams and Webhook channels can be added, tested and edited. Other types can be viewed, tested and deleted. On Android it shows "Last emergency reached this phone". A test alert leaves no receipt.
- Status pages: overall state, the pinned update with follow-ups, past updates, groups, uptime and the last 45 checks. Create, edit, share and delete a page. Post, edit, resolve and unpin an update.
- Client reports: how each brand is doing against its uptime target, the monthly report the client sees, and a link to share. Set the report up in the web app. The same screen adds up the outages of the last 7, 30 or 90 days.
- Page speed: loading, reaction and layout movement per site and per page. The script for the site is in the web app.
- Older servers: a section whose data the server does not know stays hidden. Screenshots need a server that accepts the phone's token on `/screenshots`.
- Settings, sign out.
- Push registration and five Android notification channels (Emergency, Emergency repeat, Alerts, Recoveries, Notices). The two emergency channels play on the alarm volume.
- The alarm: an emergency card above every tab with Acknowledge and Snooze, an acknowledged strip, a badge on the Incidents tab, and an incident screen that every alert opens. The server rings on a ladder (at once, 1 minute, 3 minutes, then every 3 minutes for up to 30) until someone acknowledges. See `docs/mobile-app-alerts-design.md`.
- Acknowledge and Snooze buttons on the notification. On Android they run without opening the app. On iPhone they open the app.

## Not built yet

- Copy to clipboard (no clipboard module is installed). Links are selectable text and "Share link" opens the share sheet.
- **Nothing in the app has been seen on a phone yet, and the screens added for pages, channels and monitor editing have only been checked with tests, type checks, lint and a real server.**
- **Nothing in the alert path has run on a phone yet.** Sound through silent mode, Do Not Disturb, the buttons and the background task are untested on a device. `docs/mobile-app-alerts-design.md`, section 11, lists what to check and the fallback for each.
- Light and dark preference override (it follows the phone), biometric lock, offline cache.
- **iPhone push needs an APNs key on the server.** Expo gives the app an APNs token on iOS, so the server sends to
  iPhones directly through APNs (Android goes through Firebase). Add the key on the server's Settings, Mobile app
  page. It has not been tried against Apple's servers yet.

## Requirements

- Node 20 or newer and npm.
- A development build, not Expo Go: the app uses push notifications and secure storage with native code.
  Local builds need Xcode (iOS) or Android Studio (Android). Or use EAS: `npx eas-cli@latest build --profile development`.
- A Statusboard server with the mobile backend (bearer login, `/api/mobile` routes). Open its Settings, Mobile app
  page and paste a Firebase service account key so it can send push.

## Setup

```bash
cd mobile
npm install
```

Push needs a Firebase project:

1. Create a Firebase project and add an Android app with package `com.digibranders.statusboard`
   (change it in `app.config.ts` first if you use another id).
2. Download `google-services.json` into `mobile/`, or point `GOOGLE_SERVICES_JSON` at it (EAS file secret).
   The file is ignored by git.
3. In the Firebase console, create a service account key and paste it on the server's Settings, Mobile app page.
4. For iPhones, create an APNs key in the Apple developer portal (Keys, Apple Push Notifications service) and add its
   key id, team id, bundle id and `.p8` contents on the same page. Choose Development for builds run from Xcode and
   TestFlight and App Store for released builds. A phone's token only works in its own environment.

Then build and run a development client:

```bash
npx expo run:android   # or: npx expo run:ios
npx expo start --dev-client
```

## Checks

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
npm test            # jest, pure logic: payloads, API clients, store, formatting, contrast of the design tokens
npx expo-doctor
```

## Layout

```
src/app/            Expo Router screens: (auth) connect and sign in, (tabs) the five tabs, monitor/
src/core/api/       socket requester, connection state machine, REST client, server address handling
src/core/auth/      sign in, two-factor, session storage
src/core/store/     monitor state reducers, channels
src/core/app/       the app store (zustand) and its hooks
src/core/push/      push registration and Android channels
src/core/monitors/  the monitor payload the server's add event expects
src/ui/             design tokens, text, buttons, fields and the other primitives
src/shared/         status codes and incident derivation, mirrored from the web app
```

The socket is a foreground feature only. It closes when the app goes to the background, and push covers alerts from
there. Every screen uses the `Screen` primitive, which owns safe areas, scrolling and the keyboard.

## Before a release

- Replace the placeholder icon and splash (a simple pulse mark drawn for development) with the brand assets.
- Confirm the bundle id and package name in `app.config.ts`.
- Apply for the Apple Critical Alerts entitlement. Add it to `app.config.ts` only after Apple grants it, because a
  provisioning profile without it fails to build.
- Declare the full screen intent use in the Play Console, and test the alarm path on real phones from several
  vendors, with the phone on silent and in Do Not Disturb.

## Releasing the Android app

A tag named `app-v<version>` builds the production APK on EAS and attaches it to a GitHub release (workflow `.github/workflows/app-release.yml`).

1. Set `version` in `mobile/app.config.ts` and commit it to `main`.
2. Tag and push: `git tag app-v0.1.0 && git push origin app-v0.1.0`. The tag must match the version or the job stops before building.
3. The workflow waits for the EAS build, downloads the APK and publishes the release with the APK and its SHA-256 file.

One-time setup: add an Expo access token as the `EXPO_TOKEN` repository secret. The production build uses the `production` profile in `mobile/eas.json`, which prefills the Connect screen with the production server address.
