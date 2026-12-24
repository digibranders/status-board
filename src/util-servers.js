/*
 * Pure formatting and color helpers shared by the Servers UI pages and charts.
 */

const BYTE_UNITS = [ "B", "KB", "MB", "GB", "TB", "PB" ];
const SERIES_COUNT = 8;

/**
 * Format a byte count into a short binary unit string (for example "1.5 GB").
 * @param {number} bytes Byte count
 * @returns {string} Formatted byte string
 */
export function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return "0 B";
    }
    let value = bytes;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
        value /= 1024;
        unitIndex++;
    }
    if (unitIndex === 0) {
        return `${Math.round(value)} B`;
    }
    return `${value.toFixed(1)} ${BYTE_UNITS[unitIndex]}`;
}

/**
 * Format a byte-per-second rate into a short readable string (for example "1.2 MB/s").
 * @param {number} bps Bytes per second
 * @returns {string} Formatted rate string
 */
export function formatRate(bps) {
    return `${formatBytes(bps)}/s`;
}

/**
 * Format a percentage with one decimal below 10 and whole numbers from 10 up.
 * @param {number} value Percentage value (0 to 100)
 * @returns {string} Formatted percentage string
 */
export function formatPercent(value) {
    if (!Number.isFinite(value) || value < 0) {
        return "0.0%";
    }
    if (value < 10) {
        return `${value.toFixed(1)}%`;
    }
    return `${Math.round(value)}%`;
}

/**
 * Format a share percentage with one decimal, "<0.1%" for tiny non-zero values,
 * "0%" for zero, "100%" for 100, and "-" for missing or invalid values.
 * @param {number|null|undefined} value Percentage value
 * @returns {string} Formatted percentage string
 */
export function formatPct(value) {
    if (!Number.isFinite(value) || value < 0) {
        return "-";
    }
    if (value === 0) {
        return "0%";
    }
    if (value < 0.1) {
        return "<0.1%";
    }
    const rounded = Math.round(value * 10) / 10;
    if (rounded === 100) {
        return "100%";
    }
    return `${rounded.toFixed(1)}%`;
}

/**
 * Return a CSS bar width percentage clamped between 0 and 100.
 * Returns 0 for null, undefined, or non-finite values.
 * @param {number|null|undefined} value Percentage value
 * @returns {number} Width percentage from 0 to 100
 */
export function pctBarWidth(value) {
    if (!Number.isFinite(value) || value <= 0) {
        return 0;
    }
    return Math.min(100, value);
}

/**
 * Format a duration in seconds into at most two compact units (for example "1d 2h").
 * @param {number} seconds Duration in seconds
 * @returns {string} Formatted duration string
 */
export function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) {
        return "0s";
    }
    const total = Math.floor(seconds);
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;

    if (days > 0) {
        return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
    }
    if (hours > 0) {
        return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
    }
    if (minutes > 0) {
        return `${minutes}m`;
    }
    return `${secs}s`;
}

/**
 * Convert CPU millicores into a percentage of total host CPUs.
 * @param {number} millicores CPU usage in millicores
 * @param {number} cpuCount Number of host CPUs
 * @returns {number} CPU percentage (0 or greater)
 */
export function cpuPercent(millicores, cpuCount) {
    if (!Number.isFinite(millicores) || !Number.isFinite(cpuCount) || cpuCount <= 0) {
        return 0;
    }
    return Math.max(0, millicores / (cpuCount * 10));
}

/**
 * Return the CSS variable for a categorical chart series color.
 * Index wraps across 8 series colors; -1 returns the muted color used for "Other".
 * @param {number} index Zero-based series index, or -1 for Other
 * @returns {string} CSS variable expression
 */
export function seriesColor(index) {
    if (index === -1) {
        return "var(--text-tertiary)";
    }
    const slot = ((Math.trunc(index) % SERIES_COUNT) + SERIES_COUNT) % SERIES_COUNT;
    return `var(--series-${slot + 1})`;
}

