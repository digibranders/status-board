import { buildBrands, buildServices, UNGROUPED_ID } from "./brands";
import type { UnifiedProject } from "./projects";

function makeItem(overrides: Partial<UnifiedProject> & Pick<UnifiedProject, "key" | "kind" | "id" | "name">): UnifiedProject {
    return {
        status: "up",
        reason: "",
        serverId: null,
        serverName: "",
        linkedServerIds: [],
        ...overrides,
    };
}

describe("brands grouping", () => {
    it("groups related services by shared first word or monitor domain and separates singletons", () => {
        const items: UnifiedProject[] = [
            makeItem({ key: "server:1:10", kind: "server", id: 10, name: "OyeChats API", serverId: 1, serverName: "prod-1", cpu: 0.4 }),
            makeItem({ key: "errors:2", kind: "errors", id: 2, name: "OyeChats Web", unresolved: 3, status: "degraded" }),
            makeItem({
                key: "uptime:5",
                kind: "uptime",
                id: 5,
                name: "API Health",
                url: "https://api.oyechats.com/health",
                status: "down",
            }),
            makeItem({ key: "uptime:9", kind: "uptime", id: 9, name: "Standalone Blog" }),
        ];

        const result = buildBrands(items, null);
        expect(result.brands).toHaveLength(1);
        expect(result.brands[0]?.name).toBe("OyeChats");
        expect(result.brands[0]?.id).toBe("oyechats");
        expect(result.brands[0]?.items).toHaveLength(3);
        expect(result.brands[0]?.status).toBe("down");
        expect(result.brands[0]?.unresolved).toBe(3);

        expect(result.ungrouped?.id).toBe(UNGROUPED_ID);
        expect(result.ungrouped?.items).toHaveLength(1);
        expect(result.ungrouped?.items[0]?.name).toBe("Standalone Blog");
    });

    it("respects explicit assignments and empty string exclusions", () => {
        const items: UnifiedProject[] = [
            makeItem({ key: "uptime:1", kind: "uptime", id: 1, name: "Checkout" }),
            makeItem({ key: "errors:1", kind: "errors", id: 1, name: "Billing Worker" }),
            makeItem({ key: "uptime:2", kind: "uptime", id: 2, name: "Alpha Site" }),
            makeItem({ key: "errors:2", kind: "errors", id: 2, name: "Alpha API" }),
        ];

        const result = buildBrands(items, {
            assignments: {
                "uptime:1": "Storefront",
                "errors:1": "Storefront",
                "uptime:2": "",
            },
            aliases: {},
        });

        expect(result.brands.map((b) => b.name)).toEqual(["Storefront"]);
        expect(result.ungrouped?.items.map((i) => i.key)).toEqual(["errors:2", "uptime:2"]);
    });

    it("merges services inside a brand that share a sub-name", () => {
        const items: UnifiedProject[] = [
            makeItem({ key: "server:1:1", kind: "server", id: 1, name: "Acme API", serverId: 1, serverName: "eu-1" }),
            makeItem({ key: "errors:1", kind: "errors", id: 1, name: "Acme API", unresolved: 2, status: "degraded" }),
            makeItem({ key: "uptime:1", kind: "uptime", id: 1, name: "Acme API" }),
            makeItem({ key: "uptime:2", kind: "uptime", id: 2, name: "Acme Docs" }),
        ];

        const { brands } = buildBrands(items, null);
        const rows = buildServices(brands[0]);
        expect(rows).toHaveLength(2);
        const api = rows.find((r) => r.name === "API");
        expect(api?.server?.id).toBe(1);
        expect(api?.errors?.unresolved).toBe(2);
        expect(api?.uptime?.id).toBe(1);
        expect(api?.status).toBe("degraded");
    });
});
