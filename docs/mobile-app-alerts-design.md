# Status Board mobile app: alarms, alerts and popups

Design for the alert system of the mobile app. Written on 2026-12-03, before any of it is wired. It builds on
`docs/mobile-app-architecture.md` and `docs/mobile-app-ui-design.md` and replaces their alarm sections where they
differ. Statements about Expo come from reading the installed `expo-notifications` 58 source. Statements about phone
behavior that could not be verified without a device are listed as spikes in section 11.

## 1. Goals

- An emergency reaches the owner even when the phone is on silent, without disturbing the room.
- Intensity comes from a distinct vibration, a short recognisable tone and repetition until acknowledged. It does not
  come from loudness.
- Only real emergencies ring. Everything else is quieter by degrees.
- One alarm for one emergency, even when several monitors fail together.
- The phone is honest about what it can do. Anything the OS blocks is shown on the readiness screen.

## 2. Alert types

| Type | When | Sound | Vibration | Popup while in use | Lock screen | Buttons | Repeats |
|---|---|---|---|---|---|---|---|
| **Emergency** | A monitor marked Critical goes down, after the failure is confirmed | Three soft notes, twice, about 2 s. Louder on each repeat | Strong, distinct pattern | Yes | Yes, with details | Acknowledge, Snooze 1 h | Until acknowledged, up to 30 min |
| **Alert** | A Normal monitor goes down | One falling two-note tone, 0.5 s | Short double buzz | Yes | Yes | None, tap opens the incident | No |
| **Recovery** | Any Critical or Normal monitor comes back | One rising two-note tone, 0.4 s | One light tap | Yes | Yes | None | No |
| **Notice** | Low severity monitors, certificate and domain expiry | None | None | No | Listed quietly | None | No |
| **Update** | The state of an emergency changed: acknowledged, snoozed, another monitor joined, ringing stopped | None | None | No | Replaces the emergency text in place | Same as before | No |
| **Test** | "Send test alert" | Same as Emergency, first ring | Same | Yes | Yes | Acknowledge | No |

The tones carry meaning: falling means something went down, rising means it came back, the triple pulse means
emergency. Samples are in `mobile/assets/sounds/proposed/`.

### Wording

| Type | Title | Body |
|---|---|---|
| Emergency, one monitor | `Payments API is down` | The cause, for example `Request timed out after 10 s` |
| Emergency, several | `3 critical monitors down` | `Payments API, Storefront, Auth service` |
| Emergency, repeat | Same title | `Still down after 3 min. Not acknowledged.` |
| Update, acknowledged | Same title | `Acknowledged. Still down.` |
| Update, ringing stopped | Same title | `Not acknowledged for 30 min. Ringing stopped.` |
| Alert | `Blog is down` | The cause |
| Recovery | `Payments API is back up` | `Down for 17 min.` |
| Notice | `Certificate expires in 7 days` | The host name |
| Test | `Test alert` | `This is how an emergency sounds on this phone.` |

Titles are one line and bodies two at most. Notification text carries no clock times, because the server does not know the phone's timezone. The app shows times in the phone's own.

## 3. The emergency alarm

### 3.1 What makes an emergency

All of these must be true:

1. The monitor's severity is Critical. New monitors default to Normal, so nothing rings until the owner chooses it.
2. The monitor is down, not pending. The monitor's "confirm failures" setting (retries) has passed.
3. The monitor is not in a maintenance window. The server already suppresses these.
4. The incident is not already acknowledged or snoozed.

### 3.2 One alarm session, not one alarm per monitor

An **alarm session** belongs to one user and holds every open, unacknowledged critical incident of that user. The
sound belongs to the session.

- The first critical incident opens a session and rings at once.
- A critical incident that arrives while a session is ringing joins it. It does not ring by itself. The notification
  text is updated quietly ("2 critical monitors down") and the next ring covers both.
- Acknowledge and Snooze on the notification act on every incident in the session.
- The session ends when nothing in it is still open and unacknowledged.
- A critical incident that opens after the session ended starts a new session and rings. It is a new emergency.

### 3.3 The ring ladder

| Ring | Time after start | Loudness | Vibration |
|---|---|---|---|
| 1 | At once | Soft | Emergency pattern once |
| 2 | 1 min | Firm | Emergency pattern once |
| 3 and later | 3 min, then every 3 min | Full | Emergency pattern twice |
| Stop | 30 min | The alarm stops and the notification says so | |

The ladder is one constant on the server. Per-user tuning comes later. Email, Teams and webhook channels fire once
at the start as today. They are not repeated by the alarm.

### 3.4 What stops it

