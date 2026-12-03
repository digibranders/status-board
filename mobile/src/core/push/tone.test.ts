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
