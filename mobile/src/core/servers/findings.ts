import type { Requester, ServerReply } from "../api/socketClient";
import { formatDay } from "@/ui/format";

/** Something the agent found that makes a server less safe */
export interface Finding {
    id: number;
    kind: string;
    subject: string;
    severity: string;
    state: "open" | "accepted";
    data: Record<string, unknown>;
    firstSeen: string;
}

export async function listFindings(request: Requester, serverId: number): Promise<Finding[]> {
    return (await request<ServerReply & { findings: Finding[] }>("getServerFindings", serverId)).findings;
}

export async function setFinding(request: Requester, serverId: number, findingId: number, action: "accept" | "reopen"): Promise<void> {
    await request("setServerFinding", serverId, findingId, action);
}

const FIXES: Record<string, string> = {
    reboot: "An installed update only takes effect after a restart. Plan one in a quiet hour.",
    updates: "Install the updates, or turn on automatic security updates.",
    port: "Close it in the firewall or bind the service to 127.0.0.1. Accept it when it is meant to be public.",
    guessed: "Check who this was. If you do not know, end the session, change the password and look at what ran since.",
    password: "Use a key and turn off password sign-in for SSH, so a guessed password is of no use.",
    attempts: "Turn off password sign-in for SSH, or limit port 22 to the addresses you use.",
    support: "Move to a version that still gets fixes.",
};

export const findingFix = (kind: string): string => FIXES[kind] ?? "";

export function findingTitle({ kind, subject, data }: Pick<Finding, "kind" | "subject" | "data">): string {
    switch (kind) {
        case "reboot":
            return "The server needs a reboot";
        case "updates":
            return `${data.security} security updates waiting, ${data.all} updates in all`;
        case "port":
            return data.service ? `${data.service} is open to the internet on port ${subject}` : `Port ${subject} is open to the internet`;
        case "guessed":
            return `Possible break-in: ${data.user} signed in from ${data.ip} after ${data.failures} failed tries`;
        case "password":
            return `${subject} signed in over SSH with a password`;
        case "attempts":
            return `${data.failed} failed SSH sign-ins in the last 24 hours`;
        case "support":
            if (!data.end) {
                return `${subject} no longer gets security fixes`;
            }
            return data.ended
                ? `${subject} no longer gets security fixes since ${formatDay(String(data.end))}`
                : `${subject} gets its last security fixes on ${formatDay(String(data.end))}`;
        default:
            // A kind from a newer server
            return subject || kind;
    }
}