/**
 * Convert named time series into Chart.js stacked area chart data.
 * Dataset order matches the input order so the first series sits at the bottom of the stack.
 * Missing timestamps in a series become null.
 * @param {Array<{name: string, color: string, points: Array<{ts: number, value: number|null}>}>} series Input series list
 * @returns {{labels: number[], datasets: Array<object>}} Chart.js data object
 */
export function toChartData(series) {
    if (!Array.isArray(series) || series.length === 0) {
        return {
            labels: [],
            datasets: [],
        };
    }

    const labelSet = new Set();
    const seriesMaps = series.map((entry) => {
        const byTs = new Map();
        const pts = Array.isArray(entry?.points) ? entry.points : [];
        for (const point of pts) {
            if (point && Number.isFinite(point.ts)) {
                labelSet.add(point.ts);
                const val = Number.isFinite(point.value) ? point.value : null;
                byTs.set(point.ts, val);
            }
        }
        return byTs;
    });

    const labels = Array.from(labelSet).sort((a, b) => a - b);

    const datasets = series.map((entry, index) => {
        const byTs = seriesMaps[index];
        return {
            label: entry?.name ?? "",
            data: labels.map((ts) => (byTs.has(ts) ? byTs.get(ts) : null)),
            borderColor: entry?.color ?? "var(--series-1)",
            backgroundColor: entry?.color ?? "var(--series-1)",
            fill: index === 0 ? "origin" : "-1",
            stack: "usage",
            tension: 0.25,
            borderWidth: 1.5,
            pointRadius: 0,
            pointHoverRadius: 4,
        };
    });

    return {
        labels,
        datasets,
    };
}

/**
 * Compute minimum, maximum, and latest numeric values from a list of timed points.
 * Latest is taken from the valid point with the highest timestamp.
 * @param {Array<{ts: number, value: number|null}>} points Timed data points
 * @returns {{min: number, max: number, latest: number}|null} Summary numbers, or null when empty
 */
export function summarise(points) {
    if (!Array.isArray(points) || points.length === 0) {
        return null;
    }

    let min = Infinity;
    let max = -Infinity;
    let latestTs = -Infinity;
    let latest = null;
    let count = 0;

    for (const point of points) {
        if (!point || !Number.isFinite(point.value)) {
            continue;
        }
        count++;
        if (point.value < min) {
            min = point.value;
        }
        if (point.value > max) {
            max = point.value;
        }
        if (Number.isFinite(point.ts) && point.ts >= latestTs) {
            latestTs = point.ts;
            latest = point.value;
        } else if (latest === null) {
            latest = point.value;
        }
    }

    if (count === 0) {
        return null;
    }

    return {
        min,
        max,
        latest,
    };
}

/**
 * Map a resource usage percentage to a visual status tone.
 * Returns "down" at 95 or above, "warn" at 80 or above, else "ok".
 * @param {number|null|undefined} percent Usage percentage (0 to 100)
 * @returns {"ok"|"warn"|"down"} Tone name
 */
export function serverTone(percent) {
    if (!Number.isFinite(percent)) {
        return "ok";
    }
    if (percent >= 95) {
        return "down";
    }
    if (percent >= 80) {
        return "warn";
    }
    return "ok";
}

/**
 * The 1-minute load as a share of the cores, for chart points. Mirrors the server's loadPercent.
 * @param {number|null|undefined} load1 1-minute load average
 * @param {number|null|undefined} cpuCount Number of host CPUs
 * @returns {number|null} Percent, not capped at 100; null when either input is missing
 */
export function loadPercent(load1, cpuCount) {
    if (!Number.isFinite(load1) || !Number.isFinite(cpuCount) || cpuCount <= 0) {
        return null;
    }
    return Math.round(Math.max(0, load1 / cpuCount) * 1000) / 10;
}

/**
 * Map a load percentage to a tone: "down" at 100 or above (work is waiting), "warn" at 70 or above.
 * @param {number|null|undefined} percent Load percentage, may pass 100
 * @returns {"ok"|"warn"|"down"} Tone name
 */
export function loadTone(percent) {
    if (!Number.isFinite(percent)) {
        return "ok";
    }
    if (percent >= 100) {
        return "down";
    }
    if (percent >= 70) {
        return "warn";
    }
    return "ok";
}

