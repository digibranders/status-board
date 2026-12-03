export type MonitorType = "http" | "keyword" | "ping" | "port" | "push";
export type Severity = "critical" | "normal" | "low";

export interface NewMonitorInput {
    type: MonitorType;
    name: string;
    /** A web address for website and keyword monitors, a host name or IP for ping and port, unused for heartbeat */
    address: string;
    port?: number;
    keyword?: string;
    invertKeyword?: boolean;
    intervalSeconds: number;
    /** How many failed checks in a row before the monitor is down and alerts */
    confirmChecks: 1 | 2 | 3;
    severity: Severity;
    notificationIds: number[];
}

/** Fields of the server's `add` event. The server has no defaults of its own, so the full set is sent. */
export interface MonitorPayload {
    type: MonitorType;
    name: string;
    parent: null;
    url: string;
    hostname?: string;
    port?: number;
    keyword?: string;
    invertKeyword?: boolean;
    pushToken?: string;
    method: "GET";
    interval: number;
    /** Seconds; 80 percent of the interval, as in the web form. The server reads 0 as unset. */
    timeout: number;
    retryInterval: number;
    resendInterval: number;
    maxretries: number;
    severity: Severity;
    notificationIDList: Record<number, true>;
    ignoreTls: boolean;
    upsideDown: boolean;
    expiryNotification: boolean;
    domainExpiryNotification: boolean;
    maxredirects: number;
    accepted_statuscodes: string[];
    conditions: unknown[];
    kafkaProducerBrokers: string[];
    kafkaProducerSaslOptions: { mechanism: string };
    rabbitmqNodes: string[];
}

export const MIN_INTERVAL_SECONDS = 20;
const MAX_RETRY_INTERVAL_SECONDS = 60;

/** Confirming with N checks means N minus one retries after the first failed check. */
export function retriesFromChecks(checks: number): number {
    return checks - 1;
}

/** A readable default name for an address, its host. */
export function suggestName(address: string): string {
    const text = address.trim();
    if (text === "") {
        return "";
    }
    const withoutScheme = text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
    return withoutScheme.split(/[/?#]/)[0] ?? "";
}

/** @returns A message for the first problem, or null when the monitor can be created */
export function validateNewMonitor(input: NewMonitorInput): string | null {
    if (input.name.trim() === "") {
        return "Enter a name";
    }

    const needsUrl = input.type === "http" || input.type === "keyword";
    if (needsUrl && !/^https?:\/\/\S+$/i.test(input.address.trim())) {
        return "Enter a web address that starts with http:// or https://";
    }
    if ((input.type === "ping" || input.type === "port") && input.address.trim() === "") {
        return "Enter a host name or IP address";
    }

    if (!Number.isInteger(input.intervalSeconds) || input.intervalSeconds < MIN_INTERVAL_SECONDS) {
        return "Check at least every 20 seconds or less often";
    }
    if (![1, 2, 3].includes(input.confirmChecks)) {
        return "Confirm failures with 1, 2 or 3 checks";
    }

    if (input.type === "keyword" && (input.keyword ?? "").trim() === "") {
        return "Enter the text to look for";
    }
    if (input.type === "port") {
        const port = input.port;
        if (port === undefined || !Number.isInteger(port) || port < 1 || port > 65535) {
            return "Enter a port from 1 to 65535";
        }
    }
    return null;
}

/**
 * Build the object for the server's `add` event.
 * @param generateToken Makes the 32 character token of a heartbeat monitor
 * @throws Error with the message from `validateNewMonitor`
 */
export function newMonitor(input: NewMonitorInput, generateToken: () => string): MonitorPayload {
    const problem = validateNewMonitor(input);
    if (problem) {
        throw new Error(problem);
    }

    const payload: MonitorPayload = {
        type: input.type,
        name: input.name.trim(),
        parent: null,
        url: input.type === "http" || input.type === "keyword" ? input.address.trim() : "https://",
        method: "GET",
        interval: input.intervalSeconds,
        timeout: Math.floor(input.intervalSeconds * 0.8),
        retryInterval: Math.min(MAX_RETRY_INTERVAL_SECONDS, input.intervalSeconds),
        resendInterval: 0,
        maxretries: retriesFromChecks(input.confirmChecks),
        severity: input.severity,
        notificationIDList: Object.fromEntries(input.notificationIds.map((id) => [id, true])) as Record<number, true>,
        ignoreTls: false,
        upsideDown: false,
        expiryNotification: false,
        domainExpiryNotification: true,
        maxredirects: 10,
        accepted_statuscodes: ["200-299"],
        conditions: [],
        kafkaProducerBrokers: [],
        kafkaProducerSaslOptions: { mechanism: "None" },
        rabbitmqNodes: [],
    };

    if (input.type === "keyword") {
        payload.keyword = (input.keyword ?? "").trim();
        payload.invertKeyword = input.invertKeyword === true;
    }
    if (input.type === "ping" || input.type === "port") {
        payload.hostname = input.address.trim();
    }
    if (input.type === "port") {
        payload.port = input.port;
    }
    if (input.type === "push") {
        payload.pushToken = generateToken();
    }
    return payload;
}