| Event | Effect |
|---|---|
| Acknowledge, from any of the user's devices or the web | Ringing stops on all of that user's phones. The notification changes to "Acknowledged. Still down." |
| Snooze 1 h | Same, and if the incident is still down and unacknowledged when the hour ends, a new session rings. |
| Every incident in the session recovers | Ringing stops. The emergency notification is replaced by the recovery. |
| 30 minutes pass | Ringing stops. The incident stays red in the app. |

Dismissing the notification does not acknowledge. The next ring brings it back.

### 3.5 Session states

```mermaid
stateDiagram-v2
  [*] --> Ringing: critical incident opens
  Ringing --> Ringing: ring timer, next rung of the ladder
  Ringing --> Ringing: another critical incident joins (quiet update)
  Ringing --> Acknowledged: acknowledge
  Ringing --> Snoozed: snooze
  Ringing --> Recovered: all incidents recover
  Ringing --> GaveUp: 30 min without acknowledgement
  Snoozed --> Ringing: snooze ends, still down (new session)
  Acknowledged --> [*]
  Recovered --> [*]
  GaveUp --> [*]
```

## 4. Sound and vibration

### 4.1 Tones

Mellow two-harmonic tones between 520 and 1050 Hz with a soft attack, so they are easy to notice and not harsh.

| File | Use | Length | Notes |
|---|---|---|---|
| `emergency_soft.wav` | Emergency, ring 1 | 2.1 s | G5, G5, C6, played twice |
| `emergency_firm.wav` | Emergency, ring 2, iPhone without Critical Alerts only | 2.1 s | Same motif, about twice as loud |
| `emergency_full.wav` | Emergency, ring 3 and later | 2.1 s | Same motif, about three times as loud as soft |
| `alert.wav` | Alert | 0.5 s | E5 then C5, falling |
| `recovery.wav` | Recovery | 0.4 s | C5 then G5, rising |

The 8 second siren bundled today (`mobile/assets/sounds/alarm.wav`) is removed.

### 4.2 Loudness per platform

- **iPhone with Critical Alerts:** one file, and the server sets the volume in each push: 0.4, 0.7, 1.0. That volume
  ignores the Silent switch, Focus and the ringer volume.
- **iPhone without Critical Alerts:** the files play at the phone's ringer volume. On silent there is no sound. The
  alert still breaks through Focus as Time Sensitive.
- **Android:** a channel's sound is fixed when the channel is created, so loudness steps are different files on
  different channels. The emergency channels play on the alarm volume, which silent mode does not mute on most
  phones. The level then follows the phone's alarm volume slider.

### 4.3 Vibration (Android, milliseconds: wait, on, off, on, ...)

| Pattern | Timings |
|---|---|
| Emergency | `0, 400, 150, 400, 150, 800` |
| Emergency, ring 3 and later | The emergency pattern twice with a 400 ms gap |
| Alert | `0, 250, 120, 250` |
| Recovery | `0, 120` |

iOS does not let a push choose a vibration pattern. It uses the system's own for each interruption level.

## 5. Where alerts appear

### 5.1 Heads-up banner and lock screen

- Emergency, Alert and Recovery show a banner while the phone is in use and appear on the lock screen with the
  monitor name and cause. A later setting can hide details on the lock screen.
- Notices never pop up. They sit in the notification list.
- An emergency notification stays until acknowledged or recovered. A repeat ring replaces it in place and rings again.
- A recovery replaces the outage notification it belongs to.
- Tapping any alert opens that incident in the app.

### 5.2 Buttons

| | Android | iPhone |
|---|---|---|
| Acknowledge | Runs without opening the app, including from the lock screen (spike S5) | Opens the app, which acknowledges at once and shows the incident. The phone must be unlocked. |
| Snooze 1 h | Same as Acknowledge | Same as Acknowledge |

**Correction to what was said earlier:** on iPhone, Acknowledge cannot work from the lock screen without unlocking.
The installed Expo library only delivers a button press to the app's code if the button opens the app, when the app
is not already running. A native iOS extension could remove this limit later. It is not in this design.

### 5.3 Inside the app

| Surface | When | Behavior |
|---|---|---|
| **Emergency card** | A session is ringing | Pinned above the content of every tab. Shows the monitor or the count, the cause, time down, Acknowledge and Snooze, and when it rings next. Not a full-screen takeover. |
| **Acknowledged strip** | Critical incidents are open but acknowledged or snoozed | One slim amber row with the monitor, who acknowledged and time down. Tap opens the incident. |
| **Banner** | An Alert or Recovery arrives while the app is open | The phone's own heads-up banner, with the alert's sound. Tap opens the incident. A custom in-app toast is not built, because the system banner already does this. |
| **Tab badge** | Any incident is open | Count on the Incidents tab. |
| **Incident screen** | Opened from a notification, the card or the list | Cause, timeline, alerts sent, Acknowledge and Snooze. New screen, `incident/[key]`. |

