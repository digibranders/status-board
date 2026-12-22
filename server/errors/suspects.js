const axios = require("axios");
const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { requireIssue } = require("./store");

const SHA = /^[0-9a-f]{7,40}$/i;
const MAX_FILES = 5;
const MAX_COMMITS = 5;
const MAX_CACHED = 200;

/** What GitHub said about a range of commits never changes, so it is kept while the server runs */
const cache = new Map();

/**
 * @param {?object} release error_release row
 * @returns {string} Its commit. Many hosts name the release after the commit.
 */
function commitOf(release) {
    const sha = release?.commit_sha || release?.version || "";
    return SHA.test(sha) ? sha : "";
}

/**
 * Files of the repository that the stack goes through, innermost first.
 * @param {object[]} exceptions Exceptions of an event, the thrown one last
 * @param {string[]} changed Paths that the release changed
 * @returns {string[]} Changed paths that are in the stack
 */
function filesInStack(exceptions, changed) {
    const frames = [...exceptions].reverse().flatMap(({ frames }) => [...frames].reverse());
    const found = new Set();
    for (const frame of frames.filter(({ in_app: inApp }) => inApp !== false)) {
        const name = String(frame.filename || frame.abs_path || "").split(/[?#]/)[0];
        if (name.includes("node_modules/")) {
            continue;
        }
        // Builds put things like "webpack-internal:///(ssr)/./" or "/app/" in front of the path in the repository
        const path = changed.find((file) => name === file || name.endsWith(`/${file}`) || (name.includes("/") && file.endsWith(`/${name}`)));
        if (path) {
            found.add(path);
        }
    }
    return [...found].slice(0, MAX_FILES);
}

/**
 * @param {string} repo owner/repo
 * @param {string} path Path below the repository
 * @returns {Promise<object>} Answer of GitHub
 */
async function github(repo, path) {
    const base = process.env.STATUSBOARD_GITHUB_API || "https://api.github.com";
    const { data } = await axios.get(`${base}/repos/${repo}/${path}`, {
        timeout: 10000,
        headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${process.env.STATUSBOARD_GITHUB_TOKEN}`,
            "User-Agent": "Statusboard",
        },
    });
    return data;
}

/**
 * @param {string} repo owner/repo
 * @param {string} base Commit before the release
 * @param {string} head Commit of the release
 * @param {object[]} exceptions Exceptions of the event
 * @returns {Promise<object[]>} Commits of the release that changed a file in the stack, newest first
 */
async function commitsInStack(repo, base, head, exceptions) {
    const { commits, files } = await github(repo, `compare/${base}...${head}`);
    const inRelease = new Set(commits.map(({ sha }) => sha));
    const suspects = new Map();
    for (const file of filesInStack(exceptions, (files ?? []).map(({ filename }) => filename))) {
        for (const { sha, commit } of await github(repo, `commits?sha=${head}&per_page=30&path=${encodeURIComponent(file)}`)) {
            if (inRelease.has(sha)) {
                const known = suspects.get(sha) ?? {
                    sha,
                    title: String(commit.message).split("\n")[0].slice(0, 200),
                    author: String(commit.author?.name ?? "").slice(0, 100),
                    url: `https://github.com/${repo}/commit/${sha}`,
                    files: [],
                };
                known.files.push(file);
                suspects.set(sha, known);
            }
        }
    }
    return [...suspects.values()].sort((a, b) => b.files.length - a.files.length).slice(0, MAX_COMMITS);
}

/**
 * Which change probably brought an issue: the release it first came with, and the commits in it that touch its stack.
 * @param {string} userId Owner
 * @param {number} issueId Issue
 * @returns {Promise<{release: string, commitUrl: string, compareUrl: string, commits: ?object[]}>} Links, empty when not
 * known. `commits` is null when GitHub could not be asked.
 */
async function getSuspects(userId, issueId) {
    const issue = await requireIssue(userId, issueId);
    const result = { release: issue.first_release ?? "", commitUrl: "", compareUrl: "", commits: null };
    const repo = issue.github_repo;
    const releases = () => R.knex("error_release").where({ project_id: issue.project_id });
    const first = repo && issue.first_release ? await releases().where({ version: issue.first_release }).first() : null;
    const head = commitOf(first);
    if (!head) {
        return result;
    }
    result.commitUrl = `https://github.com/${repo}/commit/${head}`;
    const earlier = await releases().where("id", "<", first.id).orderBy("id", "desc").limit(20);
    const base = earlier.map(commitOf).find((sha) => sha && sha !== head);
    if (!base) {
        return result;
    }
    result.compareUrl = `https://github.com/${repo}/compare/${base}...${head}`;
    const event = await R.knex("error_event").where({ issue_id: issue.id }).orderBy("id").first("data");
    if (!process.env.STATUSBOARD_GITHUB_TOKEN || !event) {
        return result;
    }
    const key = `${issue.id}:${repo}:${base}:${head}`;
    if (!cache.has(key)) {
        try {
            const commits = await commitsInStack(repo, base, head, JSON.parse(event.data).exceptions);
            if (cache.size >= MAX_CACHED) {
                cache.delete(cache.keys().next().value);
            }
            cache.set(key, commits);
        } catch (e) {
            log.warn("errors", `Cannot ask GitHub about ${repo}: ${e.message}`);
            return result;
        }
    }
    return { ...result, commits: cache.get(key) };
}

module.exports = { filesInStack, getSuspects };
