const VALID_RULE_TYPES = new Set(["unit", "container", "compose", "user", "command"]);
const MAX_RULES = 20;
const MAX_PATTERN_LEN = 200;

/**
 * Compile a `*`-only glob pattern into an anchored RegExp.
 * @param {string} pattern Glob pattern
 * @returns {RegExp} Anchored regular expression
 */
function globToRegex(pattern) {
    const escaped = pattern
        .split("*")
        .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join(".*");
    return new RegExp(`^${escaped}$`);
}

/**
 * Build the stable identifier key for a workload.
 * @param {{kind: string, name: string}} workload Workload object
 * @returns {string} Key in `${kind}:${name}` form
 */
function workloadKey(workload) {
    return `${workload.kind}:${workload.name}`;
}

/**
 * Check whether a single rule matches a workload.
 * @param {{type: string, pattern: string}} rule Matching rule
 * @param {object} workload Workload object
 * @returns {boolean} True when the rule matches
 */
function matchRule(rule, workload) {
    if (!rule || !workload || typeof rule.pattern !== "string") {
        return false;
    }
    let target = null;
    switch (rule.type) {
        case "unit":
            if (workload.kind === "systemd") {
                target = workload.name;
            }
            break;
        case "container":
            if (workload.kind === "docker" || workload.kind === "podman") {
                target = workload.name;
            }
            break;
        case "compose":
            target = workload.labels?.["com.docker.compose.project"] ?? null;
            break;
        case "user":
            target = workload.user || null;
            break;
        case "command":
            if (workload.kind === "process") {
                target = workload.name;
            }
            break;
        default:
            return false;
    }
    if (typeof target !== "string" || target.length === 0) {
        return false;
    }
    return globToRegex(rule.pattern).test(target);
}

/**
 * Sort projects or apps by ascending priority then id.
 * @param {object[]} items Items to sort
 * @returns {object[]} Sorted shallow copy
 */
function sortByPriority(items) {
    return [...(items || [])].sort((a, b) => {
        const diff = Number(a.priority ?? 0) - Number(b.priority ?? 0);
        return diff !== 0 ? diff : Number(a.id ?? 0) - Number(b.id ?? 0);
    });
}

/**
 * Assign workloads to projects and optional apps inside the winning project.
 * A workload belongs to a project if the project's rules or any of its apps' rules match.
 * @param {object[]} workloads Workloads list
 * @param {{id: number, priority: number, rules: object[], apps?: object[]}[]} projects Projects with optional apps
 * @returns {Map<string, {projectId: ?number, appId: ?number}>} Map from workloadKey to { projectId, appId }
 */
function assignApps(workloads, projects) {
    const ordered = sortByPriority(projects).map((proj) => ({
        id: proj.id,
        rules: Array.isArray(proj.rules) ? proj.rules : [],
        apps: sortByPriority(proj.apps).map((app) => ({
            id: app.id,
            rules: Array.isArray(app.rules) ? app.rules : [],
        })),
    }));

    const out = new Map();
    for (const w of workloads || []) {
        const key = workloadKey(w);
        let projectId = null;
        let appId = null;
        for (const proj of ordered) {
            let matchedAppId = null;
            for (const app of proj.apps) {
                if (app.rules.some((rule) => matchRule(rule, w))) {
                    matchedAppId = app.id;
                    break;
                }
            }
            const matchedProject = proj.rules.some((rule) => matchRule(rule, w));
            if (matchedProject || matchedAppId !== null) {
                projectId = proj.id;
                appId = matchedAppId;
                break;
            }
        }
        out.set(key, { projectId, appId });
    }
    return out;
}

/**
 * Assign workloads to the first matching project in ascending priority order.
 * @param {object[]} workloads Workloads list
 * @param {{id: number, priority: number, rules: object[], apps?: object[]}[]} projects Projects list
 * @returns {Map<string, ?number>} Map from workloadKey to project id or null when unassigned
 */
function assign(workloads, projects) {
    const mapped = assignApps(workloads, projects);
    const out = new Map();
    for (const [key, entry] of mapped.entries()) {
        out.set(key, entry.projectId);
    }
    return out;
}

/**
 * Validate and normalize project or app matching rules.
 * @param {unknown} rules Raw rules array
 * @param {object} options Validation options
 * @param {boolean} options.allowEmpty Whether an empty rules array is permitted
 * @returns {{type: string, pattern: string}[]} Normalized rules
 * @throws {Error} When rules fail validation
 */