While the app is open the emergency still makes its sound and vibration through the same channel, so it sounds the
same as in the background (section 7.3).

### 5.4 Not in this design

A call-style full-screen alert on the locked Android phone. It conflicts with "small", needs a special permission and
a Play Console declaration, and iPhone cannot do it. It stays an option if a test phone's screen does not wake.

## 6. Server architecture

### 6.1 Alarm engine

A new module, `server/mobile/alarm-engine.js`, owns sessions, the ladder and the rings. The existing `MobilePush`
provider becomes a thin entry point into it.

```mermaid
flowchart LR
  MON["Monitor goes down or up"] --> SEND["Notification.sendAll (parallel, logged)"]
  SEND --> MP["MobilePush provider"]
  SEND --> OTHER["Email, Teams, webhook: once"]
  MP -->|"critical down"| ENG["Alarm engine"]
  MP -->|"normal down, recovery, notice"| PUSH["Push sender"]
  ACK["Acknowledge or snooze: REST, web"] --> ENG
  TICK["Tick every 5 s"] --> ENG
  ENG --> PUSH
  ENG -->|"alarmState"| SOCK["Socket, user's room"]
  PUSH --> FCM["FCM: Android"]
  PUSH --> APNS["APNs: iPhone"]
  DEV["Phone"] -->|"receipt"| ENG
```

| Entry point | Called by | Does |
|---|---|---|
| `open(incident)` | `MobilePush.send` for a critical down | Adds the incident. Starts a session and sends ring 1 if none is ringing, otherwise sends a quiet update. Does nothing if the incident is already known, so the monitor's own resend setting cannot double-ring. |
| `resolve(incidentKey)` | `MobilePush.send` for an up | Marks it resolved, sends the recovery, re-evaluates the session. |
| `onSilenced(userId)` | The acknowledge and snooze routes, after they write `incident_ack` | Re-evaluates the session. If nothing is left unacknowledged it ends the session, sends the quiet update to every device of the user and emits `alarmState`. |
| `tick()` | A 5 second interval started at server start, not kept alive on shutdown | Sends due rings, sends fallbacks for unconfirmed rings (6.3), starts sessions for snoozes that ended, gives up after 30 minutes. |

Rules that follow from the code already built:

- **State lives in the database**, so a server restart in the middle of an outage resumes the ladder at the next tick.
- **Ring 1 is sent inside the provider's `send`**, so `Notification.sendAll` logs it and its 10 second timeout
  applies. Rings 2 and later come from the tick, never from the monitor loop.
- **Rings from the tick write their own rows** to `notification_delivery`, because they do not pass through `sendAll`.
- Acknowledge stays **per incident and per owning user**. "Stop the other phones" means that user's other devices.

### 6.2 Data

| Table | Columns | Purpose |
|---|---|---|
| `alarm_session` | `id`, `user_id`, `notification_id`, `started_at`, `stage`, `next_ring_at`, `ended_at`, `end_reason` | One row per session. `next_ring_at` drives the tick. |
| `alarm_incident` | `id`, `session_id`, `user_id`, `monitor_id`, `incident_key` (unique), `monitor_name`, `cause`, `opened_at`, `resolved_at` | Critical incidents the engine knows about. |
| `alarm_ring` | `id`, `session_id`, `device_id`, `stage`, `form`, `sent_at`, `received_at`, `fallback_at` | One row per ring per device, for delivery confirmation. |

`incident_ack` and `notification_delivery` are used as they are.

### 6.3 How Android messages are sent

Expo shows an FCM message itself only when it has no `notification` block. Those data-only messages are the only form
that supports buttons, choosing the channel per message and replacing by tag. A message with a `notification` block is
shown by Google's own service even when the app cannot wake, but has no buttons. So:

1. Every ring is sent **data-only at high priority**.
2. When the phone shows it, the app's background task posts a **receipt** to the server.
3. If a device has not confirmed a ring within 20 seconds, the tick resends it to that device in the
   **system-displayed form**. It has no buttons, and a tap opens the incident.

This also gives the delivery log a true "reached the phone at 14:02:03", which FCM acceptance alone cannot. iPhones
need none of this: APNs alerts are always shown by the system.

The simpler alternative is to always use the system-displayed form: fewer parts, no buttons on Android. The design
above is chosen because both buttons and delivery matter for an emergency.

