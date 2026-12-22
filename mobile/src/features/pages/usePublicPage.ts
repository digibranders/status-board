import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { createPublicPageClient, type PublicPageClient } from "@/core/pages/publicClient";
import type { PublicHeartbeats, PublicPage } from "@/core/pages/types";

interface Loaded {
    slug: string;
    page: PublicPage;
    beats: PublicHeartbeats;
    updatedAt: number;
}

async function fetchLoaded(client: PublicPageClient, slug: string): Promise<Loaded> {
    const [page, beats] = await Promise.all([client.getPage(slug), client.getHeartbeats(slug)]);
    return { slug, page, beats, updatedAt: Date.now() };
}

/** Loads one status page from the public routes and reloads it on demand. A failed reload keeps the data on screen. */
export function usePublicPage(slug: string, refreshKey = 0) {
    const serverUrl = useApp((s) => s.session?.serverUrl ?? "");
    const token = useApp((s) => s.session?.token);
    const client = useMemo(() => createPublicPageClient(serverUrl, fetch, token), [serverUrl, token]);
    const [loaded, setLoaded] = useState<Loaded | null>(null);
    const [failure, setFailure] = useState<{ slug: string; message: string } | null>(null);
    const [refreshing, setRefreshing] = useState(false);

    useEffect(() => {
        let cancelled = false;
        fetchLoaded(client, slug)
            .then((result) => {
                if (!cancelled) {
                    setLoaded(result);
                    setFailure(null);
                }
            })
            .catch((error: unknown) => {
                if (!cancelled) {
                    setFailure({ slug, message: messageOf(error) });
                }
            });
        return () => {
            cancelled = true;
        };
    }, [client, slug, refreshKey]);

    const reload = useCallback(async () => {
        setRefreshing(true);
        try {
            setLoaded(await fetchLoaded(client, slug));
            setFailure(null);
        } catch (error) {
            setFailure({ slug, message: messageOf(error) });
        } finally {
            setRefreshing(false);
        }
    }, [client, slug]);

    // Data of another slug is never shown
    const current = loaded?.slug === slug ? loaded : null;
    const error = failure?.slug === slug ? failure.message : null;

    return {
        page: current?.page ?? null,
        beats: current?.beats ?? null,
        loading: current === null && error === null,
        refreshing,
        error,
        updatedAt: current?.updatedAt ?? null,
        reload,
    };
}
