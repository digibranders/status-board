const DEFAULT_ICON_HOST = "cdn.oyechats.com";
const DEFAULT_ICON_PATH_PREFIX = "/status-board/icons/";
const MAX_ICON_URL_LEN = 500;
const ALLOWED_EXTENSIONS = [".png", ".webp", ".jpg", ".jpeg", ".svg"];

/**
 * Normalize the configured icon path prefix so it starts and ends with a slash.
 * @param {unknown} rawPrefix Raw env value
 * @returns {string} Normalized path prefix
 */
function normalizePathPrefix(rawPrefix) {
    const trimmed = typeof rawPrefix === "string" ? rawPrefix.trim() : "";
    if (!trimmed) {
        return DEFAULT_ICON_PATH_PREFIX;
    }
    const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
    return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

/**
 * Resolve allowed icon CDN configuration from environment variables.
 * @param {Record<string, string|undefined>} env Environment dictionary
 * @returns {{hosts: string[], pathPrefix: string, baseUrl: string}} Icon URL configuration
 */
function iconConfig(env = process.env) {
    const rawHosts = typeof env?.SB_ICON_HOSTS === "string" ? env.SB_ICON_HOSTS : "";
    const parsedHosts = rawHosts
        .split(",")
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean);
    const hosts = parsedHosts.length > 0 ? parsedHosts : [DEFAULT_ICON_HOST];
    const pathPrefix = normalizePathPrefix(env?.SB_ICON_PATH_PREFIX);
    return {
        hosts,
        pathPrefix,
        baseUrl: `https://${hosts[0]}${pathPrefix}`,
    };
}

/**
 * Validate and normalize an optional project icon URL against the CDN allowlist.
 * Returns null for empty string, null, or undefined.
 * @param {unknown} value Candidate icon URL
 * @param {{hosts: string[], pathPrefix: string, baseUrl: string}} config Allowed host and path prefix
 * @returns {?string} Normalized HTTPS icon URL or null
 * @throws {Error} When a non-empty value violates scheme, host, prefix, traversal, or extension rules
 */
function validateIconUrl(value, config = iconConfig()) {
    if (value === null || value === undefined) {
        return null;
    }
    if (typeof value !== "string") {
        throw new Error("Icon URL is not allowed");
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return null;
    }
    if (trimmed.length > MAX_ICON_URL_LEN) {
        throw new Error("Icon URL is not allowed");
    }

    // Reject explicit port, empty/present query or fragment, and authority userinfo before URL normalization hides them
    if (trimmed.includes("?") || trimmed.includes("#")) {
        throw new Error("Icon URL is not allowed");
    }
    if (/^https:\/\/[^/]*@/i.test(trimmed) || /^https:\/\/[^/]+:\d+/i.test(trimmed)) {
        throw new Error("Icon URL is not allowed");
    }

    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        throw new Error("Icon URL is not allowed");
    }

    if (parsed.protocol !== "https:") {
        throw new Error("Icon URL is not allowed");
    }
    if (parsed.username !== "" || parsed.password !== "" || parsed.port !== "" || parsed.search !== "" || parsed.hash !== "") {
        throw new Error("Icon URL is not allowed");
    }

    const host = parsed.hostname.toLowerCase();
    if (!config.hosts.includes(host)) {
        throw new Error("Icon URL is not allowed");
    }

    let decodedPath;
    try {
        decodedPath = decodeURIComponent(parsed.pathname);
    } catch {
        throw new Error("Icon URL is not allowed");
    }

    if (decodedPath.includes("..") || decodedPath.includes("\\") || decodedPath.includes("\0")) {
        throw new Error("Icon URL is not allowed");
    }
    if (!decodedPath.startsWith(config.pathPrefix) || !parsed.pathname.startsWith(config.pathPrefix)) {
        throw new Error("Icon URL is not allowed");
    }

    const fileName = decodedPath.slice(config.pathPrefix.length);
    const lowerFile = fileName.toLowerCase();
    const matchedExt = ALLOWED_EXTENSIONS.find((ext) => lowerFile.endsWith(ext));
    if (!matchedExt || fileName.length <= matchedExt.length) {
        throw new Error("Icon URL is not allowed");
    }

    const normalized = `https://${host}${parsed.pathname}`;
    if (normalized.length > MAX_ICON_URL_LEN) {
        throw new Error("Icon URL is not allowed");
    }
    return normalized;
}

module.exports = {
    iconConfig,
    validateIconUrl,
};
