import {
    CHANNEL_TYPES,
    channelTypeLabel,
    defaultValues,
    fieldsFor,
    isEditableChannelType,
    toNotification,
    validateChannel,
    valuesFromConfig,
    type ChannelType,
} from "./forms";

const keys = (type: ChannelType) => fieldsFor(type).map((f) => f.key);

describe("channel types", () => {
    it("recognises the four editable types", () => {
        expect(isEditableChannelType("smtp")).toBe(true);
        expect(isEditableChannelType("Brevo")).toBe(true);
        expect(isEditableChannelType("teams")).toBe(true);
        expect(isEditableChannelType("webhook")).toBe(true);
        expect(isEditableChannelType("MobilePush")).toBe(false);
        expect(isEditableChannelType("brevo")).toBe(false);
    });

    it("lists the picker in order and every type has fields", () => {
        expect(CHANNEL_TYPES.map((c) => c.type)).toEqual(["Brevo", "smtp", "teams", "webhook"]);
        expect(CHANNEL_TYPES.map((c) => c.title)).toEqual(["Email (Brevo)", "Email (SMTP)", "Microsoft Teams", "Webhook"]);
        for (const item of CHANNEL_TYPES) {
            expect(fieldsFor(item.type).length).toBeGreaterThan(0);
        }
    });

    it("uses the server field names per type", () => {
        expect(keys("Brevo")).toEqual(["brevoApiKey", "brevoFromEmail", "brevoFromName", "brevoToEmail", "brevoCcEmail", "brevoBccEmail", "brevoSubject"]);
        expect(keys("smtp")).toEqual(["smtpHost", "smtpPort", "smtpSecure", "smtpUsername", "smtpPassword", "smtpFrom", "smtpTo", "smtpCC", "smtpBCC", "customSubject"]);
        expect(keys("teams")).toEqual(["webhookUrl", "teamsEnableTags"]);
        expect(keys("webhook")).toEqual(["webhookURL", "httpMethod", "webhookContentType", "webhookCustomBody", "webhookAdditionalHeaders"]);
    });
});

describe("defaultValues()", () => {
    it("returns the documented defaults", () => {
        expect(defaultValues("Brevo")).toEqual({
            brevoApiKey: "",
            brevoFromEmail: "",
            brevoFromName: "Status Board",
            brevoToEmail: "",
            brevoCcEmail: "",
            brevoBccEmail: "",
            brevoSubject: "Notification from Your Status Board",
        });
        expect(defaultValues("smtp")).toEqual({
            smtpHost: "",
            smtpPort: "587",
            smtpSecure: false,
            smtpUsername: "",
            smtpPassword: "",
            smtpFrom: "",
            smtpTo: "",
            smtpCC: "",
            smtpBCC: "",
            customSubject: "",
        });
        expect(defaultValues("teams")).toEqual({ webhookUrl: "", teamsEnableTags: false });
        expect(defaultValues("webhook")).toEqual({
            webhookURL: "",
            httpMethod: "post",
            webhookContentType: "json",
            webhookCustomBody: "",
            webhookAdditionalHeaders: "",
        });
    });
});

describe("valuesFromConfig()", () => {
    it("turns a numeric port into text", () => {
        const values = valuesFromConfig("smtp", { smtpHost: "mail.internal", smtpPort: 465, smtpSecure: true });
        expect(values.smtpPort).toBe("465");
        expect(values.smtpHost).toBe("mail.internal");
        expect(values.smtpSecure).toBe(true);
    });

    it("accepts a numeric string port", () => {
        expect(valuesFromConfig("smtp", { smtpPort: "2525" }).smtpPort).toBe("2525");
    });

    it("falls back to the default for a wrongly typed value", () => {
        const values = valuesFromConfig("webhook", { httpMethod: 7, webhookURL: null, webhookContentType: "form-data" });
        expect(values.httpMethod).toBe("post");
        expect(values.webhookURL).toBe("");
        expect(values.webhookContentType).toBe("form-data");
    });

    it("returns the defaults for an empty config", () => {
        expect(valuesFromConfig("teams", {})).toEqual(defaultValues("teams"));
    });
});