/**
 * Build the ordered attention list for the Fleet overview page.
 * Servers down come first, then projects down, then projects degraded.
 * Projects belonging to a server that is itself down are omitted.
 * @param {{servers?: Array<object>, totals?: object}|null|undefined} fleet Fleet reply from getFleet
 * @returns {Array<{type: "server"|"project", severity: "down"|"degraded", serverId: number|string, serverName: string, projectId?: number|string, projectName?: string, iconUrl?: string, reason?: string}>} Ordered attention items
 */
export function fleetAttention(fleet) {
    const servers = Array.isArray(fleet?.servers) ? fleet.servers : [];
    const serversDown = [];
    const projectsDown = [];
    const projectsDegraded = [];

    for (const server of servers) {
        if (!server) {
            continue;
        }
        if (server.status === "down") {
            const item = {
                type: "server",
                severity: "down",
                serverId: server.id,
                serverName: server.name,
            };
            if (server.reason) {
                item.reason = server.reason;
            }
            serversDown.push(item);
            continue;
        }

        const projects = Array.isArray(server.projects) ? server.projects : [];
        for (const project of projects) {
            if (!project || (project.status !== "down" && project.status !== "degraded")) {
                continue;
            }
            const item = {
                type: "project",
                severity: project.status,
                serverId: server.id,
                serverName: server.name,
                projectId: project.id,
                projectName: project.name,
            };
            if (project.reason) {
                item.reason = project.reason;
            }
            if (project.iconUrl) {
                item.iconUrl = project.iconUrl;
            }
            if (project.status === "down") {
                projectsDown.push(item);
            } else {
                projectsDegraded.push(item);
            }
        }
    }

    return [ ...serversDown, ...projectsDown, ...projectsDegraded ];
}

/**
 * Build the one-line shell command that installs the Statusboard server agent.
 * Strips trailing slashes from baseUrl and URL-encodes the token so it appears once.
 * @param {{baseUrl: string, token: string, docker?: boolean}} options Install command options
 * @returns {string} Shell command string
 */
export function installCommand({ baseUrl, token, docker = false }) {
    const base = String(baseUrl || "").replace(/\/+$/, "");
    const encodedToken = encodeURIComponent(String(token || ""));
    const env = docker ? "SB_DOCKER_SOCKET=/var/run/docker.sock " : "";
    return `curl -fsSL ${base}/agent/install.sh?token=${encodedToken} | sudo ${env}sh`;
}

/**
 * Compute a project's share of host CPU as a percentage capped at 100.
 * Returns 0 when hostCpu is zero or either input is invalid or negative.
 * @param {number} projectCpu Project CPU usage in millicores
 * @param {number} hostCpu Total host CPU usage in millicores
 * @returns {number} Share percentage between 0 and 100
 */
export function shareOfHost(projectCpu, hostCpu) {
    if (!Number.isFinite(hostCpu) || hostCpu <= 0) {
        return 0;
    }
    if (!Number.isFinite(projectCpu) || projectCpu <= 0) {
        return 0;
    }
    return Math.min(100, (projectCpu / hostCpu) * 100);
}

/**
 * Return a new array of projects sorted by share of host CPU descending, then by name.
 * The Unassigned entry is not part of the input and is rendered separately by the page.
 * @param {Array<{name?: string, cpu?: number}>|null|undefined} projects Project list
 * @param {number} hostCpu Host CPU usage in millicores
 * @returns {Array<object>} Sorted copy of the projects array
 */
export function sortProjects(projects, hostCpu) {
    if (!Array.isArray(projects)) {
        return [];
    }
    return projects.slice().sort((a, b) => {
        const shareA = shareOfHost(a?.cpu, hostCpu);
        const shareB = shareOfHost(b?.cpu, hostCpu);
        if (shareB !== shareA) {
            return shareB - shareA;
        }
        return String(a?.name || "").localeCompare(String(b?.name || ""));
    });
}