### 6.4 Payload, version 2

One core object, carried as custom keys next to `aps` on iPhone and as a JSON string in the `body` data key on
Android.

```json
{
  "v": 2,
  "type": "emergency | alert | recovery | notice | update | test",
  "ring": true,
  "sessionId": 41,
  "stage": 2,
  "state": "ringing | acknowledged | snoozed | resolved | gave_up",
  "count": 1,
  "incidents": [{ "key": "12@2026-12-03 09:14:02.000", "monitorId": 12, "name": "Payments API" }],
  "incidentKey": "12@2026-12-03 09:14:02.000",
  "monitorId": 12
}
```

`incidents` holds at most five entries. Version 1 put the text in `title`, `body` and `msg`, which collides with how
Expo reads Android messages: it takes the text from `message` and parses `body` as JSON. Version 2 follows that.

| | Android (FCM data) | iPhone (APNs) |
|---|---|---|
| Text | `title`, `message` | `aps.alert.title`, `aps.alert.body` |
| Kind of sound | `channelId` | `aps.sound`, `aps.interruption-level` |
| Buttons | `categoryId: "emergency"` | `aps.category: "emergency"` |
| Replace in place | `tag: "alarm-<sessionId>"` or the incident key | `apns-collapse-id`, `aps.thread-id` |
| Stays until handled | `sticky: "true"` | Not available |
| Quiet update | Same tag on the Notices channel | Same collapse id, `interruption-level: passive`, no sound |

| Type | Android channel | iPhone level and sound |
|---|---|---|
| Emergency, ring 1 | `emergency` | critical at volume 0.4 with `emergency_full.wav`, or time-sensitive with `emergency_soft.wav` |
| Emergency, ring 2 | `emergency_repeat` | critical at 0.7, or time-sensitive with `emergency_firm.wav` |
| Emergency, ring 3 and later | `emergency_repeat` | critical at 1.0, or time-sensitive with `emergency_full.wav` |
| Alert | `alerts` | active, `alert.wav` |
| Recovery | `recoveries` | active, `recovery.wav` |
| Notice, Update | `notices` | passive, none |

Android has two emergency loudness steps because each step is a channel the user sees in system settings. iPhone
with Critical Alerts has three because the volume is a number in the push.

### 6.5 API additions

| Route or event | Purpose |
|---|---|
| `POST /api/mobile/receipt` `{ sessionId, stage }` | The phone confirms a ring was shown. |
| `GET /api/mobile/alarm` | The current session for the caller, or none. Used when the app opens or resumes. |
| `POST /api/mobile/ack`, `/snooze` | Also accept `{ sessionId }` to act on every incident in the session. |
| Socket `alarmState` | Sent to the user's room on every session change, for the in-app card. |

## 7. App architecture

### 7.1 Modules

```
mobile/src/core/push/
  channels.ts        the five Android channels
  categories.ts      the "emergency" category: Acknowledge, Snooze 1 h
  task.ts            background task: receipts, Android button presses, foreground presentation
  handler.ts         what a push does while the app is open
  register.ts        permission, token, registration (exists)
mobile/src/core/alarm/
  alarmState.ts      pure reducer for the session state the server sends
mobile/src/features/alarm/
  EmergencyCard.tsx, AcknowledgedStrip.tsx, AlarmHeader.tsx
mobile/src/app/incident/[key].tsx
```

New dependency: `expo-task-manager`, needed for the background task. Sound and vibration reuse the notification
channels, so no audio module is added.

### 7.2 Android channels

No build has been installed on any phone, so the three channels defined today are replaced, not versioned. The ids
are shared constants with the server.

| Id | Name in system settings | Importance | Sound | Audio routing | Bypass Do Not Disturb | Lock screen |
|---|---|---|---|---|---|---|
| `emergency` | Emergency | Max | `emergency_soft` | Alarm | Yes | Public |
| `emergency_repeat` | Emergency, repeat | Max | `emergency_full` | Alarm | Yes | Public |
| `alerts` | Alerts | High | `alert` | Notification | No | Public |
| `recoveries` | Recoveries | High | `recovery` | Notification | No | Public |
| `notices` | Notices | Low | None | | No | Public |

### 7.3 What happens when a push arrives

| App state | Android | iPhone |
|---|---|---|
| Closed or in the background | Expo shows the notification from the data message. The task posts the receipt. | The system shows it. |
| Open | Expo does not show a data message and does not call the foreground handler. The task runs, posts the receipt and presents the same notification locally on the same channel, so the sound and vibration are identical. | The foreground handler lets the system play the sound and suppresses the banner for emergencies, because the card is on screen. |

