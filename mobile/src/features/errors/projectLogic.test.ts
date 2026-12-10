import type { ErrorProject } from "@/core/errors/types";
import {
    channelWarning,
    formFromProject,
    hasReceivedEvent,
    monitorChoices,
    newProjectForm,
    nameProblem,
    NAME_MAX,
    projectLinks,
    recentErrorsFilter,
    suggestName,
    toProjectInput,
    type ProjectForm,
} from "./projectLogic";

const project: ErrorProject = {
    id: 7,
    name: "Storefront web",
    slug: "storefront-web",
    publicKey: "3f9c2a7be1d84c0f9a6b5d2e7c1a4f80",
    hasToken: false,
    monitorId: 12,
    notificationIds: [3, 5],
    platform: "nextjs",
    alertMode: "new",
    unresolved: 2,
    events: 41,
    lastSeen: "2026-12-10 08:02:11",
    trend: [],
};

const form: ProjectForm = { name: "  Storefront web  ", platform: "nextjs", monitorId: 0, alertMode: "new", notificationIds: [3] };

describe("suggestName", () => {
    it("names the project after the platform while the name is still the last suggestion", () => {
        expect(suggestName({ name: "", suggested: "" }, "Next.js")).toEqual({ name: "Next.js", suggested: "Next.js" });
        expect(suggestName({ name: "Next.js", suggested: "Next.js" }, "React")).toEqual({ name: "React", suggested: "React" });
    });

    it("keeps a name the user typed when the platform changes", () => {
        const typed = { name: "Storefront web", suggested: "Next.js" };
        expect(suggestName(typed, "React")).toBe(typed);
    });
});

describe("nameProblem", () => {
    it("asks for a name when it is blank after trimming", () => {
        expect(nameProblem("   ")).toBe("Enter a name");
    });

    it("accepts a name up to the server limit, counted after trimming", () => {
        expect(nameProblem(`  ${"a".repeat(NAME_MAX)}  `)).toBeNull();
        expect(nameProblem("a".repeat(NAME_MAX + 1))).toBe(`A name can have at most ${NAME_MAX} characters`);
    });
});

describe("toProjectInput", () => {
    it("trims the name and sends no monitor when none is chosen", () => {
        expect(toProjectInput(form)).toEqual({ name: "Storefront web", platform: "nextjs", monitorId: null, alertMode: "new", notificationIds: [3] });
    });

    it("sends the linked monitor and falls back to the other platform for a project without one", () => {
        expect(toProjectInput({ ...form, monitorId: 12, platform: "" })).toMatchObject({ monitorId: 12, platform: "other" });
    });
});

describe("formFromProject and newProjectForm", () => {
    it("copies the saved project into the form, with a copy of the channel list", () => {
        const copied = formFromProject(project);
        expect(copied).toEqual({ name: "Storefront web", platform: "nextjs", monitorId: 12, alertMode: "new", notificationIds: [3, 5] });
        expect(copied.notificationIds).not.toBe(project.notificationIds);
    });

    it("starts a new project with the default channels selected and no monitor", () => {
        expect(
            newProjectForm([
                { id: 1, isDefault: true },
                { id: 2, isDefault: false },
                { id: 4, isDefault: true },
            ])
        ).toEqual({ name: "", platform: "", monitorId: 0, alertMode: "new", notificationIds: [1, 4] });
    });
});

describe("channelWarning", () => {
    it("warns when alerts are on and no channel is chosen", () => {
        expect(channelWarning({ alertMode: "new", notificationIds: [] })).toBe("No channel is selected, so no alert is sent.");
    });

    it("stays quiet when a channel is chosen or alerts are off", () => {
        expect(channelWarning({ alertMode: "new", notificationIds: [3] })).toBeNull();
        expect(channelWarning({ alertMode: "off", notificationIds: [] })).toBeNull();
    });
});

describe("projectLinks", () => {
    it("builds the DSN from the signed-in server address", () => {
        expect(projectLinks("https://status.kestrel.example", project)).toEqual({
            dsn: "https://3f9c2a7be1d84c0f9a6b5d2e7c1a4f80@status.kestrel.example/7",
            baseUrl: "https://status.kestrel.example",
            slug: "storefront-web",
        });
    });

    it("keeps a path prefix of the server and drops trailing slashes from the base address", () => {
        expect(projectLinks("https://example.com/status-board/", project)).toMatchObject({
            dsn: "https://3f9c2a7be1d84c0f9a6b5d2e7c1a4f80@example.com/status-board/7",
            baseUrl: "https://example.com/status-board",
        });
    });

    it("returns null for an address that cannot receive events, so the screen can say so without throwing", () => {
        expect(projectLinks("ftp://status.kestrel.example", project)).toBeNull();
    });
});

describe("hasReceivedEvent", () => {
    it("is false until the first event arrives", () => {
        expect(hasReceivedEvent({ lastSeen: null })).toBe(false);
        expect(hasReceivedEvent({ lastSeen: "2026-12-10 08:02:11" })).toBe(true);
    });
});

describe("recentErrorsFilter", () => {
    it("asks for the unresolved issues of the projects linked to the monitor, seen in the last day", () => {
        expect(recentErrorsFilter(12)).toEqual({ status: "unresolved", monitorId: 12, hours: 24, sort: "lastSeen", trend: "24h" });
    });
});

describe("monitorChoices", () => {
    it("lists the monitors by name, with only the id and name of each", () => {
        const choices = monitorChoices({
            12: { id: 12, name: "Storefront checkout", type: "http", active: true },
            3: { id: 3, name: "Payments API", type: "http", active: true },
        } as never);
        expect(choices).toEqual([
            { id: 3, name: "Payments API" },
            { id: 12, name: "Storefront checkout" },
        ]);
    });
});