/**
 * Group reported software entries into runtimes (binary/dpkg) and container images (docker-image).
 * Entries with missing or unknown sources are omitted. Each group is sorted by name.
 * @param {Array<{name?: string, version?: string, source?: string}>|null|undefined} software Software list
 * @returns {{runtimes: Array<object>, containers: Array<object>}} Grouped software items
 */
export function groupSoftware(software) {
    const runtimes = [];
    const containers = [];
    if (!Array.isArray(software)) {
        return {
            runtimes,
            containers,
        };
    }

    for (const item of software) {
        if (!item || !item.source) {
            continue;
        }
        if (item.source === "docker-image") {
            containers.push(item);
        } else if (item.source === "binary" || item.source === "dpkg") {
            runtimes.push(item);
        }
    }

    const byName = (a, b) => String(a?.name || "").localeCompare(String(b?.name || ""));
    runtimes.sort(byName);
    containers.sort(byName);

    return {
        runtimes,
        containers,
    };
}

const RULE_PREFIXES = {
    unit: "Systemd unit matches",
    container: "Container name matches",
    compose: "Compose project is",
    user: "Linux user is",
    command: "Command matches",
};

const VALID_RULE_TYPES = Object.keys(RULE_PREFIXES);
const MAX_RULES = 20;
const SHORT_DAYS = [ "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat" ];
const SHORT_MONTHS = [ "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" ];

/**
 * Format a project matching rule into plain descriptive text.
 * Unknown rule types return the pattern unchanged.
 * @param {{type?: string, pattern?: string}|null|undefined} rule Rule object
 * @returns {string} Plain text description
 */
export function describeRule(rule) {
    if (!rule || typeof rule !== "object") {
        return "";
    }
    const pattern = rule.pattern == null ? "" : String(rule.pattern);
    const prefix = RULE_PREFIXES[rule.type];
    if (!prefix) {
        return pattern;
    }
    return `${prefix} ${pattern}`;
}

/**
 * Validate a list of project matching rules.
 * Requires a non-empty array of at most 20 valid rule objects with non-empty trimmed patterns.
 * @param {unknown} rules Candidate rules array
 * @returns {boolean} True when rules are valid
 */
export function rulesValid(rules) {
    if (!Array.isArray(rules) || rules.length === 0 || rules.length > MAX_RULES) {
        return false;
    }
    for (const rule of rules) {
        if (!rule || typeof rule !== "object") {
            return false;
        }
        if (!VALID_RULE_TYPES.includes(rule.type)) {
            return false;
        }
        if (typeof rule.pattern !== "string" || rule.pattern.trim() === "") {
            return false;
        }
    }
    return true;
}

/**
 * Convert an epoch timestamp in seconds or milliseconds to milliseconds.
 * @param {number} ts Epoch timestamp
 * @returns {number} Timestamp in milliseconds
 */
function toEpochMs(ts) {
    return Math.abs(ts) < 1e12 ? ts * 1000 : ts;
}

/**
 * Build a local YYYY-MM-DD key for day-level grouping.
 * @param {Date} date Date instance
 * @returns {string} Local calendar day key
 */
function localDayKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/**
 * Group server project events newest first under local calendar day labels.
 * Labels are "Today", "Yesterday", or short weekday/day/month (for example "Mon 14 Dec").
 * @param {Array<{ts?: number}>|null|undefined} events Event list
 * @param {number} nowMs Reference timestamp in milliseconds (defaults to Date.now())
 * @returns {Array<{label: string, events: Array<object>}>} Day-grouped events
 */
export function groupEventsByDay(events, nowMs = Date.now()) {
    if (!Array.isArray(events) || events.length === 0) {
        return [];
    }

    const nowDate = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
    const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
    const yesterdayStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate() - 1);
    const todayKey = localDayKey(todayStart);
    const yesterdayKey = localDayKey(yesterdayStart);

    const sorted = events
        .filter((event) => event && Number.isFinite(event.ts))
        .slice()
        .sort((a, b) => toEpochMs(b.ts) - toEpochMs(a.ts));

    const groups = [];
    const byKey = new Map();

    for (const event of sorted) {
        const date = new Date(toEpochMs(event.ts));
        const key = localDayKey(date);
        let group = byKey.get(key);
        if (!group) {
            let label;
            if (key === todayKey) {
                label = "Today";
            } else if (key === yesterdayKey) {
                label = "Yesterday";
            } else {
                label = `${SHORT_DAYS[date.getDay()]} ${date.getDate()} ${SHORT_MONTHS[date.getMonth()]}`;
            }
            group = {
                label,
                events: [],
            };
            byKey.set(key, group);
            groups.push(group);
        }
        group.events.push(event);
    }

    return groups;
}