describe("validateChannel()", () => {
    const smtp = { ...defaultValues("smtp"), smtpHost: "mail.internal", smtpFrom: "Status Board <alerts@shop.example>", smtpTo: "oncall@shop.example" };
    const brevo = { ...defaultValues("Brevo"), brevoApiKey: "xkeysib-1", brevoFromEmail: "alerts@shop.example", brevoToEmail: "oncall@shop.example" };
    const teams = { ...defaultValues("teams"), webhookUrl: "https://outlook.office.com/webhook/abc" };
    const webhook = { ...defaultValues("webhook"), webhookURL: "https://hooks.shop.example/alerts" };

    it("accepts valid configurations", () => {
        expect(validateChannel("smtp", "Oncall mail", smtp)).toEqual({});
        expect(validateChannel("Brevo", "Brevo mail", brevo)).toEqual({});
        expect(validateChannel("teams", "Ops Teams", teams)).toEqual({});
        expect(validateChannel("webhook", "Pager hook", webhook)).toEqual({});
    });

    it("asks for a name", () => {
        expect(validateChannel("teams", "   ", teams)).toEqual({ name: "Enter a name" });
    });

    it("asks for required fields in lower case", () => {
        expect(validateChannel("Brevo", "x", { ...brevo, brevoApiKey: " " })).toEqual({ brevoApiKey: "Enter api key" });
        expect(validateChannel("smtp", "x", { ...smtp, smtpHost: "" })).toEqual({ smtpHost: "Enter host" });
    });

    it("checks email addresses and cc lists", () => {
        expect(validateChannel("Brevo", "x", { ...brevo, brevoToEmail: "oncall" }).brevoToEmail).toBe("Enter a valid email address");
        expect(validateChannel("Brevo", "x", { ...brevo, brevoCcEmail: "a@shop.example, nope" }).brevoCcEmail).toBe("Enter valid email addresses separated by commas");
        expect(validateChannel("Brevo", "x", { ...brevo, brevoBccEmail: "a@shop.example, b@shop.example" })).toEqual({});
    });

    it("checks the smtp port", () => {
        for (const port of ["0", "70000", "abc", "25.5"]) {
            expect(validateChannel("smtp", "x", { ...smtp, smtpPort: port }).smtpPort).toBe("Enter a port from 1 to 65535");
        }
        expect(validateChannel("smtp", "x", { ...smtp, smtpPort: "65535" })).toEqual({});
    });

    it("requires an http or https address", () => {
        expect(validateChannel("teams", "x", { ...teams, webhookUrl: "outlook.office.com/x" }).webhookUrl).toBe("Enter an address that starts with http:// or https://");
        expect(validateChannel("webhook", "x", { ...webhook, webhookURL: "ftp://x" }).webhookURL).toBe("Enter an address that starts with http:// or https://");
    });

    it("checks the extra headers are a JSON object", () => {
        expect(validateChannel("webhook", "x", { ...webhook, webhookAdditionalHeaders: "[1]" }).webhookAdditionalHeaders).toBe("Enter the headers as a JSON object");
        expect(validateChannel("webhook", "x", { ...webhook, webhookAdditionalHeaders: "{bad" }).webhookAdditionalHeaders).toBe("Enter the headers as a JSON object");
        expect(validateChannel("webhook", "x", { ...webhook, webhookAdditionalHeaders: "null" }).webhookAdditionalHeaders).toBe("Enter the headers as a JSON object");
        expect(validateChannel("webhook", "x", { ...webhook, webhookAdditionalHeaders: '{"Authorization": "Bearer t"}' })).toEqual({});
    });

    it("ignores content type and custom body for a GET webhook", () => {
        expect(validateChannel("webhook", "x", { ...webhook, httpMethod: "get", webhookContentType: "custom", webhookCustomBody: "" })).toEqual({});
    });

    it("requires a custom body when the content type is custom", () => {
        expect(validateChannel("webhook", "x", { ...webhook, webhookContentType: "custom", webhookCustomBody: " " })).toEqual({ webhookCustomBody: "Enter custom body" });
    });

    it("allows empty optional fields", () => {
        expect(validateChannel("smtp", "x", { ...smtp, smtpUsername: "", smtpPassword: "", smtpCC: "", smtpBCC: "", customSubject: "" })).toEqual({});
    });
});

describe("toNotification()", () => {
    it("builds a typed smtp notification", () => {
        const notification = toNotification({
            type: "smtp",
            name: "  Oncall mail ",
            values: { ...defaultValues("smtp"), smtpHost: " mail.internal ", smtpPort: "465", smtpSecure: true },
            isDefault: true,
            applyExisting: false,
        });
        expect(notification).toMatchObject({
            name: "Oncall mail",
            type: "smtp",
            smtpHost: "mail.internal",
            smtpPort: 465,
            smtpSecure: true,
            isDefault: true,
            applyExisting: false,
        });
    });

    it("keeps keys the form does not own and lets form keys win", () => {
        const notification = toNotification({
            type: "smtp",
            name: "Oncall mail",
            values: { ...defaultValues("smtp"), smtpHost: "new.internal" },
            isDefault: false,
            applyExisting: false,
            base: { smtpDkimDomain: "example.com", userId: "u1", smtpHost: "old.internal", type: "smtp" },
        });
        expect(notification.smtpDkimDomain).toBe("example.com");
        expect(notification.userId).toBe("u1");
        expect(notification.smtpHost).toBe("new.internal");
    });

    it("does not trim a custom body or extra headers", () => {
        const notification = toNotification({
            type: "webhook",
            name: "Pager hook",
            values: { ...defaultValues("webhook"), webhookURL: " https://hooks.shop.example/a ", webhookCustomBody: "  {{ msg }}\n", webhookAdditionalHeaders: ' {"A": "b"} ' },
            isDefault: false,
            applyExisting: true,
        });
        expect(notification.webhookURL).toBe("https://hooks.shop.example/a");
        expect(notification.webhookCustomBody).toBe("  {{ msg }}\n");
        expect(notification.webhookAdditionalHeaders).toBe(' {"A": "b"} ');
        expect(notification.applyExisting).toBe(true);
    });
});

describe("channelTypeLabel()", () => {
    it("names the known types", () => {
        expect(channelTypeLabel("MobilePush")).toBe("Phone push");
        expect(channelTypeLabel("smtp")).toBe("Email (SMTP)");
        expect(channelTypeLabel("Brevo")).toBe("Email (Brevo)");
        expect(channelTypeLabel("teams")).toBe("Microsoft Teams");
        expect(channelTypeLabel("webhook")).toBe("Webhook");
    });

    it("passes unknown types through", () => {
        expect(channelTypeLabel("telegram")).toBe("telegram");
        expect(channelTypeLabel("unknown")).toBe("Unknown");
    });
});
