import { defaultServerAddress } from "./defaultServer";

describe("defaultServerAddress", () => {
    it.each([undefined, null, "https://statusboard.fynix.digital", 42, true])("returns an empty string for %p", (extra) => {
        expect(defaultServerAddress(extra)).toBe("");
    });

    it("returns an empty string when defaultServerUrl is missing", () => {
        expect(defaultServerAddress({ eas: { projectId: "abc" } })).toBe("");
    });

    it.each([42, { url: "https://statusboard.fynix.digital" }, null, ["https://statusboard.fynix.digital"]])(
        "returns an empty string when defaultServerUrl is %p",
        (defaultServerUrl) => {
            expect(defaultServerAddress({ defaultServerUrl })).toBe("");
        },
    );

    it.each(["", "   ", "\n\t "])("returns an empty string for the blank value %p", (defaultServerUrl) => {
        expect(defaultServerAddress({ defaultServerUrl })).toBe("");
    });

    it("returns the trimmed address", () => {
        expect(defaultServerAddress({ defaultServerUrl: " https://statusboard.fynix.digital " })).toBe(
            "https://statusboard.fynix.digital",
        );
    });
});
