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

const SHARED_DB_PATTERNS = ["postgresql@*", "redis-server*", "mysql*", "mariadb*", "mongod*"];
const SYSTEM_PATTERNS = [
    "nginx.service",
    "ssh.service",
    "sshd.service",
    "auditd.service",
    "fail2ban.service",
    "clamav-*",
    "monarx-agent.service",
    "cron.service",
    "containerd.service",
    "docker.service",
];

/**
 * Convert a hyphen/underscore-delimited segment into Title Case words.
 * @param {string} raw Input slug
 * @returns {string} Title-cased label
 */
function titleCase(raw) {
    return String(raw || "")
        .split(/[-_\s]+/)
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
}

/**
 * Strip `.service` suffix from a systemd unit name.
 * @param {string} name Systemd unit name
 * @returns {string} Base unit name
 */
function stripServiceSuffix(name) {
    return String(name || "").replace(/\.service$/, "");
}

/**
 * Extract optional working directory from a workload or its labels.
 * @param {object} w Workload object
 * @returns {?string} Working directory or null
 */
function workingFolder(w) {
    const val = w.cwd ?? w.workingDir ?? w.working_dir ?? w.labels?.cwd ?? w.labels?.working_dir ?? w.labels?.WorkingDirectory;
    return typeof val === "string" && val.trim() ? val.trim() : null;
}

/**
 * Extract optional program executable name from a workload or its labels.
 * @param {object} w Workload object
 * @returns {?string} Program name or null
 */
function programName(w) {
    const val = w.program ?? w.exe ?? w.comm ?? w.labels?.program ?? w.labels?.exe ?? w.labels?.comm;
    return typeof val === "string" && val.trim() ? val.trim() : null;
}

/**
 * Extract optional listening port specification from a workload or its labels.
 * @param {object} w Workload object
 * @returns {?string} Port string or null
 */
function listenPorts(w) {
    const val = w.listen ?? w.ports ?? w.labels?.listen ?? w.labels?.ports;
    if (val === null || val === undefined) {
        return null;
    }
    const str = Array.isArray(val) ? val.join(",") : String(val).trim();
    return str || null;
}

/**
 * Check whether two numbered sibling units (`X` and `X2`/`X-2`) belong in one merged app.
 * @param {object} baseW Base workload (`X`)
 * @param {object} cloneW Numbered sibling workload (`X2` or `X-2`)
 * @returns {boolean} True when sharing working directory or listening on different ports of one program
 */
function shouldMergeNumberedPair(baseW, cloneW) {
    const wdA = workingFolder(baseW);
    const wdB = workingFolder(cloneW);
    if (wdA && wdB && wdA === wdB) {
        return true;
    }
    const progA = programName(baseW);
    const progB = programName(cloneW);
    const portsA = listenPorts(baseW);
    const portsB = listenPorts(cloneW);
    return Boolean(progA && progB && progA === progB && portsA && portsB && portsA !== portsB);
}

/**
 * Build app suggestions inside a Docker Compose project when 2+ services are present.
 * @param {string} composeName Compose project label value
 * @param {object[]} members Container workloads in the project
 * @returns {object[]} App suggestions (empty for single-service compose projects)
 */
function buildComposeApps(composeName, members) {
    const byService = new Map();
    for (const w of members) {
        const svc = w.labels?.["com.docker.compose.service"] || "";
        if (!svc) {
            continue;
        }
        if (!byService.has(svc)) {
            byService.set(svc, []);
        }
        byService.get(svc).push(w);
    }
    if (byService.size < 2) {
        return [];
    }

    const apps = [];
    for (const [svc, svcMembers] of byService.entries()) {
        const dashPrefix = `${composeName}-${svc}-`;
        let pattern;
        if (svcMembers.every((w) => w.name.startsWith(dashPrefix))) {
            pattern = `${dashPrefix}*`;
        } else if (svcMembers.length === 1) {
            pattern = svcMembers[0].name;
        } else {
            pattern = `*${svc}*`;
        }
        apps.push({
            name: titleCase(svc),
            rules: [{ type: "container", pattern }],
            workloadKeys: svcMembers.map(workloadKey),
            instanceCount: svcMembers.length,
        });
    }
    return apps;
}

/**
 * Build app suggestions for a multi-unit systemd project prefix group.
 * @param {string} prefix Shared project prefix
 * @param {object[]} members Systemd workloads in the group
 * @returns {object[]} App suggestions
 */
