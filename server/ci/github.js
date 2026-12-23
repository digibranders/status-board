const axios = require("axios");
const { R } = require("redbean-node");
const { betterAuthDecrypt, betterAuthEncrypt } = require("../better-auth");
const { requireServer } = require("../servers/servers");
const { splitLog } = require("./job-log");
const { ownRuns } = require("./queries");
const { toInt, toSeconds } = require("./runs");

const TIMEOUT_MS = 15000;
const MAX_LOG_BYTES = 20 * 1024 * 1024;
const MAX_TOKEN_LENGTH = 255;
const MAX_CHECKED_REPOS = 20;
// Everyone who watches the same run shares one answer, so an open page costs one request every few seconds
const JOBS_TTL_MS = 4000;
// The name goes into an address, and "." or ".." would change which one
const REPO = /^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/;

/** @type {Map<string, {at: number, jobs: Promise<object[]>}>} */
const jobsCache = new Map();

/**
 * Say what went wrong at GitHub without the request, which holds the token.
 * @param {object} error Axios error
 * @param {string} missing What a 404 means for this request
 * @returns {Error} Error for the page
 */
function toPlainError(error, missing) {
    const status = error.response?.status;
    if (status === 401) {
        return new Error("GitHub refused the token. It may have expired or been revoked.");
    }
    if (status === 429 || (status === 403 && error.response.headers["x-ratelimit-remaining"] === "0")) {
        return new Error("GitHub's request limit is reached. Try again later.");
    }
    if (status === 403) {
        return new Error("The GitHub token has no access to this repository's Actions.");
    }
    if (status === 404) {
        return new Error(missing);
    }
    if (status === 410) {
        return new Error("GitHub has deleted this log.");
    }
    if (/maxContentLength/.test(error.message)) {
        return new Error("This log is too large to show here. Open it on GitHub.");
    }
    return new Error("GitHub did not answer. Try again.");
}

/**
 * @param {string} token GitHub token
 * @param {string} path Path of the API, starting with a slash
 * @param {object} options More axios options
 * @returns {Promise<unknown>} Body of the answer
 * @throws {object} Axios error, which holds the token and must not be logged
 */
