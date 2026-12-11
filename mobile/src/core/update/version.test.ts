import { isNewerVersion } from "./version";

describe("isNewerVersion()", () => {
    it("compares numbers, so 1.10.0 is newer than 1.9.2", () => {
        expect(isNewerVersion("1.10.0", "1.9.2")).toBe(true);
    });

    it("is false for the same version and for an older one", () => {
        expect(isNewerVersion("1.2.0", "1.2.0")).toBe(false);
        expect(isNewerVersion("1.2.0", "1.3.0")).toBe(false);
    });

    it("counts a missing part as zero", () => {
        expect(isNewerVersion("1.2", "1.2.0")).toBe(false);
        expect(isNewerVersion("1.2.1", "1.2")).toBe(true);
    });

    it("is false when either side is not plain numbers, so pre-releases never prompt", () => {
        expect(isNewerVersion("1.2.0-beta.1", "1.1.0")).toBe(false);
        expect(isNewerVersion("latest", "1.0.0")).toBe(false);
        expect(isNewerVersion("1.0.0", "")).toBe(false);
    });
});
