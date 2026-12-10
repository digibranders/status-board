const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { R } = require("redbean-node");
const { toSqlDateTime } = require("../mobile/time");
const { artifactDir, chunkDir } = require("./paths");
const { readZip } = require("./zip");

const SHA1 = /^[0-9a-f]{40}$/;
const DEBUG_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_CHUNKS = 16;
const MAX_MAP_BYTES = 30 * 1024 * 1024;
const STALE_CHUNK_MS = 24 * 60 * 60 * 1000;

/**
 * @param {Buffer} data Bytes
 * @returns {string} SHA-1 hex, the name the Sentry tools give a chunk
 */
function sha1(data) {
    return crypto.createHash("sha1").update(data).digest("hex");
}

/**
 * Keep one uploaded piece until the bundle is assembled.
 * @param {number} projectId Project
 * @param {string} name Checksum the client claims
 * @param {Buffer} data Chunk
 * @returns {Promise<void>}
 */
async function saveChunk(projectId, name, data) {
    if (!SHA1.test(name) || sha1(data) !== name) {
        throw new Error("Chunk checksum does not match");
    }
    await fs.mkdir(chunkDir(projectId), { recursive: true });
    await fs.writeFile(path.join(chunkDir(projectId), name), data);
}

/**
 * Join the chunks of an artifact bundle and keep the source maps in it.
 * @param {number} projectId Project
 * @param {object} request Body of the assemble call
 * @param {string} request.checksum SHA-1 of the whole bundle
 * @param {string[]} request.chunks SHA-1 of each chunk, in order
 * @param {?string} request.version Release name
 * @returns {Promise<{state: string, missingChunks: string[], detail: ?string}>} Answer in the shape the tools expect
 */
async function assemble(projectId, { checksum, chunks, version } = {}) {
    const names = Array.isArray(chunks) ? chunks : [];
    if (!SHA1.test(checksum) || names.length === 0 || names.length > MAX_CHUNKS || !names.every((n) => SHA1.test(n))) {
        return { state: "error", missingChunks: [], detail: "Invalid checksum or chunk list" };
    }

    const parts = [];
    const missingChunks = [];
    for (const name of names) {
        try {
            parts.push(await fs.readFile(path.join(chunkDir(projectId), name)));
        } catch (e) {
            if (e.code !== "ENOENT") {
                throw e;
            }
            missingChunks.push(name);
        }
    }
    if (missingChunks.length > 0) {
        return { state: "not_found", missingChunks, detail: null };
    }

    const bundle = Buffer.concat(parts);
    if (sha1(bundle) !== checksum) {
        return { state: "error", missingChunks: [], detail: "Bundle checksum does not match" };
    }

    const files = await readZip(bundle);
    const manifest = JSON.parse(files.get("manifest.json")?.toString("utf8") ?? "{}");
    await fs.mkdir(artifactDir(projectId), { recursive: true });

    for (const [name, info] of Object.entries(manifest.files ?? {})) {
        const debugId = String(info?.headers?.["debug-id"] ?? "").toLowerCase();
        if (info?.type !== "source_map" || !DEBUG_ID.test(debugId) || !(files.get(name)?.length <= MAX_MAP_BYTES)) {
            continue;
        }
        await fs.writeFile(path.join(artifactDir(projectId), `${debugId}.map`), files.get(name));
        await R.knex("error_artifact")
            .insert({
                project_id: projectId,
                debug_id: debugId,
                release: String(version ?? manifest.release ?? "").slice(0, 200),
                created_date: toSqlDateTime(new Date()),
            })
            .onConflict(["project_id", "debug_id"])
            .merge(["release", "created_date"]);
    }

    for (const name of names) {
        await fs.rm(path.join(chunkDir(projectId), name), { force: true });
    }
    return { state: "ok", missingChunks: [], detail: null };
}

/**
 * Keep a map that errors still refer to from expiring: an app can run one build for longer than the keep period.
 * @param {number} projectId Project
 * @param {string} debugId Debug ID
 * @returns {Promise<void>}
 */
async function markUsed(projectId, debugId) {
    await R.knex("error_artifact")
        .where({ project_id: projectId, debug_id: debugId })
        .update({ created_date: toSqlDateTime(new Date()) });
}

/**
 * Retention for source maps, and removal of uploads that never finished.
 * @param {number} keepDays Keep period of Status Board, below 1 keeps everything
 * @param {Date} now Current time
 * @returns {Promise<void>}
 */
async function clearOldArtifacts(keepDays, now = new Date()) {
    const projects = await R.knex("error_project").select("id");
    for (const { id } of projects) {
        const names = await fs.readdir(chunkDir(id)).catch(() => []);
        for (const name of names) {
            const file = path.join(chunkDir(id), name);
            if (now.getTime() - (await fs.stat(file)).mtimeMs > STALE_CHUNK_MS) {
                await fs.rm(file, { force: true });
            }
        }
    }
    if (keepDays < 1) {
        return;
    }
    const before = toSqlDateTime(new Date(now.getTime() - keepDays * 24 * 60 * 60 * 1000));
    const old = await R.knex("error_artifact").where("created_date", "<", before);
    for (const row of old) {
        await fs.rm(path.join(artifactDir(row.project_id), `${row.debug_id}.map`), { force: true });
        await R.knex("error_artifact").where({ id: row.id }).delete();
    }
}

module.exports = {
    saveChunk,
    assemble,
    markUsed,
    clearOldArtifacts,
    DEBUG_ID,
};
