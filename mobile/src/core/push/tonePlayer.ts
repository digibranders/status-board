import { createAudioPlayer, setAudioModeAsync, type AudioSource } from "expo-audio";
import { toneForStage, type ToneName } from "./tone";

const TONES: Record<ToneName, AudioSource> = {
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
        try {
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
        } finally {
            player.remove();
        }
    } catch {
        // Ignored on purpose
    }
}