const ICON_EXTENSION_PATTERN = /\.(png|webp|jpe?g|svg)$/i;

/**
 * Turn a project name into a URL-friendly slug.
 * Lower-cases the name and replaces runs of non-ASCII-letter/digit characters with one hyphen.
 * @param {string|null|undefined} name Project name
 * @returns {string} Slug string (empty when name has no letters or digits)
 */
export function projectSlug(name) {
    return String(name ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

/**
 * Build the suggested CDN icon address for a project name.
 * @param {string|null|undefined} baseUrl Base URL ending in the icon folder path
 * @param {string|null|undefined} name Project name
 * @returns {string} Suggested .png URL, or empty string when baseUrl or slug is empty
 */
export function suggestedIconUrl(baseUrl, name) {
    const base = String(baseUrl ?? "");
    const slug = projectSlug(name);
    if (!base || !slug) {
        return "";
    }
    const normalizedBase = base.endsWith("/") ? base : `${base}/`;
    return `${normalizedBase}${slug}.png`;
}

/**
 * Return the first letter or digit of a name in upper case, or "?" when none exists.
 * @param {string|null|undefined} name Project name
 * @returns {string} Single upper-case character or "?"
 */
export function iconInitial(name) {
    const match = String(name ?? "").match(/[a-z0-9]/i);
    return match ? match[0].toUpperCase() : "?";
}

/**
 * Fast client-side check for whether a value looks like an HTTPS icon image URL.
 * For early form feedback only; the server remains authoritative.
 * @param {unknown} value Candidate URL value
 * @returns {boolean} True when value parses as https: with an allowed image extension
 */
export function looksLikeIconUrl(value) {
    if (typeof value !== "string") {
        return false;
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return false;
    }
    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        return false;
    }
    return parsed.protocol === "https:" && ICON_EXTENSION_PATTERN.test(parsed.pathname);
}

/**
 * Return a stable series color CSS variable derived from a project name.
 * Maps the name via a deterministic hash into seriesColor index 0 to 7.
 * @param {string|null|undefined} name Project name
 * @returns {string} CSS variable expression from --series-1 to --series-8
 */
export function iconColor(name) {
    const text = String(name ?? "");
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
        hash = ((hash * 31) + text.charCodeAt(i)) >>> 0;
    }
    return seriesColor(hash % SERIES_COUNT);
}

/**
 * Return true when a metric scope identifies an app (integer <= -3).
 * Scope -1 is Unassigned, -2 is Other, 0 is host, and > 0 is a project id.
 * @param {unknown} scope Metric scope value
 * @returns {boolean} True only for app scopes
 */
export function isAppScope(scope) {
    return typeof scope === "number" && Number.isInteger(scope) && scope <= -3;
}

/**
 * Convert an app metric scope (<= -3) back to its numeric app id.
 * Round-trips with scope = -(appId + 2).
 * @param {number} scope App metric scope
 * @returns {number} App id
 */
export function appIdFromScope(scope) {
    return -(scope) - 2;
}

/**
 * Filter items carrying an appId field by the active app filter.
 * null/undefined returns all items, "other" returns items with appId === null,
 * and any other value returns items whose appId equals it.
 * @param {Array<{appId?: number|null}>|null|undefined} items Input list
 * @param {number|string|null|undefined} appId Active app filter
 * @returns {Array<object>} Filtered copy of items
 */
export function filterByApp(items, appId) {
    if (!Array.isArray(items)) {
        return [];
    }
    if (appId === null || appId === undefined) {
        return items.slice();
    }
    if (appId === "other") {
        return items.filter((item) => item && item.appId === null);
    }
    return items.filter((item) => item && item.appId === appId);
}