async function request(token, path, options = {}) {
    const base = process.env.STATUSBOARD_GITHUB_API || "https://api.github.com";
    const { data } = await axios.get(base + path, {
        timeout: TIMEOUT_MS,
        headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${token}`,
            "User-Agent": "Statusboard",
        },
        ...options,
    });
    return data;
}

/**
 * Find a job of the owner with the token of its machine.
 * @param {string} userId Owner
 * @param {number} id ci_run id
 * @returns {Promise<{row: object, token: ?string}>} The row, and the token or null when none is saved
 * @throws {Error} When the run is not found or its token cannot be read
 */
async function findJob(userId, id) {
    const row = await ownRuns(userId)
        .where("ci_run.id", id)
        .first(["ci_run.job_id", "ci_run.repo", "ci_run.run_id", "ci_run.run_attempt", "ci_run.server_id", "server.github_token"]);
    if (!row) {
        throw new Error("Run not found");
    }
    if (!row.github_token || row.run_id === null || !REPO.test(row.repo)) {
        return { row, token: null };
    }
    try {
        return { row, token: await betterAuthDecrypt(row.github_token) };
    } catch {
        throw new Error("The saved GitHub token cannot be read. Save it again.");
    }
}

/**
 * All jobs of one try of a run, with their steps.
 * @param {object} row ci_run row
 * @param {string} token GitHub token
 * @returns {Promise<object[]>} Jobs as GitHub sends them
 * @throws {Error} When GitHub cannot be asked
 */
function loadJobs(row, token) {
    const now = Date.now();
    for (const [key, entry] of jobsCache) {
        if (now - entry.at > JOBS_TTL_MS) {
            jobsCache.delete(key);
        }
    }
    const key = `${row.server_id}:${row.run_id}:${row.run_attempt}`;
    let entry = jobsCache.get(key);
    if (!entry) {
        // shortcut: the first 100 jobs, read more pages when a workflow has a larger matrix
        const path = `/repos/${row.repo}/actions/runs/${row.run_id}/attempts/${row.run_attempt || 1}/jobs?per_page=100`;
        const jobs = request(token, path).then(
            (data) => (Array.isArray(data?.jobs) ? data.jobs : []),
            (error) => {
                // Only answers are shared, so the next question reaches GitHub again
                jobsCache.delete(key);
                throw toPlainError(error, "The GitHub token cannot see this run.");
            }
        );
        entry = { at: now, jobs };
        jobsCache.set(key, entry);
    }
    return entry.jobs;
}

/**
 * @param {object} step Step from GitHub
 * @returns {{number: ?number, name: string, status: string, conclusion: ?string, startedAt: ?number, completedAt: ?number}} Step for the page
 */
function toStep(step) {
    return {
        number: toInt(step?.number),
        name: String(step?.name ?? "").slice(0, 200),
        status: String(step?.status ?? ""),
        conclusion: step?.conclusion ?? null,
        startedAt: toSeconds(step?.started_at),
        completedAt: toSeconds(step?.completed_at),
    };
}

/**
 * What GitHub knows about a run right now: every job, also those on other machines, and the steps of the opened one.
 * @param {string} userId Owner
 * @param {number} id ci_run id of the opened job
 * @returns {Promise<{connected: boolean, jobs: object[], steps: object[]}>} Not connected when no token is saved
 * @throws {Error} When the run is not found or GitHub cannot be asked
 */
async function getLiveRun(userId, id) {
    const { row, token } = await findJob(userId, id);
    if (!token) {
        return { connected: false, jobs: [], steps: [] };
    }
    const jobs = await loadJobs(row, token);
    const known = await ownRuns(userId).where("ci_run.run_id", row.run_id).select(["ci_run.id", "ci_run.job_id"]);
    const idOf = new Map(known.map((job) => [Number(job.job_id), job.id]));
    return {
        connected: true,
        jobs: jobs.map((job) => ({
            id: idOf.get(job.id) ?? null,
            jobName: String(job.name ?? "").slice(0, 200),
            status: ["in_progress", "completed"].includes(job.status) ? job.status : "queued",
            conclusion: job.conclusion ?? null,
            startedAt: toSeconds(job.started_at),
            completedAt: toSeconds(job.completed_at),
            htmlUrl: String(job.html_url ?? "").startsWith("https://github.com/") ? job.html_url : null,
        })),
        steps: (jobs.find((job) => job.id === Number(row.job_id))?.steps ?? []).map(toStep),
    };
}

/**
 * The log of a finished job, cut into its steps. It is read from GitHub every time and never stored.
 * @param {string} userId Owner
 * @param {number} id ci_run id
 * @returns {Promise<{steps: object[]}>} Steps with their lines, see splitLog
 * @throws {Error} When there is no token, the job still runs, or GitHub cannot be asked
 */
async function getJobLog(userId, id) {
    const { row, token } = await findJob(userId, id);
    if (!token) {
        throw new Error("Add a GitHub token to read logs.");
    }
    const job = (await loadJobs(row, token)).find((one) => one.id === Number(row.job_id));
    if (job?.status !== "completed") {
        throw new Error(job ? "GitHub has the log only after the job ends." : "GitHub no longer has this job.");
    }
    let log;
    try {
        // GitHub answers with a redirect to its storage; axios leaves the token out when the host changes
        log = await request(token, `/repos/${row.repo}/actions/jobs/${row.job_id}/logs`, {
            maxContentLength: MAX_LOG_BYTES,
            responseType: "text",
            transformResponse: (body) => body,
        });
    } catch (error) {
        throw toPlainError(error, "GitHub no longer has this log.");
    }
    return { steps: splitLog(String(log ?? ""), (job.steps ?? []).map(toStep)) };
}

/**
 * Save the read-only token of a runner machine after GitHub accepts it, or remove it.
 * @param {string} userId Owner
 * @param {number} serverId Server ID
 * @param {string} input Token, or an empty text to remove the saved one
 * @returns {Promise<{hasToken: boolean, unreadable: string[]}>} Repositories with runs that the token cannot read
 * @throws {Error} When the token is malformed or refused, or the server is not a runner machine
 */
async function saveGithubToken(userId, serverId, input) {
    const server = await requireServer(userId, serverId);
    if (server.runner_name === null || server.runner_name === undefined) {
        throw new Error("Server is not a runner machine");
    }
    const token = input.trim();
    if (token === "") {
        await R.knex("server").where({ id: server.id }).update({ github_token: null });
        return { hasToken: false, unreadable: [] };
    }
    if (token.length > MAX_TOKEN_LENGTH || !/^[\w-]+$/.test(token)) {
        throw new Error("This does not look like a GitHub token.");
    }
    const rows = await R.knex("ci_run").where({ server_id: server.id }).distinct("repo").orderBy("repo").limit(MAX_CHECKED_REPOS);
    const repos = rows.map((row) => row.repo).filter((repo) => REPO.test(repo));
    const unreadable = [];
    // Without any repository yet, this only checks that GitHub knows the token
    for (const path of repos.length > 0 ? repos.map((repo) => `/repos/${repo}/actions/runs?per_page=1`) : ["/rate_limit"]) {
        try {
            await request(token, path);
        } catch (error) {
            const status = error.response?.status;
            const limited = error.response?.headers["x-ratelimit-remaining"] === "0";
            if (limited || (status !== 403 && status !== 404)) {
                throw toPlainError(error, "");
            }
            unreadable.push(path.split("/").slice(2, 4).join("/"));
        }
    }
    await R.knex("server").where({ id: server.id }).update({ github_token: await betterAuthEncrypt(token) });
    return { hasToken: true, unreadable };
}

module.exports = { getJobLog, getLiveRun, saveGithubToken };
