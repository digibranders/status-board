import type { Channel } from "@/core/store/channels";
import type { Monitor } from "@/core/store/monitorState";

export interface DetailRow {
    label: string;
    value: string;
}

// Mirrors the titles in `features/monitors/types.ts`, which cannot be imported here because it pulls in icons
const TYPE_LABELS: Record<string, string> = {
    http: "Website",
    keyword: "Keyword on a page",
    ping: "Server ping",
    port: "Port",
    push: "Heartbeat",
    "server-agent": "Server agent",
    "server-project": "Server project",
};

const SEVERITY_LABELS: Record<Monitor["severity"], string> = {
    critical: "Critical",
    normal: "Normal",
    low: "Low",
};

function addressOf(monitor: Monitor): string {
    if (monitor.type === "http" || monitor.type === "keyword") {
        return monitor.url ?? "";
    }
    if (monitor.type === "port") {
        return monitor.hostname ? `${monitor.hostname}${monitor.port != null ? `:${monitor.port}` : ""}` : "";
    }
    return monitor.hostname ?? "";
}

/** The rows of the Details card: what the monitor watches and who it alerts. */
export function monitorDetails(monitor: Monitor, channels: Channel[]): DetailRow[] {
    const attached = channels.filter((channel) => monitor.notificationIDList?.[String(channel.id)] === true);
    return [
        { label: "Type", value: TYPE_LABELS[monitor.type] ?? monitor.type },
        { label: "Address", value: addressOf(monitor) || "-" },
        { label: "Severity", value: SEVERITY_LABELS[monitor.severity] ?? monitor.severity },
        { label: "Alerts through", value: attached.length > 0 ? attached.map((channel) => channel.name).join(", ") : "None" },
    ];
}