/**
 * Look up an app's display name by id, returning empty string when missing.
 * @param {Array<{id?: number, name?: string}>|null|undefined} apps Project apps list
 * @param {number|string|null|undefined} appId Target app id
 * @returns {string} App name or ""
 */
export function appName(apps, appId) {
    if (!Array.isArray(apps) || appId === null || appId === undefined) {
        return "";
    }
    const found = apps.find((app) => app && app.id === appId);
    return found && typeof found.name === "string" ? found.name : "";
}

/**
 * Split a project's apps list into the visible slice and the overflow count.
 * @param {Array<object>|null|undefined} apps Project apps list
 * @param {number} max Maximum number of apps to show inline (default 4)
 * @returns {{shown: Array<object>, more: number}} Visible apps and hidden count
 */
export function appsToShow(apps, max = 4) {
    if (!Array.isArray(apps) || apps.length === 0) {
        return {
            shown: [],
            more: 0,
        };
    }
    const limit = Number.isFinite(max) && max > 0 ? Math.floor(max) : 4;
    return {
        shown: apps.slice(0, limit),
        more: Math.max(0, apps.length - limit),
    };
}

const MAX_APP_NAME_LEN = 100;
const MAX_APP_URL_LEN = 200;

/**
 * Validate an app entry in the rules editor (trimmed name 1 to 100 chars and valid rules).
 * @param {{name?: unknown, rules?: unknown}|null|undefined} app Candidate app object
 * @returns {boolean} True when the app name and rules are valid
 */
export function appRulesValid(app) {
    if (!app || typeof app !== "object" || typeof app.name !== "string") {
        return false;
    }
    const trimmed = app.name.trim();
    if (trimmed.length < 1 || trimmed.length > MAX_APP_NAME_LEN) {
        return false;
    }
    return rulesValid(app.rules);
}

/**
 * Check whether a project form can be saved.
 * Name is required; project rules may be empty only when apps has at least one valid app.
 * @param {{name?: unknown, rules?: unknown, apps?: unknown}|null|undefined} project Candidate project fields
 * @returns {boolean} True when the project can be saved
 */
export function canSaveProject(project) {
    if (!project || typeof project !== "object" || typeof project.name !== "string") {
        return false;
    }
    if (project.name.trim() === "") {
        return false;
    }
    const appList = Array.isArray(project.apps) ? project.apps : [];
    if (appList.length >= 1) {
        if (!appList.every((app) => appRulesValid(app))) {
            return false;
        }
        if (!Array.isArray(project.rules) || project.rules.length === 0) {
            return true;
        }
        return rulesValid(project.rules);
    }
    return rulesValid(project.rules);
}

/**
 * Validate an optional app address for early client feedback.
 * Empty values are allowed; non-empty values must be https URLs up to 200 chars without credentials.
 * @param {unknown} value Candidate URL value
 * @returns {boolean} True when valid or empty
 */
export function looksLikeAppUrl(value) {
    if (value === null || value === undefined) {
        return true;
    }
    if (typeof value !== "string") {
        return false;
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return true;
    }
    if (trimmed.length > MAX_APP_URL_LEN) {
        return false;
    }
    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        return false;
    }
    if (parsed.protocol !== "https:") {
        return false;
    }
    if (parsed.username !== "" || parsed.password !== "") {
        return false;
    }
    return true;
}

/**
 * Return a new array with the item at index shifted by delta (clamped to bounds).
 * Never mutates the input array.
 * @param {Array<T>} list Source list
 * @param {number} index Current index
 * @param {number} delta Position offset
 * @returns {Array<T>} New reordered array
 * @template T
 */
export function moveItem(list, index, delta) {
    if (!Array.isArray(list)) {
        return [];
    }
    const next = list.slice();
    if (next.length === 0 || !Number.isInteger(index) || index < 0 || index >= next.length) {
        return next;
    }
    const targetIndex = Math.max(0, Math.min(next.length - 1, index + delta));
    if (targetIndex === index) {
        return next;
    }
    const [ moved ] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    return next;
}
