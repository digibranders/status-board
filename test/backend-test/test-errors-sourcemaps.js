const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const express = require("express");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");
const projects = require("../../server/errors/projects");
const { createIngest } = require("../../server/errors/ingest");
const { createErrorUploadRouter } = require("../../server/routers/error-upload-router");
const store = require("../../server/errors/store");

const testDb = new TestDB("./data/test-errors-sourcemaps");

// Made by `sentry-cli sourcemaps inject` and `upload`, for a minified file with this Debug ID
const bundle = fs.readFileSync(path.join(__dirname, "fixtures/error-artifact-bundle.bin"));
const debugId = "c8fdc663-9800-5398-8c01-2083b97a26af";

describe("error tracking source maps", () => {
    let server;
    let base;
    let project;
    let token;
    const checksum = crypto.createHash("sha1").update(bundle).digest("hex");

    const call = (method, url, body, headers = {}) =>
        fetch(`${base}${url}`, {
            method,
            headers: { authorization: `Bearer ${token}`, ...headers },
            body,
        });
    const assemble = () =>
        call(
            "POST",
            "/api/0/organizations/org/artifactbundle/assemble/",
            JSON.stringify({ checksum, chunks: [checksum], projects: [project.slug], version: "r1" }),
            { "content-type": "application/json" }
        ).then((response) => response.json());

    before(async () => {
        await testDb.create();
        await R.knex("better_auth_user").insert({
            id: "alice",
            name: "alice",
            email: "alice@example.com",
            emailVerified: false,
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        project = await projects.createProject("alice", { name: "Shop" });
        token = await projects.createUploadToken("alice", project.id);

        const app = express();
        app.use(express.json());
        app.use(createErrorUploadRouter());
        await new Promise((resolve) => (server = app.listen(0, "127.0.0.1", resolve)));
        base = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        server.close();
        await testDb.destroy();
    });

    test("refuses a bad token", async () => {
        const response = await fetch(`${base}/api/0/organizations/org/chunk-upload/`, {
            headers: { authorization: "Bearer wrong" },
        });
        assert.strictEqual(response.status, 401);
    });

    test("answers a release with the fields sentry-cli reads", async () => {
        const response = await call("POST", "/api/0/projects/org/shop/releases/", JSON.stringify({ version: "r1" }), {
            "content-type": "application/json",
        });
        assert.strictEqual(response.status, 201);
        assert.deepStrictEqual((await response.json()).projects, [{ slug: "shop", name: "Shop" }]);
    });

    test("lists no repositories, so setting commits does not stop a build", async () => {
        const response = await call("GET", "/api/0/organizations/org/repos/?cursor=");
        assert.strictEqual(response.status, 200);
        assert.deepStrictEqual(await response.json(), []);
    });

    test("takes a bundle the way sentry-cli sends it", async () => {
        const options = await (await call("GET", "/api/0/organizations/org/chunk-upload/")).json();
        assert.strictEqual(options.url, `${base}/api/0/organizations/org/chunk-upload/`);

        assert.deepStrictEqual((await assemble()).missingChunks, [checksum]);
        const form = new FormData();
        form.append("file_gzip", new Blob([zlib.gzipSync(bundle)]), checksum);
        assert.strictEqual((await call("POST", "/api/0/organizations/org/chunk-upload/", form)).status, 200);
        assert.strictEqual((await assemble()).state, "ok");
    });

    test("refuses a chunk whose name is not its checksum, so a name cannot escape the folder", async () => {
        const form = new FormData();
        form.append("file", new Blob(["x"]), "../../escape");
        assert.strictEqual((await call("POST", "/api/0/organizations/org/chunk-upload/", form)).status, 400);
    });

    test("translates a minified stack back to the source, and groups builds together", async () => {
        const ingest = createIngest({ alerter: { alert: async () => undefined } });
        const row = await R.knex("error_project").where({ id: project.id }).first();
        const send = async (file, n) => {
            const frame = (colno, name) => ({ filename: file, abs_path: file, function: name, lineno: 3, colno });
            ingest.accept(row, {
                event_id: String(n).padStart(32, "0"),
                exception: {
                    values: [
                        {
                            type: "Error",
                            value: "declined 5",
                            stacktrace: { frames: [frame(64, "?"), frame(59, "b"), frame(21, "a")] },
                        },
                    ],
                },
                debug_meta: { images: [{ type: "sourcemap", code_file: file, debug_id: debugId }] },
            });
            await ingest.drain();
        };

        await send("https://shop.test/app-1111aaaa.js", 1);
        await send("https://shop.test/app-2222bbbb.js", 2);

        const issues = await store.listIssues("alice");
        assert.strictEqual(issues.length, 1);
        assert.strictEqual(issues[0].culprit, "charge in src/app.ts");

        const { event } = await store.getIssue("alice", issues[0].id);
        const thrown = event.exceptions[0].frames.at(-1);
        assert.strictEqual(thrown.filename, "src/app.ts");
        assert.strictEqual(thrown.function, "charge");
        assert.strictEqual(thrown.lineno, 2);
        assert.strictEqual(thrown.context_line.trim(), 'throw new Error("declined " + amount);');
        assert.strictEqual(event.exceptions[0].frames.at(-2).function, "checkout");
    });
});
