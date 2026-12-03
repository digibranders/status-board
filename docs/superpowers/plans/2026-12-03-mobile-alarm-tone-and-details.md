# Alarm tone through the alarm audio path, and monitor details Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Android, an emergency ring is audible even when the phone is on vibrate or silent, and the monitor screen shows what the monitor watches.

**Architecture:** A device test showed the Emergency notification channel vibrates but plays no tone while the ringer is on vibrate (Samsung S24 FE, Android 16), although the alarm and media volumes are at maximum. The app therefore also plays the ring tone itself with `expo-audio` (media stream, `playsInSilentMode`), from the background alert task that already runs for every incoming ring. A pure function chooses the tone and volume from the ring stage; a thin player wraps `expo-audio`. The monitor screen gets a Details card built by a pure function from the monitor and the channel list.

**Tech Stack:** Expo SDK 58, `expo-audio` ~58.0.12 (already installed and listed in `mobile/package.json`), `expo-task-manager`, TypeScript strict, jest-expo.

Read `docs/superpowers/plans/2026-12-03-mobile-v1-ground-rules.md` first. Its rules apply, with these changes for this plan:

- You may edit `mobile/app.config.ts` (Task 1 only). `expo-audio` is already installed: install nothing else, change no other dependency.
- Do not commit, push or build. No `eas`, no `expo run`, no simulator.
- No em dashes or en dashes anywhere.

---

## File structure

- Create `mobile/src/core/push/tone.ts`: pure. `toneForStage(stage)` returns which bundled tone and what volume.
- Create `mobile/src/core/push/tone.test.ts`.
- Create `mobile/src/core/push/tonePlayer.ts`: impure wrapper around `expo-audio`. Not unit tested (no native mocks), kept under 60 lines.
- Modify `mobile/src/core/push/task.ts`: play the tone for an emergency ring on Android.
- Modify `mobile/app.config.ts`: add the `expo-audio` plugin without the microphone permission.
- Create `mobile/src/core/monitors/details.ts` and `details.test.ts`: pure. Rows for the Details card.
- Modify `mobile/src/app/monitor/[id].tsx`: render the Details card.

The server already sends `stage` in the payload and already maps stage to tone and volume in `server/mobile/push-payload.js` (`presentationFor`): stage 1 `emergency_soft.wav` at 0.4, stage 2 `emergency_firm.wav` at 0.7, stage 3 and later `emergency_full.wav` at 1.0. The app mirrors that ladder.

---

### Task 1: Play the ring tone from the alert task

**Files:**
- Create: `mobile/src/core/push/tone.ts`, `mobile/src/core/push/tone.test.ts`, `mobile/src/core/push/tonePlayer.ts`
- Modify: `mobile/src/core/push/task.ts`, `mobile/app.config.ts`

- [ ] **Step 1: Write the failing test** `mobile/src/core/push/tone.test.ts`

```ts
import { toneForStage } from "./tone";

describe("toneForStage", () => {
    it("rings softly on the first ring", () => {
        expect(toneForStage(1)).toEqual({ name: "soft", volume: 0.4 });
    });

    it("firms up on the second ring", () => {
        expect(toneForStage(2)).toEqual({ name: "firm", volume: 0.7 });
    });

    it("is at full strength from the third ring on", () => {
        expect(toneForStage(3)).toEqual({ name: "full", volume: 1 });
        expect(toneForStage(12)).toEqual({ name: "full", volume: 1 });
    });

    it("treats a missing or invalid stage as the first ring", () => {
        expect(toneForStage(undefined)).toEqual({ name: "soft", volume: 0.4 });
        expect(toneForStage(0)).toEqual({ name: "soft", volume: 0.4 });
        expect(toneForStage(Number.NaN)).toEqual({ name: "soft", volume: 0.4 });
    });
});
```

- [ ] **Step 2: Run it and see it fail**

Run (from `mobile/`): `npx jest src/core/push/tone.test.ts`
Expected: FAIL, cannot find module `./tone`.

- [ ] **Step 3: Write `mobile/src/core/push/tone.ts`**

```ts
export type ToneName = "soft" | "firm" | "full";

export interface Tone {
    name: ToneName;
    volume: number;
}

/**
 * Which ring tone to play for ring number `stage`, mirroring the server ladder in `server/mobile/push-payload.js`:
 * soft at 0.4, firm at 0.7, then full. A missing or invalid stage counts as the first ring.
 */
export function toneForStage(stage: number | undefined): Tone {
    if (stage === undefined || !Number.isFinite(stage) || stage <= 1) {
        return { name: "soft", volume: 0.4 };
    }
    if (stage === 2) {
        return { name: "firm", volume: 0.7 };
    }
    return { name: "full", volume: 1 };
}
```

- [ ] **Step 4: Run it and see it pass**

Run: `npx jest src/core/push/tone.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5: Write `mobile/src/core/push/tonePlayer.ts`**

Read `mobile/node_modules/expo-audio/build/*.d.ts` first and use the real API (`createAudioPlayer`, `setAudioModeAsync`, the `playbackStatusUpdate` event with `didJustFinish`, `player.remove()`). If a name differs, use the real one and report it.

```ts
import { createAudioPlayer, setAudioModeAsync, type AudioSource } from "expo-audio";
import { toneForStage } from "./tone";

const TONES: Record<"soft" | "firm" | "full", AudioSource> = {
    soft: require("../../../assets/sounds/emergency_soft.wav") as AudioSource,
    firm: require("../../../assets/sounds/emergency_firm.wav") as AudioSource,
    full: require("../../../assets/sounds/emergency_full.wav") as AudioSource,
};

/** The longest wait for a tone to finish. The tones are about 2.1 seconds long. */
const MAX_WAIT_MS = 6000;

