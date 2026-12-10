import { parseAlertPayload, parseAndroidDisplay, type AlertPayload } from "./payload";

const payload: AlertPayload = {
    v: 2,
    type: "emergency",
    ring: true,
    sessionId: 7,
    stage: 1,
    state: "ringing",
    count: 1,
    incidents: [{ key: "12@2026-12-03 09:14:02.000", monitorId: 12, name: "Payments API" }],
};

describe("parseAlertPayload()", () => {
    it("accepts the payload object itself", () => {
        expect(parseAlertPayload(payload)).toEqual(payload);
    });

    it("accepts an Android data map whose body is a JSON string", () => {
        expect(parseAlertPayload({ title: "x", body: JSON.stringify(payload) })).toEqual(payload);
    });

    it("accepts an iPhone payload whose body is an object", () => {
        expect(parseAlertPayload({ body: payload })).toEqual(payload);
    });

    it("accepts the dataString wrapper of an Android background task", () => {
        expect(parseAlertPayload({ dataString: JSON.stringify({ body: JSON.stringify(payload) }) })).toEqual(payload);
    });

    it("keeps the issue id of an error alert and still reads an alert that has none", () => {
        const errorNotice = { v: 2, type: "notice", ring: false, incidentKey: "", monitorId: 0, issueId: 41 };

        expect(parseAlertPayload({ body: JSON.stringify(errorNotice) })).toEqual(errorNotice);
        expect(parseAlertPayload({ ...errorNotice, issueId: undefined })?.issueId).toBeUndefined();
    });

    it.each([
        ["a wrong version", { ...payload, v: 1 }],
        ["an unknown type", { ...payload, type: "page" }],
        ["a missing ring flag", { v: 2, type: "alert" }],
        ["invalid JSON in body", { body: "{not json" }],
        ["null", null],
        ["a string", "text"],
        ["an empty object", {}],
    ])("returns null for %s", (_name, input) => {
        expect(parseAlertPayload(input)).toBeNull();
    });
});

describe("parseAndroidDisplay()", () => {
    const data = {
        title: "Payments API is down",
        message: "Not responding",
        channelId: "emergency",
        tag: "session-7",
        categoryId: "emergency",
        sticky: "true",
        body: JSON.stringify(payload),
    };

    it("reads a full data map", () => {
        expect(parseAndroidDisplay(data)).toEqual({
            title: "Payments API is down",
            message: "Not responding",
            channelId: "emergency",
            tag: "session-7",
            categoryId: "emergency",
            sticky: true,
        });
    });

    it("gives a null category and no sticky when they are absent", () => {
        const { categoryId: _categoryId, sticky: _sticky, ...rest } = data;

        expect(parseAndroidDisplay(rest)).toMatchObject({ categoryId: null, sticky: false });
    });

    it("reads the dataString wrapper", () => {
        expect(parseAndroidDisplay({ dataString: JSON.stringify(data) })).toMatchObject({ channelId: "emergency", sticky: true });
    });

    it("returns null when the channel is missing", () => {
        const { channelId: _channelId, ...rest } = data;

        expect(parseAndroidDisplay(rest)).toBeNull();
    });
});
