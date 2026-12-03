import { parseChannels } from "./channels";

describe("parseChannels()", () => {
    it("reads the type from the stored config JSON", () => {
        const channels = parseChannels([
            { id: 1, name: "Phone push", config: JSON.stringify({ type: "MobilePush" }), active: true, isDefault: true },
            { id: 2, name: "Oncall", config: JSON.stringify({ type: "smtp" }), active: true, isDefault: false },
        ]);

        expect(channels).toEqual([
            { id: 1, name: "Phone push", type: "MobilePush", isDefault: true, config: { type: "MobilePush" } },
            { id: 2, name: "Oncall", type: "smtp", isDefault: false, config: { type: "smtp" } },
        ]);
    });

    it("keeps a channel whose config cannot be read and marks its type unknown", () => {
        expect(parseChannels([{ id: 3, name: "Broken", config: "{nope", active: true, isDefault: false }])).toEqual([
            { id: 3, name: "Broken", type: "unknown", isDefault: false, config: {} },
        ]);
    });

    it("treats a missing default flag as false", () => {
        expect(parseChannels([{ id: 4, name: "X", config: "{}", active: true }])[0]?.isDefault).toBe(false);
    });

    it("gives an empty config when the JSON is not an object", () => {
        for (const config of ["[1,2]", "null", "\"text\"", "7"]) {
            expect(parseChannels([{ id: 5, name: "Odd", config, active: true }])[0]).toMatchObject({ type: "unknown", config: {} });
        }
    });

    it("keeps the full parsed config", () => {
        const config = { type: "smtp", smtpHost: "mail.internal", smtpPort: 587 };
        expect(parseChannels([{ id: 6, name: "Oncall", config: JSON.stringify(config), active: true }])[0]?.config).toEqual(config);
    });
});
