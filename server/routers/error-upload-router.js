const express = require("express");
const zlib = require("node:zlib");
const { R } = require("redbean-node");
const { promisify } = require("node:util");
const { log } = require("../../src/util");
const { Settings } = require("../settings");
const { findByToken } = require("../errors/projects");
const { saveChunk, assemble } = require("../errors/artifacts");
const { recordRelease } = require("../errors/triage");

const CHUNK_BYTES = 8 * 1024 * 1024;
const REQUEST_BYTES = 32 * 1024 * 1024;

const gunzip = promisify(zlib.gunzip);

/**
 * The part of Sentry's web API that `sentry-cli` and the build plugins call to upload source maps and record
 * releases and deploys.
 * @returns {express.Router} Router
 */
function createErrorUploadRouter() {
    const router = express.Router();

    router.use("/api/0", async (request, response, next) => {
        const token = /^Bearer (\S+)$/.exec(request.headers.authorization ?? "")?.[1];
        let project = null;
        try {
            project = token ? await findByToken(token) : null;
        } catch (e) {
            log.error("errors", `Cannot check upload token: ${e.message}`);
            response.status(503).json({ detail: "Try again later" });
            return;
        }
        if (!project) {
            response.status(401).json({ detail: "Invalid token" });
            return;
        }
        request.errorProject = project;
        next();
    });

    router.get("/api/0/organizations/:org/chunk-upload", async (request, response) => {
        const base =
            (await Settings.get("primaryBaseURL")) ||
            `${request.headers["x-forwarded-proto"] ?? request.protocol}://${request.headers.host}`;
        response.json({
            url: `${base.replace(/\/+$/, "")}/api/0/organizations/${encodeURIComponent(request.params.org)}/chunk-upload/`,
            chunkSize: CHUNK_BYTES,
            chunksPerRequest: 3,
            maxFileSize: REQUEST_BYTES * 4,
            maxRequestSize: REQUEST_BYTES,
            concurrency: 1,
            hashAlgorithm: "sha1",
            compression: ["gzip"],
            accept: ["release_files", "artifact_bundles", "artifact_bundles_v2"],
        });
    });

    router.post(
        "/api/0/organizations/:org/chunk-upload",
        express.raw({ type: () => true, limit: REQUEST_BYTES }),
        async (request, response) => {
            try {
                const form = await new Response(request.body, {
                    headers: { "content-type": request.headers["content-type"] },
                }).formData();
                for (const [field, file] of form) {
                    let data = Buffer.from(await file.arrayBuffer());
                    if (field === "file_gzip") {
                        data = await gunzip(data, { maxOutputLength: CHUNK_BYTES });
                    }
                    await saveChunk(request.errorProject.id, file.name, data);
                }
                response.json({});
            } catch (e) {
                log.warn("errors", `Rejected source map upload: ${e.message}`);
                response.status(400).json({ detail: e.message });
            }
        }
    );

    router.post("/api/0/organizations/:org/artifactbundle/assemble", async (request, response) => {
        try {
            const projects = request.body?.projects ?? [];
            if (!projects.includes(request.errorProject.slug)) {
                response.status(403).json({ detail: `This token uploads to project ${request.errorProject.slug}` });
                return;
            }
            response.json(await assemble(request.errorProject.id, request.body));
        } catch (e) {
            log.warn("errors", `Cannot assemble source maps: ${e.message}`);
            response.json({ state: "error", missingChunks: [], detail: e.message });
        }
    });

    /**
     * @param {express.Request} request Request
     * @param {object} options What else is known
     * @param {boolean} options.deployed Was it deployed just now?
     * @returns {Promise<string>} The stored version
     */
    const store = async (request, { deployed = false } = {}) => {
        const version = String(request.params.version ?? request.body?.version ?? "").slice(0, 200);
        const refs = Array.isArray(request.body?.refs) ? request.body.refs : [];
        const commit = [refs[0]?.commit, version].find((sha) => /^[0-9a-f]{40}$/i.test(String(sha))) ?? "";
        await recordRelease(R.knex, request.errorProject.id, version, { deployed, commit });
        return version;
    };
    const release = async (request, response) => {
        const version = await store(request);
        response.status(request.method === "POST" ? 201 : 200).json({
            version,
            projects: [{ slug: request.errorProject.slug, name: request.errorProject.name }],
            dateCreated: new Date().toISOString(),
        });
    };
    const deploy = async (request, response) => {
        await store(request, { deployed: true });
        response.status(201).json({ id: "1", environment: request.body?.environment ?? "production" });
    };
    // One registration per path, so every parameter name belongs to exactly one pattern
    for (const path of ["/api/0/projects/:org/:project/releases", "/api/0/organizations/:org/releases"]) {
        router.post(path, release);
        router.put(`${path}/:version`, release);
        router.post(`${path}/:version/deploys`, deploy);
    }

    // Commit lists are not tracked, only the commit a release was built from. An empty list tells the build tools so, where a 404 would stop them.
    router.get("/api/0/organizations/:org/repos", (_request, response) => {
        response.json([]);
    });

    router.use("/api/0", (_request, response) => {
        response.status(404).json({ detail: "Not supported by Statusboard" });
    });

    return router;
}

module.exports = {
    createErrorUploadRouter,
};
