import type { ConnectionState } from "../api/connection";
import { formatServerDuration } from "../servers/format";

export const SUPPORT_EMAIL = "developer@fynix.digital";

const UNKNOWN = "-";

const DATABASE_NAMES: Record<string, string> = {
    sqlite: "SQLite",
    mariadb: "MariaDB",
    "embedded-mariadb": "MariaDB",
};

/** What the server says about itself. Null marks what it did not send, for example because it is older than the app. */
export interface ServerInfo {
    version: string;
    /** Unix seconds */
    startedAt: number | null;
    database: string | null;
    runsOn: string | null;
    container: boolean | null;
    timezone: string | null;
}

const textOf = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);

/**
 * Reads the server's `info` event. It comes twice per connection: before the sign-in is accepted without the version,
 * and after it in full. The first one is of no use here and gives null.
 */
export function parseServerInfo(input: unknown): ServerInfo | null {
    if (typeof input !== "object" || input === null) {
        return null;
    }
    const { version, startedAt, dbType, isContainer, runtime, serverTimezone } = input as Record<string, unknown>;
    const knownVersion = textOf(version);
    if (knownVersion === null) {
        return null;
    }
    const { platform, arch } = (runtime ?? {}) as Record<string, unknown>;
    const database = textOf(dbType);
    return {
        version: knownVersion,
        startedAt: typeof startedAt === "number" && Number.isFinite(startedAt) ? startedAt : null,
        database: database === null ? null : (DATABASE_NAMES[database] ?? database),
        runsOn: [textOf(platform), textOf(arch)].filter(Boolean).join(" ") || null,
        container: typeof isContainer === "boolean" ? isContainer : null,
        timezone: textOf(serverTimezone),
    };
}

/** How long the server has been up, such as "2d 4h". */
export function runningFor(info: ServerInfo | null, nowMs: number): string {
    return info?.startedAt == null ? UNKNOWN : formatServerDuration(nowMs / 1000 - info.startedAt);
}

export function aboutFacts(info: ServerInfo | null, appVersion: string): { label: string; value: string }[] {
    const container = info?.container == null ? UNKNOWN : info.container ? "Yes" : "No";
    return [
        { label: "App version", value: appVersion || UNKNOWN },
        { label: "Server version", value: info?.version ?? UNKNOWN },
        { label: "Database", value: info?.database ?? UNKNOWN },
        { label: "Runs on", value: info?.runsOn ?? UNKNOWN },
        { label: "In a container", value: container },
        { label: "Server timezone", value: info?.timezone ?? UNKNOWN },
    ];
}

/** The one line under the pulse. A lost connection comes before a waiting update, because it makes the details old. */
export function aboutState({ connection, host, newVersion }: { connection: ConnectionState; host: string; newVersion: string | null }): { tone: "up" | "warn"; text: string } {
    if (connection !== "live") {
        return { tone: "warn", text: `Not connected to ${host}. The details below may be old.` };
    }
    if (newVersion !== null) {
        return { tone: "warn", text: `Version ${newVersion} of the app is ready. Update it in Settings.` };
    }
    return { tone: "up", text: `Connected to ${host}` };
}
