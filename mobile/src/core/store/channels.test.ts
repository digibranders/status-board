import { parseChannels } from "./channels";

describe("parseChannels()", () => {
    it("reads the type from the stored config JSON", () => {
        const channels = parseChannels([
            { id: 1, name: "Phone push", config: JSON.stringify({ type: "MobilePush" }), active: true, isDefault: true },
            { id: 2, name: "Oncall", config: JSON.stringify({ type: "smtp" }), active: true, isDefault: false },
        ]);

        expect(channels).toEqual([
            { id: 1, name: "Phone push", type: "MobilePush", isDefault: true },
            { id: 2, name: "Oncall", type: "smtp", isDefault: false },
        ]);
    });

    it("keeps a channel whose config cannot be read and marks its type unknown", () => {
        expect(parseChannels([{ id: 3, name: "Broken", config: "{nope", active: true, isDefault: false }])).toEqual([
            { id: 3, name: "Broken", type: "unknown", isDefault: false },
        ]);
    });

    it("treats a missing default flag as false", () => {
        expect(parseChannels([{ id: 4, name: "X", config: "{}", active: true }])[0]?.isDefault).toBe(false);
    });
});
