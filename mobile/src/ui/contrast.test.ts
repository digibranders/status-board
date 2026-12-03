import { contrastRatio } from "./contrast";
import { themes } from "./tokens";

describe("contrastRatio()", () => {
    it("matches the WCAG reference values", () => {
        expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
        expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
        expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    });
});

describe.each(Object.entries(themes))("%s theme", (_name, t) => {
    it("keeps body and secondary text at 4.5:1 or better on every surface", () => {
        for (const surface of [t.bg, t.surface, t.surfaceHigh]) {
            expect(contrastRatio(t.text, surface)).toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(t.textSecondary, surface)).toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(t.textTertiary, surface)).toBeGreaterThanOrEqual(4.5);
        }
    });

    it("keeps status and accent text readable on surfaces", () => {
        for (const surface of [t.bg, t.surface]) {
            expect(contrastRatio(t.upText, surface)).toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(t.downText, surface)).toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(t.warnText, surface)).toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(t.accent, surface)).toBeGreaterThanOrEqual(4.5);
        }
    });

    it("keeps status text readable on its own tint", () => {
        expect(contrastRatio(t.downText, t.downTint)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(t.warnText, t.warnTint)).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps the primary button label readable", () => {
        expect(contrastRatio(t.primaryLabel, t.primaryFill)).toBeGreaterThanOrEqual(4.5);
    });

    it("never uses pure black or pure white as a page background", () => {
        expect(t.bg.toLowerCase()).not.toBe("#000000");
        expect(t.bg.toLowerCase()).not.toBe("#ffffff");
    });
});
