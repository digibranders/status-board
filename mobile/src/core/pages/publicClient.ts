import { ApiError } from "../api/socketClient";
import type { PublicHeartbeats, PublicPage } from "./types";

const UNREACHABLE = "Can't reach the server. Check the address and your connection.";

/**
 * Client for the two public status page routes. They need no login, but the token opens pages behind a password. The server caches them, so every request asks to
 * bypass the cache and the screen always shows the current state.
 */
export function createPublicPageClient(serverUrl: string, fetchImpl: typeof fetch = fetch, token?: string) {
    const headers = { "x-apicache-bypass": "1", ...(token ? { Authorization: `Bearer ${token}` } : {}) };

    async function get<T>(path: string): Promise<T> {
        let response: Response;
        try {
            response = await fetchImpl(`${serverUrl}/api/status-page/${path}`, { headers });
        } catch {
            throw new ApiError(UNREACHABLE, "network");
        }

        let data: Record<string, unknown> = {};
        try {
            data = (await response.json()) as Record<string, unknown>;
        } catch {
            // A body that is not JSON is handled by the status check below
        }

        if (response.status === 404) {
            throw new ApiError("This status page was not found", "server");
        }
        if (!response.ok) {
            throw new ApiError(typeof data.msg === "string" ? data.msg : `The request failed (${response.status})`, "server");
        }
        return data as T;
    }

    return {
        getPage(slug: string): Promise<PublicPage> {
            return get<PublicPage>(encodeURIComponent(slug));
        },
        getHeartbeats(slug: string): Promise<PublicHeartbeats> {
            return get<PublicHeartbeats>(`heartbeat/${encodeURIComponent(slug)}`);
        },
    };
}

export type PublicPageClient = ReturnType<typeof createPublicPageClient>;
