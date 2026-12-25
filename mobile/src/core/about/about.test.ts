import { aboutFacts, aboutState, parseServerInfo, runningFor } from "./about";

const full = {
    version: "3.0.0-beta.0",
    startedAt: 1_798_000_000,
    dbType: "sqlite",
    isContainer: true,
    runtime: { platform: "linux", arch: "x64" },
    serverTimezone: "Asia/Kolkata",
    latestVersion: "9.9.9",
};

describe("parseServerInfo()", () => {
    it("keeps the fields the About screen shows", () => {
        expect(parseServerInfo(full)).toEqual({
            version: "3.0.0-beta.0",
            startedAt: 1_798_000_000,
            database: "SQLite",
            runsOn: "linux x64",
            container: true,
            timezone: "Asia/Kolkata",
        });
    });

    it("ignores the message sent before sign-in, which hides the version", () => {
        expect(parseServerInfo({ serverTimezone: "Asia/Kolkata" })).toBeNull();
        expect(parseServerInfo(null)).toBeNull();
        expect(parseServerInfo("3.0.0")).toBeNull();
    });

    it("leaves out what an older server does not send", () => {
        expect(parseServerInfo({ version: "2.9.0" })).toEqual({ version: "2.9.0", startedAt: null, database: null, runsOn: null, container: null, timezone: null });
    });

    it("shows a database it has no name for as the server wrote it", () => {
        expect(parseServerInfo({ ...full, dbType: "embedded-mariadb" })?.database).toBe("MariaDB");
        expect(parseServerInfo({ ...full, dbType: "postgres" })?.database).toBe("postgres");
    });
});

describe("runningFor()", () => {
    const info = parseServerInfo(full);

    it("counts from the start of the server", () => {
        expect(runningFor(info, (1_798_000_000 + 2 * 86400 + 4 * 3600) * 1000)).toBe("2d 4h");
    });

    it("never counts below zero when the phone's clock is behind", () => {
        expect(runningFor(info, (1_798_000_000 - 90) * 1000)).toBe("0s");
    });

    it("is a dash when the start is not known", () => {
        expect(runningFor(null, 0)).toBe("-");
        expect(runningFor(parseServerInfo({ version: "2.9.0" }), 0)).toBe("-");
    });
});

describe("aboutFacts()", () => {
    it("lists the versions and what the server runs on", () => {
        expect(aboutFacts(parseServerInfo(full), "0.1.8")).toEqual([
            { label: "App version", value: "0.1.8" },
            { label: "Server version", value: "3.0.0-beta.0" },
            { label: "Database", value: "SQLite" },
            { label: "Runs on", value: "linux x64" },
            { label: "In a container", value: "Yes" },
            { label: "Server timezone", value: "Asia/Kolkata" },
        ]);
    });

    it("shows a dash for what is not known, not No or zero", () => {
        expect(aboutFacts(null, "").map((fact) => fact.value)).toEqual(["-", "-", "-", "-", "-", "-"]);
    });
});

describe("aboutState()", () => {
    const host = "statusboard.example.com";

    it("says the app and server are fine", () => {
        expect(aboutState({ connection: "live", host, newVersion: null })).toEqual({ tone: "up", text: `Connected to ${host}` });
    });

    it("points to a newer app", () => {
        expect(aboutState({ connection: "live", host, newVersion: "0.1.9" })).toEqual({ tone: "warn", text: "Version 0.1.9 of the app is ready. Update it in Settings." });
    });

    it("puts a lost connection first, because the numbers below may be old", () => {
        expect(aboutState({ connection: "reconnecting", host, newVersion: "0.1.9" })).toEqual({ tone: "warn", text: `Not connected to ${host}. The details below may be old.` });
        expect(aboutState({ connection: "offline", host, newVersion: null }).tone).toBe("warn");
    });
});
