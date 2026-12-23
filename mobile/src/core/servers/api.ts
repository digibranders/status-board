import type { Requester, ServerReply } from "../api/socketClient";
import { emptyBrandConfig, normalizeBrandConfig, type BrandConfig } from "./brands";
import type {
    FleetReply,
    PreviewRulesReply,
    Rule,
    SaveAppInput,
    SaveProjectInput,
    ServerDetail,
    ServerProjectEventsReply,
    ServerProjectsReply,
    ServerSeriesReply,
    ServerStackedReply,
    ServerSuggestion,
    TimeRange,
} from "./types";

/** Every server, or only the machines that run CI jobs. */
export async function getFleet(request: Requester, kind?: "runners"): Promise<FleetReply> {
    const { servers, totals } = await request<ServerReply & FleetReply>("getFleet", ...(kind ? [{ kind }] : []));
    return { servers: servers ?? [], totals };
}

export async function getServer(request: Requester, serverId: number): Promise<ServerDetail> {
    const { server } = await request<ServerReply & { server: ServerDetail }>("getServer", serverId);
    return server;
}

export async function getServerSeries(
    request: Requester,
    serverId: number,
    options: { scope: number; range: TimeRange }
): Promise<ServerSeriesReply> {
    const { resolution, points } = await request<ServerReply & ServerSeriesReply>("getServerSeries", serverId, options);
    return { resolution, points: points ?? [] };
}

export async function getServerStacked(
    request: Requester,
    serverId: number,
    options: { range: TimeRange; metric: "cpu" | "mem"; by?: "project" | "app"; projectId?: number }
): Promise<ServerStackedReply> {
    const { resolution, series, host, capacity } = await request<ServerReply & ServerStackedReply>("getServerStacked", serverId, options);
    return { resolution, series: series ?? [], host: host ?? [], capacity: capacity ?? null };
}

export async function getServerProjects(request: Requester, serverId: number): Promise<ServerProjectsReply> {
    const { ok: _ok, msg: _msg, ...rest } = await request<ServerReply & ServerProjectsReply>("getServerProjects", serverId);
    return rest;
}

export async function getServerProjectEvents(request: Requester, serverId: number, projectId: number): Promise<ServerProjectEventsReply> {
    const { ok: _ok, msg: _msg, ...rest } = await request<ServerReply & ServerProjectEventsReply>("getServerProjectEvents", serverId, projectId);
    return rest;
}

export async function suggestServerProjects(request: Requester, serverId: number): Promise<ServerSuggestion[]> {
    const { suggestions } = await request<ServerReply & { suggestions: ServerSuggestion[] }>("suggestServerProjects", serverId);
    return suggestions ?? [];
}

export async function previewServerRules(request: Requester, serverId: number, rules: Rule[]): Promise<PreviewRulesReply> {
    const { count, names } = await request<ServerReply & PreviewRulesReply>("previewServerRules", serverId, rules);
    return { count: count ?? 0, names: names ?? [] };
}

/** With `runner` the machine also gets the settings of a GitHub Actions runner. */
export async function addServer(request: Requester, name: string, runner = false): Promise<{ server: { id: number; name: string }; token: string }> {
    const { server, token } = await request<ServerReply & { server: { id: number; name: string }; token: string }>("addServer", runner ? { name, runner } : { name });
    return { server, token };
}

export async function renameServer(request: Requester, serverId: number, name: string): Promise<void> {
    await request("renameServer", serverId, name);
}

export async function rotateServerToken(request: Requester, serverId: number): Promise<string> {
    const { token } = await request<ServerReply & { token: string }>("rotateServerToken", serverId);
    if (typeof token !== "string" || token === "") {
        throw new Error("The server did not return a token");
    }
    return token;
}

export async function deleteServer(request: Requester, serverId: number): Promise<void> {
    await request("deleteServer", serverId);
}

export async function saveServerProject(request: Requester, serverId: number, input: SaveProjectInput): Promise<number> {
    const { project } = await request<ServerReply & { project: { id: number } }>("saveServerProject", serverId, input);
    return project.id;
}

export async function deleteServerProject(request: Requester, serverId: number, projectId: number): Promise<void> {
    await request("deleteServerProject", serverId, projectId);
}

export async function reorderServerProjects(request: Requester, serverId: number, ids: number[]): Promise<void> {
    await request("reorderServerProjects", serverId, ids);
}

export async function retireServerWorkload(request: Requester, serverId: number, key: string): Promise<void> {
    await request("retireServerWorkload", serverId, key);
}

export async function saveServerApp(request: Requester, serverId: number, projectId: number, input: SaveAppInput): Promise<number> {
    const { app } = await request<ServerReply & { app: { id: number } }>("saveServerApp", serverId, projectId, input);
    return app.id;
}

export async function deleteServerApp(request: Requester, serverId: number, projectId: number, appId: number): Promise<void> {
    await request("deleteServerApp", serverId, projectId, appId);
}

export async function reorderServerApps(request: Requester, serverId: number, projectId: number, ids: number[]): Promise<void> {
    await request("reorderServerApps", serverId, projectId, ids);
}

export async function getProjectBrands(request: Requester): Promise<BrandConfig> {
    try {
        const { config } = await request<ServerReply & { config?: unknown }>("getProjectBrands");
        return normalizeBrandConfig(config);
    } catch {
        return emptyBrandConfig();
    }
}

export async function setProjectBrands(request: Requester, next: BrandConfig): Promise<BrandConfig> {
    const { config } = await request<ServerReply & { config?: unknown }>("setProjectBrands", next);
    return config ? normalizeBrandConfig(config) : normalizeBrandConfig(next);
}