function buildSystemdApps(prefix, members) {
    const apps = [];
    const templates = new Map();
    const regularByStem = new Map();
    const regularList = [];

    for (const w of members) {
        const stem = stripServiceSuffix(w.name);
        const atIdx = stem.indexOf("@");
        if (atIdx > 0) {
            const tplBase = stem.slice(0, atIdx);
            if (!templates.has(tplBase)) {
                templates.set(tplBase, []);
            }
            templates.get(tplBase).push(w);
        } else {
            regularByStem.set(stem, w);
            regularList.push({ w, stem });
        }
    }

    const appSuffixName = (stem) => {
        if (stem.startsWith(`${prefix}-`) || stem.startsWith(`${prefix}@`)) {
            return titleCase(stem.slice(prefix.length + 1));
        }
        return titleCase(stem);
    };

    for (const [tplBase, tplMembers] of templates.entries()) {
        apps.push({
            name: appSuffixName(tplBase),
            rules: [{ type: "unit", pattern: `${tplBase}@*` }],
            workloadKeys: tplMembers.map(workloadKey),
            instanceCount: tplMembers.length,
        });
    }

    const groupedRegular = new Map();
    const mergedBases = new Set();
    const absorbed = new Set();

    for (const { w, stem } of regularList) {
        const match = /^(.+?)-?(\d+)$/.exec(stem);
        if (match) {
            const baseStem = match[1];
            const baseW = regularByStem.get(baseStem);
            if (baseW && shouldMergeNumberedPair(baseW, w)) {
                mergedBases.add(baseStem);
                if (!groupedRegular.has(baseStem)) {
                    groupedRegular.set(baseStem, [baseW]);
                }
                groupedRegular.get(baseStem).push(w);
                absorbed.add(stem);
            }
        }
    }

    for (const { w, stem } of regularList) {
        if (absorbed.has(stem)) {
            continue;
        }
        const groupMembers = groupedRegular.get(stem) || [w];
        const isMerged = mergedBases.has(stem);
        apps.push({
            name: appSuffixName(stem),
            rules: [{ type: "unit", pattern: isMerged ? `${stem}*` : w.name }],
            workloadKeys: groupMembers.map(workloadKey),
            instanceCount: groupMembers.length,
        });
    }

    return apps;
}

/**
 * Collect unassigned workloads matching a fixed pattern list.
 * @param {object[]} ungrouped Unassigned workloads
 * @param {Set<string>} usedKeys Already assigned workload keys
 * @param {string[]} patterns Fixed unit patterns
 * @returns {{rules: object[], workloadKeys: string[]}|null} Fixed group match or null when absent
 */
function matchFixedUnitGroup(ungrouped, usedKeys, patterns) {
    const matchedRules = [];
    const matchedKeys = [];
    for (const pattern of patterns) {
        const rule = { type: "unit", pattern };
        const hits = [];
        for (const w of ungrouped) {
            const key = workloadKey(w);
            if (usedKeys.has(key) || (w.state !== undefined && w.state !== "running")) {
                continue;
            }
            if (matchRule(rule, w)) {
                hits.push(key);
            }
        }
        if (hits.length > 0) {
            matchedRules.push(rule);
            for (const key of hits) {
                usedKeys.add(key);
                matchedKeys.push(key);
            }
        }
    }
    if (matchedKeys.length === 0) {
        return null;
    }
    return {
        rules: matchedRules,
        workloadKeys: matchedKeys,
    };
}

/**
 * Suggest candidate projects and optional apps from unassigned workloads.
 * @param {object[]} workloads Current workloads snapshot
 * @param {object[]} existingProjects Existing projects on the server
 * @returns {{name: string, rules: object[], workloadKeys: string[], apps: object[]}[]} Suggested groups
 */
function suggest(workloads, existingProjects = []) {
    const assigned = assignApps(workloads, existingProjects);
    const ungrouped = (workloads || []).filter((w) => (assigned.get(workloadKey(w))?.projectId ?? null) === null);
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
            apps: buildComposeApps(name, members),
        });
    }

    // Reserve Shared databases and System units before prefix grouping so they do not form bogus prefix groups,
    // and append them at the end so they sit lowest in priority.
    const sharedDbMatch = matchFixedUnitGroup(ungrouped, usedKeys, SHARED_DB_PATTERNS);
    const systemMatch = matchFixedUnitGroup(ungrouped, usedKeys, SYSTEM_PATTERNS);

    // 2. Group remaining running systemd units sharing a prefix before first '-' or '@'
    const unitGroups = new Map();
    const soloUnits = [];
    for (const w of ungrouped) {
        if (usedKeys.has(workloadKey(w)) || w.kind !== "systemd") {
            continue;
        }
        if (w.state !== undefined && w.state !== "running") {
            continue;
        }
        const parsed = unitPrefix(w.name);
        if (!parsed) {
            soloUnits.push(w);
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
            soloUnits.push(...group.members);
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
            apps: buildSystemdApps(prefix, group.members),
        });
    }

    for (const w of soloUnits) {
        const key = workloadKey(w);
        usedKeys.add(key);
        suggestions.push({
            name: stripServiceSuffix(w.name),
            rules: [{ type: "unit", pattern: w.name }],
            workloadKeys: [key],
            apps: [],
        });
    }

    // 3. Group remaining non-systemd workloads by Linux user when owning at least 2
    const userGroups = new Map();
    for (const w of ungrouped) {
        if (usedKeys.has(workloadKey(w)) || !w.user || w.kind === "systemd") {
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
            apps: [],
        });
    }

    if (sharedDbMatch) {
        suggestions.push({
            name: "Shared databases",
            rules: sharedDbMatch.rules,
            workloadKeys: sharedDbMatch.workloadKeys,
            apps: [],
        });
    }
    if (systemMatch) {
        suggestions.push({
            name: "System",
            rules: systemMatch.rules,
            workloadKeys: systemMatch.workloadKeys,
            apps: [],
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
