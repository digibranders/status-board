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