The in-app card does not depend on the push. It follows `alarmState` from the socket, and `GET /api/mobile/alarm`
when the app opens or resumes.

### 7.4 Button presses

- **Android:** the task receives the press even when the app is closed, reads the stored token (already saved so it
  is readable after the first unlock), calls acknowledge or snooze, and replaces the notification with the quiet
  state.
- **iPhone:** the press opens the app. On launch the app reads the pending response, calls acknowledge or snooze and
  routes to the incident.

## 8. Permissions and readiness

| Capability | Android | iPhone |
|---|---|---|
| Show alerts | Notification permission, asked right after sign-in | Same |
| Sound on silent | None needed for alarm routing (spike S1) | Critical Alerts: Apple's approval of the app, then a separate system prompt |
| Break through Do Not Disturb or Focus | Do Not Disturb access, granted on a system settings screen (spike S2) | Time Sensitive works without approval. The user can turn it off. |
| Reliable delivery | Battery optimisation exemption, and "autostart" on some brands | Nothing to grant |

The Alerts tab's readiness list gets one row per item above, each with a button to the exact settings screen, plus
"Last emergency reached this phone" from the receipts. "Send test alert" plays ring 1.

## 9. Changes to what is already built

| Area | Change |
|---|---|
| `server/mobile/push-payload.js` | Payload v2, the type and channel mapping of 6.4, text in `message`, `aps.category`, per-ring volume. `channelFor` grows from three channels to five. |
| `server/notification-providers/mobile-push.js` | Critical downs and ups go to the alarm engine. Android messages are built data-only, with the system-displayed form as fallback. |
| `server/mobile/` | New `alarm-engine.js` with its three tables and migration. `ack.js` calls `onSilenced`. |
| `server/routers/mobile-router.js` | `receipt`, `alarm`, session-wide acknowledge and snooze. |
| `server/server.js` | Start the tick. Emit `alarmState`. |
| `mobile/src/core/push/` | Five channels with alarm routing, the category, the task, the foreground handler. |
| `mobile/src/app/` | Emergency card and strip in the tab layout, toast, tab badge, incident screen, deep link on tap. |
| `mobile/app.config.ts` | The new sound files, a monochrome notification icon, `expo-task-manager`. Remove `USE_FULL_SCREEN_INTENT`. |
| `mobile/assets/sounds/` | Replace `alarm.wav` with the approved tones. |

## 10. Build order

1. Server: payload v2 and the message builders, with tests.
2. Server: alarm engine, tables, tick, routes, with tests on a fake clock.
3. App: channels, category, task, handler, alarm state, with tests for the pure parts.
4. App: emergency card, strip, toast, badge, incident screen.
5. Spikes on real phones, then adjust.

## 11. Spikes on real phones

None of this can be confirmed without a device. Each has a pass condition and a fallback.

| # | Question | Pass | If it fails |
|---|---|---|---|
| S1 | Does the emergency channel sound with the ringer on silent and on vibrate? Reports differ by brand. | The tone is audible in both modes on each test phone. | The app plays the tone itself on the alarm stream from a small native module. |
| S2 | Does the channel keep "Override Do Not Disturb" after access is granted? | The system shows it on and the alert rings in Do Not Disturb. | The readiness screen sends the user to switch it on for the channel by hand. |
| S3 | Does re-posting the same tag on another channel replace the notification and ring again? The Expo source has no "alert once" flag, so it should. | One notification, and it rings on each stage. | Cancel, then post. |
| S4 | Does a data-only message wake a closed app on each brand, and does the fallback duplicate it? | Receipt within 20 s on a closed app. At most one notification visible. | Use the system-displayed form first on that brand. |
| S5 | Does Acknowledge run from the Android lock screen without unlocking? | The alarm stops and the server shows the acknowledgement. | The button opens the app, as on iPhone. |
| S6 | iPhone: does a button press on a closed app open it and acknowledge, and does a repeat with the same collapse id ring again? | Yes to both. | Use a new notification per ring and remove the previous one from the app. |
| S7 | iPhone: Time Sensitive in Focus, and Critical Alerts once Apple approves. | Rings in Focus. With approval, rings on silent at the set volume. | Readiness screen explains the limit. |

## 12. Open inputs

- Which phones will carry the app (brand and model). It decides which spikes run first.
- Whether Apple grants the Critical Alerts entitlement. Until then an iPhone on silent only vibrates, if the phone's
  own settings allow it.
- Approval of the tones in `mobile/assets/sounds/proposed/`, or changes to them.
