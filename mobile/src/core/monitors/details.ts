import type { Channel } from "@/core/store/channels";
import type { Monitor } from "@/core/store/monitorState";
import { formatDay } from "@/ui/format";
import type { MonitorInfo } from "./insight";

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
    group: "Group",
    "json-query": "JSON response",
    "real-browser": "Website in a browser",
    dns: "DNS record",
    docker: "Docker container",
    smtp: "Mail server",
    "websocket-upgrade": "WebSocket",
    postgres: "PostgreSQL",
    mysql: "MySQL",
    mongodb: "MongoDB",
    redis: "Redis",
    vendor: "Outside service",
    "server-metric": "Server",
    "server-agent": "Server agent",
    "server-project": "Server project",
};

const SEVERITY_LABELS: Record<Monitor["severity"], string> = {
    critical: "Critical",
    normal: "Normal",
    low: "Low",
};

function addressOf(monitor: Monitor): string {
    if (monitor.hostname) {
        return `${monitor.hostname}${monitor.port != null ? `:${monitor.port}` : ""}`;
    }
    // The web form leaves "https://" in monitors that have no address
    return monitor.url && monitor.url !== "https://" ? monitor.url : "";
}

function expiry(days: number, date: string): string {
    const when = days < 0 ? "Expired" : `${days} ${days === 1 ? "day" : "days"} left`;
    return `${when} (${formatDay(date)})`;
}

/** The rows of the Details card: what the monitor watches and who it alerts. */
export function monitorDetails(monitor: Monitor, channels: Channel[], info: MonitorInfo = {}): DetailRow[] {
    const attached = channels.filter((channel) => monitor.notificationIDList?.[String(channel.id)] === true);
    return [
        { label: "Type", value: TYPE_LABELS[monitor.type] ?? monitor.type },
        { label: "Address", value: addressOf(monitor) || "-" },
        { label: "Severity", value: SEVERITY_LABELS[monitor.severity] ?? monitor.severity },
        { label: "Alerts through", value: attached.length > 0 ? attached.map((channel) => channel.name).join(", ") : "None" },
        ...(info.certificate
            ? [{ label: "Certificate", value: `${info.certificate.valid ? "" : "Not valid, "}${expiry(info.certificate.daysRemaining, info.certificate.validTo)}` }]
            : []),
        ...(info.domain ? [{ label: "Domain", value: expiry(info.domain.daysRemaining, info.domain.expiresOn) }] : []),
    ];
}