function validateRules(rules, { allowEmpty = false } = {}) {
    if (!Array.isArray(rules) || (!allowEmpty && rules.length === 0)) {
        throw new Error("Rules must not be empty");
    }
    if (rules.length > MAX_RULES) {
        throw new Error(`At most ${MAX_RULES} rules are allowed`);
    }
    const clean = [];
    for (const rule of rules) {
        if (!rule || typeof rule !== "object" || !VALID_RULE_TYPES.has(rule.type)) {
            throw new Error("Invalid rule type");
        }
        const pattern = typeof rule.pattern === "string" ? rule.pattern.trim() : "";
        if (!pattern || pattern.length > MAX_PATTERN_LEN) {
            throw new Error("Rule pattern must be 1 to 200 characters");
        }
        clean.push({ type: rule.type, pattern });
    }
    return clean;
}

/**
 * Extract the systemd unit prefix before the first `-` or `@`.
 * @param {string} name Systemd unit name
 * @returns {?{prefix: string, sep: string}} Prefix and separator, or null
 */
function unitPrefix(name) {
    const base = name.replace(/\.service$/, "");
    const dash = base.indexOf("-");
    const at = base.indexOf("@");
    let idx = -1;
    let sep = "";
    if (dash > 0 && (at === -1 || dash < at)) {
        idx = dash;
        sep = "-";
    } else if (at > 0) {
        idx = at;
        sep = "@";
    }
    if (idx <= 0) {
        return null;
    }
    return { prefix: base.slice(0, idx), sep };
}

/**
 * Suggest candidate projects from unassigned workloads.
 * @param {object[]} workloads Current workloads snapshot
 * @param {object[]} existingProjects Existing projects on the server
 * @returns {{name: string, rules: object[], workloadKeys: string[]}[]} Suggested groups
 */
function suggest(workloads, existingProjects = []) {
    const assigned = assign(workloads, existingProjects);
    const ungrouped = (workloads || []).filter((w) => assigned.get(workloadKey(w)) === null);
    const usedKeys = new Set();
    const suggestions = [];

    // 1. Group by Docker compose project label
    const composeGroups = new Map();
    for (const w of ungrouped) {
        const project = w.labels?.["com.docker.compose.project"];
        if (!project) {
            continue;
        }
        if (!composeGroups.has(project)) {
            composeGroups.set(project, []);
        }
        composeGroups.get(project).push(w);
    }
    for (const [name, members] of composeGroups.entries()) {
        const keys = members.map(workloadKey);
        for (const k of keys) {
            usedKeys.add(k);
        }
        suggestions.push({
            name,
            rules: [{ type: "compose", pattern: name }],
            workloadKeys: keys,
        });
    }

    // 2. Group remaining systemd units sharing a prefix before first '-' or '@'
    const unitGroups = new Map();
    for (const w of ungrouped) {
        if (usedKeys.has(workloadKey(w)) || w.kind !== "systemd") {
            continue;
        }
        const parsed = unitPrefix(w.name);
        if (!parsed) {
            continue;
        }
        if (!unitGroups.has(parsed.prefix)) {
            unitGroups.set(parsed.prefix, { seps: new Set(), members: [] });
        }
        const group = unitGroups.get(parsed.prefix);
        group.seps.add(parsed.sep);
        group.members.push(w);
    }
    for (const [prefix, group] of unitGroups.entries()) {
        if (group.members.length < 2) {
            continue;
        }
        const keys = group.members.map(workloadKey);
        for (const k of keys) {
            usedKeys.add(k);
        }
        const rules = Array.from(group.seps)
            .sort()
            .map((sep) => ({ type: "unit", pattern: `${prefix}${sep}*` }));
        suggestions.push({
            name: prefix,
            rules,
            workloadKeys: keys,
        });
    }

    // 3. Group remaining workloads by Linux user when owning at least 2
    const userGroups = new Map();
    for (const w of ungrouped) {
        if (usedKeys.has(workloadKey(w)) || !w.user) {
            continue;
        }
        if (!userGroups.has(w.user)) {
            userGroups.set(w.user, []);
        }
        userGroups.get(w.user).push(w);
    }
    for (const [user, members] of userGroups.entries()) {
        if (members.length < 2) {
            continue;
        }
        suggestions.push({
            name: user,
            rules: [{ type: "user", pattern: user }],
            workloadKeys: members.map(workloadKey),
        });
    }

    return suggestions;
}

module.exports = {
    workloadKey,
    matchRule,
    assign,
    assignApps,
    validateRules,
    suggest,
};
