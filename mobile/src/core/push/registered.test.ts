import { isThisPhoneRegistered, toEmergencyChannelStatus } from "./registered";

describe("isThisPhoneRegistered", () => {
    it("is false when only other phones of the account are registered", () => {
        expect(isThisPhoneRegistered([{ id: 7 }, { id: 9 }], "12")).toBe(false);
    });

    it("is true when the server lists the id this phone saved at registration", () => {
        expect(isThisPhoneRegistered([{ id: 7 }, { id: 12 }], "12")).toBe(true);
    });

    it("is false when this phone never registered or the saved id is not a number", () => {
        expect(isThisPhoneRegistered([{ id: 7 }], null)).toBe(false);
        expect(isThisPhoneRegistered([{ id: 7 }], "abc")).toBe(false);
    });
});

describe("toEmergencyChannelStatus", () => {
    it("says the channel is missing when it was never created", () => {
        expect(toEmergencyChannelStatus(null)).toEqual({ exists: false, bypassDnd: false });
    });

    it("reports whether the channel breaks through Do Not Disturb", () => {
        expect(toEmergencyChannelStatus({ bypassDnd: true })).toEqual({ exists: true, bypassDnd: true });
        expect(toEmergencyChannelStatus({ bypassDnd: false })).toEqual({ exists: true, bypassDnd: false });
    });
});
