type FetchLike = typeof fetch;

/**
 * Check that an address is a Status Board server before asking for a password, by reading its public entry page.
 * @throws Error with a message that can be shown to the user
 */
export async function probeServer(serverUrl: string, fetchImpl: FetchLike = fetch, timeoutMs = 8000): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let body: unknown;
    let ok = false;
    try {
        const response = await fetchImpl(`${serverUrl}/api/entry-page`, { signal: controller.signal });
        ok = response.ok;
        body = ok ? await response.json() : null;
    } catch {
        throw new Error("Can't reach that address. Check it and your connection.");
    } finally {
        clearTimeout(timer);
    }

    if (!ok || typeof body !== "object" || body === null || !("type" in body)) {
        throw new Error("That address did not answer like a Status Board server.");
    }
}
