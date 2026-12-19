export type ChannelType = "Brevo" | "smtp" | "teams" | "webhook";
export const EDITABLE_CHANNEL_TYPES: readonly ChannelType[] = ["Brevo", "smtp", "teams", "webhook"];

export function isEditableChannelType(type: string): type is ChannelType {
    return (EDITABLE_CHANNEL_TYPES as readonly string[]).includes(type);
}

export type ChannelValues = Record<string, string | boolean>;

export interface FieldSpec {
    /** The server's field name, for example "smtpHost" */
    key: string;
    label: string;
    kind: "text" | "secret" | "number" | "multiline" | "switch" | "choice";
    required?: boolean;
    help?: string;
    placeholder?: string;
    keyboard?: "default" | "url" | "email" | "number";
    mono?: boolean;
    /** kind "choice" */
    options?: { value: string; label: string }[];
    /** The field is shown and validated only when this returns true. Absent means always. */
    showWhen?: (values: ChannelValues) => boolean;
}

/** One entry of the type picker */
export const CHANNEL_TYPES: { type: ChannelType; title: string; help: string }[] = [
    { type: "Brevo", title: "Email (Brevo)", help: "Send alerts by email through a Brevo account" },
    { type: "smtp", title: "Email (SMTP)", help: "Send alerts through your own mail server" },
    { type: "teams", title: "Microsoft Teams", help: "Post alerts to a Teams channel" },
    { type: "webhook", title: "Webhook", help: "Send alerts to any web address" },
];

const COMMA_HELP = "Separate several addresses with commas";

const FIELDS: Record<ChannelType, FieldSpec[]> = {
    Brevo: [
        { key: "brevoApiKey", label: "API key", kind: "secret", required: true },
        { key: "brevoFromEmail", label: "From email", kind: "text", required: true, keyboard: "email" },
        { key: "brevoFromName", label: "From name", kind: "text", help: "Shown as the sender" },
        { key: "brevoToEmail", label: "To email", kind: "text", required: true, keyboard: "email" },
        { key: "brevoCcEmail", label: "Cc", kind: "text", keyboard: "email", help: COMMA_HELP },
        { key: "brevoBccEmail", label: "Bcc", kind: "text", keyboard: "email", help: COMMA_HELP },
        { key: "brevoSubject", label: "Subject", kind: "text" },
    ],
    smtp: [
        { key: "smtpHost", label: "Host", kind: "text", required: true, mono: true },
        { key: "smtpPort", label: "Port", kind: "number", required: true, keyboard: "number", mono: true },
        { key: "smtpSecure", label: "Encrypt with TLS from the start", kind: "switch", help: "Off uses STARTTLS, usually port 587. On is usually port 465" },
        { key: "smtpUsername", label: "Username", kind: "text" },
        { key: "smtpPassword", label: "Password", kind: "secret" },
        { key: "smtpFrom", label: "From", kind: "text", required: true, placeholder: "Status Board <alerts@example.com>" },
        { key: "smtpTo", label: "To", kind: "text", required: true },
        { key: "smtpCC", label: "Cc", kind: "text" },
        { key: "smtpBCC", label: "Bcc", kind: "text" },
        { key: "customSubject", label: "Subject", kind: "text", help: "Leave empty for the default subject" },
    ],
    teams: [
        { key: "webhookUrl", label: "Webhook address", kind: "text", required: true, keyboard: "url", mono: true },
        { key: "teamsEnableTags", label: "Include monitor tags", kind: "switch" },
    ],
    webhook: [
        { key: "webhookURL", label: "Address", kind: "text", required: true, keyboard: "url", mono: true },
        {
            key: "httpMethod",
            label: "Method",
            kind: "choice",
            options: [
                { value: "post", label: "POST" },
                { value: "get", label: "GET" },
            ],
        },
        {
            key: "webhookContentType",
            label: "Body",
            kind: "choice",
            options: [
                { value: "json", label: "JSON" },
                { value: "form-data", label: "Form data" },
                { value: "custom", label: "Custom" },
            ],
            showWhen: (values) => values.httpMethod === "post",
        },
        {
            key: "webhookCustomBody",
            label: "Custom body",
            kind: "multiline",
            required: true,
            mono: true,
            help: "Use {{ msg }} for the alert text",
            showWhen: (values) => values.httpMethod === "post" && values.webhookContentType === "custom",
        },
        { key: "webhookAdditionalHeaders", label: "Extra headers", kind: "multiline", mono: true, placeholder: '{"Authorization": "Bearer token"}', help: "A JSON object" },
    ],
};

export function fieldsFor(type: ChannelType): FieldSpec[] {
    return FIELDS[type];
}

const DEFAULT_OVERRIDES: Record<ChannelType, ChannelValues> = {
    Brevo: { brevoFromName: "Status Board", brevoSubject: "Notification from Your Status Board" },
    smtp: { smtpPort: "587", smtpSecure: false },
    teams: { teamsEnableTags: false },
    webhook: { httpMethod: "post", webhookContentType: "json" },
};