/**
 * Play the ring tone for `stage` on the media stream, which the ringer switch does not mute. Resolves when the tone
 * has finished (or after 6 seconds), so a background task that awaits it keeps the app process alive for the sound.
 * Never throws: a failed tone must not stop the notification or the receipt.
 */
export async function playRingTone(stage: number | undefined): Promise<void> {
    try {
        const tone = toneForStage(stage);
        await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "duckOthers" });
        const player = createAudioPlayer(TONES[tone.name]);
        player.volume = tone.volume;
        await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, MAX_WAIT_MS);
            const subscription = player.addListener("playbackStatusUpdate", (status) => {
                if (status.didJustFinish) {
                    clearTimeout(timer);
                    subscription.remove();
                    resolve();
                }
            });
            player.play();
        });
        player.remove();
    } catch {
        // Ignored on purpose
    }
}
```

- [ ] **Step 6: Call it from the task** in `mobile/src/core/push/task.ts`, inside the `if (payload.type === "emergency" && payload.ring)` block, after the receipt is sent and `presentLocally` has run, on Android only. Add the import `import { playRingTone } from "./tonePlayer";`. The block becomes:

```ts
if (payload.type === "emergency" && payload.ring) {
    await sendReceipt(payload, await signedInRest());
}
await presentLocally(data.data, payload);
if (Platform.OS === "android" && payload.type === "emergency" && payload.ring) {
    await playRingTone(payload.stage);
}
return Notifications.BackgroundNotificationTaskResult.NewData;
```

- [ ] **Step 7: Add the plugin** in `mobile/app.config.ts`, in `plugins`, after `"expo-task-manager"`:

```ts
["expo-audio", { microphonePermission: false, recordAudioAndroid: false }],
```

Check `mobile/node_modules/expo-audio/plugin/build/withAudio.js` accepts these options (it does: `recordAudioAndroid !== false` drops RECORD_AUDIO). With `microphonePermission: false` no microphone usage text is added on iPhone.

- [ ] **Step 8: Run the checks** (from `mobile/`): `npx jest` (whole suite, once), `npx tsc --noEmit`, `CI=1 npx expo lint`. Also run `npx expo config --json` and confirm it prints without error and that `android.permissions` does not contain `RECORD_AUDIO` (it may contain `MODIFY_AUDIO_SETTINGS` and the foreground service permissions the plugin adds: list them in your report).

Expected: jest all pass (331 plus the 4 new), tsc clean, lint clean.

---

### Task 2: Details card on the monitor screen

**Files:**
- Create: `mobile/src/core/monitors/details.ts`, `mobile/src/core/monitors/details.test.ts`
- Modify: `mobile/src/app/monitor/[id].tsx`

The `Monitor` type is in `mobile/src/core/store/monitorState.ts` (`type`, `url`, `hostname`, `port`, `severity`, `interval`, `notificationIDList`). The channel list is `Channel` from `mobile/src/core/store/channels.ts` (`id`, `name`, `type`). Look in `mobile/src/core/monitors/` and `mobile/src/features/monitors/` for an existing function that turns a monitor type into a label ("Website", "Port" and so on) and reuse it; do not duplicate the labels.

- [ ] **Step 1: Write the failing test** `mobile/src/core/monitors/details.test.ts`. Cases, each with a realistic monitor ("Payments API", `https://api.payments.example.org/health`; a port monitor on `db-primary.internal:5432`; a ping monitor on `10.0.4.12`):

1. A website monitor gives rows in this order: Type, Address, Severity, Alerts through. The address is the URL.
2. A port monitor shows the address as `hostname:port`.
3. A ping monitor shows the hostname alone.
4. Severity is shown as "Critical", "Normal" or "Low".
5. "Alerts through" lists the names of the channels whose id is `true` in `notificationIDList`, joined with a comma and a space, and shows "None" when no channel is attached or the list is missing.
6. A channel id that is attached but no longer in the channel list is ignored.

Define the exact function signature in the test: `monitorDetails(monitor: Monitor, channels: Channel[]): { label: string; value: string }[]`.

- [ ] **Step 2: Run it and see it fail**, `npx jest src/core/monitors/details.test.ts`.
- [ ] **Step 3: Write `details.ts`** with that signature. Pure: no `react`, no `expo-*`, no `react-native`.
- [ ] **Step 4: Run it and see it pass.**
- [ ] **Step 5: Render it** in `mobile/src/app/monitor/[id].tsx`: a `Card` titled "Details" placed between the three tiles and "Recent checks". One row per detail: label in `Text variant="caption" tone="secondary"`, value in `Text mono` (values like addresses are technical), the value `numberOfLines={2}` and `selectable` so the address can be copied. Get the channels from the store the way `mobile/src/app/(tabs)/alerts.tsx` does. Keep the screen's existing `Screen` and primitives. No hex colors, spacing from `space`.
- [ ] **Step 6: Run the checks**: `npx jest` (whole suite once), `npx tsc --noEmit`, `CI=1 npx expo lint`.

---

### Task 3 (not for a subagent): outlines on the Mobile app settings page

Done by the planner with a browser, after Tasks 1 and 2, because it needs the rendered page. Scope: the borders of the cards and fields on Settings, Mobile app are too faint and do not line up. Fix the cause in `src/components/ui/` or `src/assets/ui/theme.css`, lint, rebuild the web app once, and check it in both themes.
