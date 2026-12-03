const PRIVATE_HOST =
    /^(localhost|127(\.\d{1,3}){3}|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|[^.]+\.local|\[::1\])$/i;

/**
 * Turn what the user typed into the base address of their server.
 * Servers on the internet must use https. Plain http is accepted only for localhost, private network addresses and
 * `.local` names, because the session token would otherwise travel unencrypted.
 * @throws Error with a message that can be shown to the user
 */
export function normalizeServerUrl(input: string): string {
    const text = input.trim();
    if (text === "") {
        throw new Error("Enter your server address");
    }

    const explicit = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text);
    const scheme = explicit?.[1]?.toLowerCase() ?? null;
    if (scheme !== null && scheme !== "http" && scheme !== "https") {
        throw new Error("Enter an address that starts with https://");
    }

    const match = /^(?:https?:\/\/)?([^/?#\s]+)(\/[^?#]*)?/i.exec(text);
    if (!match?.[1]) {
        throw new Error("Enter your server address");
    }

    const host = match[1].toLowerCase();
    const path = (match[2] ?? "").replace(/\/+$/, "");
    const hostname = host.replace(/:\d+$/, "");
    const isPrivate = PRIVATE_HOST.test(hostname);

    const chosen = scheme ?? (isPrivate ? "http" : "https");
    if (chosen === "http" && !isPrivate) {
        throw new Error("Use https:// for a server on the internet");
    }
    return `${chosen}://${host}${path}`;
}