function defaultFor(type: ChannelType, spec: FieldSpec): string | boolean {
    const override = DEFAULT_OVERRIDES[type][spec.key];
    if (override !== undefined) {
        return override;
    }
    return spec.kind === "switch" ? false : "";
}

export function defaultValues(type: ChannelType): ChannelValues {
    return Object.fromEntries(fieldsFor(type).map((spec) => [spec.key, defaultFor(type, spec)]));
}

/** Values for the form from a stored config. Missing or wrongly typed keys fall back to the defaults. */
export function valuesFromConfig(type: ChannelType, config: Record<string, unknown>): ChannelValues {
    const values: ChannelValues = {};
    for (const spec of fieldsFor(type)) {
        const stored = config[spec.key];
        const fallback = defaultFor(type, spec);
        if (spec.kind === "switch") {
            values[spec.key] = typeof stored === "boolean" ? stored : fallback;
        } else if (spec.kind === "number") {
            const numeric = typeof stored === "number" || (typeof stored === "string" && stored.trim() !== "" && Number.isFinite(Number(stored)));
            values[spec.key] = numeric ? String(stored).trim() : fallback;
        } else {
            values[spec.key] = typeof stored === "string" ? stored : fallback;
        }
    }
    return values;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HTTP_URL = /^https?:\/\/\S+$/i;
const KEEP_AS_TYPED = new Set(["webhookCustomBody", "webhookAdditionalHeaders"]);

function text(values: ChannelValues, key: string): string {
    const value = values[key];
    return typeof value === "string" ? value : "";
}

function isJsonObject(source: string): boolean {
    try {
        const parsed: unknown = JSON.parse(source);
        return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
    } catch {
        return false;
    }
}

function fieldProblem(spec: FieldSpec, values: ChannelValues): string | null {
    const value = text(values, spec.key).trim();
    if (value === "") {
        return spec.required && spec.kind !== "switch" && spec.kind !== "choice" ? `Enter ${spec.label.toLowerCase()}` : null;
    }
    switch (spec.key) {
        case "brevoFromEmail":
        case "brevoToEmail":
            return EMAIL.test(value) ? null : "Enter a valid email address";
        case "brevoCcEmail":
        case "brevoBccEmail":
            return value.split(",").every((part) => EMAIL.test(part.trim())) ? null : "Enter valid email addresses separated by commas";
        case "smtpPort": {
            const port = Number(value);
            return /^\d+$/.test(value) && port >= 1 && port <= 65535 ? null : "Enter a port from 1 to 65535";
        }
        case "webhookUrl":
        case "webhookURL":
            return HTTP_URL.test(value) ? null : "Enter an address that starts with http:// or https://";
        case "webhookAdditionalHeaders":
            return isJsonObject(value) ? null : "Enter the headers as a JSON object";
        default:
            return null;
    }
}

/** Errors by field key, plus `name`. Empty object means valid. */
export function validateChannel(type: ChannelType, name: string, values: ChannelValues): Record<string, string> {
    const errors: Record<string, string> = {};
    if (name.trim() === "") {
        errors.name = "Enter a name";
    }
    for (const spec of fieldsFor(type)) {
        if (spec.showWhen && !spec.showWhen(values)) {
            continue;
        }
        const problem = fieldProblem(spec, values);
        if (problem) {
            errors[spec.key] = problem;
        }
    }
    return errors;
}

export function toNotification(input: {
    type: ChannelType;
    name: string;
    values: ChannelValues;
    isDefault: boolean;
    applyExisting: boolean;
    /** The stored config when editing, so keys the form does not know are kept */
    base?: Record<string, unknown>;
}): Record<string, unknown> {
    const owned: Record<string, unknown> = {};
    for (const spec of fieldsFor(input.type)) {
        const value = input.values[spec.key];
        if (spec.kind === "switch") {
            owned[spec.key] = value === true;
        } else if (spec.kind === "number") {
            owned[spec.key] = Number(text(input.values, spec.key));
        } else {
            const raw = text(input.values, spec.key);
            owned[spec.key] = KEEP_AS_TYPED.has(spec.key) ? raw : raw.trim();
        }
    }
    return { ...input.base, ...owned, name: input.name.trim(), type: input.type, isDefault: input.isDefault, applyExisting: input.applyExisting };
}

const TYPE_LABELS: Record<string, string> = {
    MobilePush: "Phone push",
    smtp: "Email (SMTP)",
    Brevo: "Email (Brevo)",
    teams: "Microsoft Teams",
    webhook: "Webhook",
    AIAgentAutofix: "AI Agent Auto-fix",
    unknown: "Unknown",
};

/** "Phone push", "Email (SMTP)" and so on; the raw type for anything unknown, "Unknown" for "unknown" */
export function channelTypeLabel(type: string): string {
    return TYPE_LABELS[type] ?? type;
}
