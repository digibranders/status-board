import { ANDROID_CHANNELS, buildDevicePayload } from "./channels";

describe("ANDROID_CHANNELS", () => {
    const byId = (id: string) => ANDROID_CHANNELS.find((c) => c.id === id);

    it("uses the five channel ids the server puts in its push messages, in order", () => {
        expect(ANDROID_CHANNELS.map((c) => c.id)).toEqual(["emergency", "emergency_repeat", "alerts", "recoveries", "notices"]);
    });

    it("makes both emergency channels max importance, alarm routed, vibrating and able to bypass Do Not Disturb", () => {
        for (const id of ["emergency", "emergency_repeat"]) {
            const channel = byId(id);

            expect(channel).toMatchObject({ importance: "max", audioUsage: "alarm", bypassDnd: true });
            expect(channel?.vibrationPattern.length).toBeGreaterThan(2);
        }
    });

    it("rings the full tone on the repeat channel and the soft tone on the first ring", () => {
        expect(byId("emergency")?.sound).toBe("emergency_soft");
        expect(byId("emergency_repeat")?.sound).toBe("emergency_full");
    });

    it("keeps the notices channel low importance with no sound", () => {
        expect(byId("notices")).toMatchObject({ importance: "low", sound: null });
    });

    it("shows every channel in full on the lock screen", () => {
        expect(ANDROID_CHANNELS.every((c) => c.lockscreen === "public")).toBe(true);
    });
});

describe("buildDevicePayload()", () => {
    it("names the device and reports what the phone can do for alerts", () => {
        const payload = buildDevicePayload({
            token: "fcm-token",
            platform: "android",
            deviceName: "Pixel 9",
            appVersion: "1.0.0",
            osVersion: "16",
            capabilities: { dndBypass: true, fullScreenIntent: false },
        });

        expect(payload).toEqual({
            platform: "android",
            pushToken: "fcm-token",
            deviceName: "Pixel 9",
            appVersion: "1.0.0",
            osVersion: "16",
            capabilities: { dndBypass: true, fullScreenIntent: false },
        });
    });

    it("falls back to a generic name", () => {
        expect(
            buildDevicePayload({ token: "t", platform: "ios", deviceName: null, appVersion: "1", osVersion: "26", capabilities: {} }).deviceName
        ).toBe("Phone");
    });
});
