import type { Channel } from "@/core/store/channels";
import type { Monitor } from "@/core/store/monitorState";
import { monitorDetails } from "./details";

const channels: Channel[] = [
    { id: 1, name: "On-call phone", type: "MobilePush", isDefault: true, config: {} },
    { id: 2, name: "Ops email", type: "smtp", isDefault: false, config: {} },
    { id: 3, name: "Team Teams", type: "teams", isDefault: false, config: {} },
];

function monitor(overrides: Partial<Monitor>): Monitor {
    return { id: 7, name: "Payments API", type: "http", active: true, severity: "critical", interval: 60, ...overrides };
}

describe("monitorDetails()", () => {
    it("lists type, address, severity and alerts for a website in that order", () => {
        const rows = monitorDetails(
            monitor({ url: "https://api.payments.example.org/health", notificationIDList: { "1": true } }),
            channels,
        );
        expect(rows).toEqual([
            { label: "Type", value: "Website" },
            { label: "Address", value: "https://api.payments.example.org/health" },
            { label: "Severity", value: "Critical" },
            { label: "Alerts through", value: "On-call phone" },
        ]);
    });

    it("shows a port monitor address as hostname:port", () => {
        const rows = monitorDetails(monitor({ type: "port", hostname: "db-primary.internal", port: 5432 }), channels);
        expect(rows[0]).toEqual({ label: "Type", value: "Port" });
        expect(rows[1]).toEqual({ label: "Address", value: "db-primary.internal:5432" });
    });

    it("shows a ping monitor address as the hostname alone", () => {
        const rows = monitorDetails(monitor({ type: "ping", hostname: "10.0.4.12" }), channels);
        expect(rows[1]).toEqual({ label: "Address", value: "10.0.4.12" });
    });

    it("shows a dash when the monitor has no address", () => {
        const rows = monitorDetails(monitor({ type: "push" }), channels);
        expect(rows[0]).toEqual({ label: "Type", value: "Heartbeat" });
        expect(rows[1]).toEqual({ label: "Address", value: "-" });
    });

    it("names server-agent and server-project monitor types", () => {
        expect(monitorDetails(monitor({ type: "server-agent" }), channels)[0]).toEqual({ label: "Type", value: "Server agent" });
        expect(monitorDetails(monitor({ type: "server-project" }), channels)[0]).toEqual({ label: "Type", value: "Server project" });
    });

    it("falls back to the raw type for a type the app does not name", () => {
        expect(monitorDetails(monitor({ type: "dns" }), channels)[0]).toEqual({ label: "Type", value: "dns" });
    });

    it("words each severity", () => {
        const value = (severity: Monitor["severity"]) => monitorDetails(monitor({ severity }), channels)[2]?.value;
        expect(value("critical")).toBe("Critical");
        expect(value("normal")).toBe("Normal");
        expect(value("low")).toBe("Low");
    });

    it("joins the names of the attached channels with a comma and a space", () => {
        const rows = monitorDetails(monitor({ notificationIDList: { "1": true, "2": true, "3": false } }), channels);
        expect(rows[3]).toEqual({ label: "Alerts through", value: "On-call phone, Ops email" });
    });

    it("shows None when no channel is attached or the list is missing", () => {
        expect(monitorDetails(monitor({ notificationIDList: { "1": false } }), channels)[3]?.value).toBe("None");
        expect(monitorDetails(monitor({}), channels)[3]?.value).toBe("None");
    });

    it("ignores an attached channel id that no longer exists", () => {
        const rows = monitorDetails(monitor({ notificationIDList: { "2": true, "99": true } }), channels);
        expect(rows[3]?.value).toBe("Ops email");
        expect(monitorDetails(monitor({ notificationIDList: { "99": true } }), channels)[3]?.value).toBe("None");
    });
});
