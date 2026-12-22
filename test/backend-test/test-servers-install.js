const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const express = require("express");

const { createServerIngest } = require("../../server/servers/ingest");
const { createServerAgentRouter } = require("../../server/routers/server-agent-router");

describe("agent distribution and installer", () => {
    let httpServer;
    let base;
    let tempDist;
    let origEnv;

    const amd64Bytes = Buffer.from("fake-amd64-binary");
    const arm64Bytes = Buffer.from("fake-arm64-binary");

    before(async () => {
        origEnv = process.env.SB_AGENT_DIST;
        tempDist = fs.mkdtempSync(path.join(os.tmpdir(), "sb-agent-dist-"));
        process.env.SB_AGENT_DIST = tempDist;

        for (const [arch, bytes] of [
            ["amd64", amd64Bytes],
            ["arm64", arm64Bytes],
        ]) {
            const filename = `statusboard-agent-linux-${arch}`;
            fs.writeFileSync(path.join(tempDist, filename), bytes);
            const hash = crypto.createHash("sha256").update(bytes).digest("hex");
            fs.writeFileSync(path.join(tempDist, `${filename}.sha256`), `${hash}  ${filename}\n`);
        }

        const app = express();
        app.use(createServerAgentRouter({ ingest: createServerIngest() }));
        await new Promise((resolve) => (httpServer = app.listen(0, "127.0.0.1", resolve)));
        base = `http://127.0.0.1:${httpServer.address().port}`;
    });

    after(async () => {
        httpServer.close();
        if (origEnv === undefined) {
            delete process.env.SB_AGENT_DIST;
        } else {
            process.env.SB_AGENT_DIST = origEnv;
        }
        fs.rmSync(tempDist, { recursive: true, force: true });
    });

    test("install.sh includes the base url and token and the three limit lines", async () => {
        const token = "sbs_AbCdEfGhIjKlMnOpQrStUvWxYz012345";
        const res = await fetch(`${base}/agent/install.sh?token=${encodeURIComponent(token)}`);
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.headers.get("cache-control"), "no-store");
        assert.strictEqual(res.headers.get("referrer-policy"), "no-referrer");
        const script = await res.text();

        assert.ok(script.includes(base), "script should include base URL");
        assert.ok(script.includes(token), "script should include token");
        assert.match(script, /access logs/i);
        assert.match(script, /rotat/i);
        assert.ok(script.includes("User=statusboard-agent"));
        assert.ok(script.includes("MemoryMax=40M"));
        assert.ok(script.includes("CPUQuota=10%"));
        assert.ok(script.includes("/sys/fs/cgroup/cgroup.controllers"));
        assert.ok(script.includes("chmod 600 /etc/statusboard-agent.env"));
        assert.strictEqual(/\beval\b/.test(script), false);
        execFileSync("sh", ["-n"], { input: script });
    });

    test("download serves a file for amd64 and arm64 and 404 for mips", async () => {
        const amdRes = await fetch(`${base}/agent/download/amd64`);
        assert.strictEqual(amdRes.status, 200);
        assert.deepStrictEqual(Buffer.from(await amdRes.arrayBuffer()), amd64Bytes);

        const armRes = await fetch(`${base}/agent/download/arm64`);
        assert.strictEqual(armRes.status, 200);
        assert.deepStrictEqual(Buffer.from(await armRes.arrayBuffer()), arm64Bytes);

        const mipsRes = await fetch(`${base}/agent/download/mips`);
        assert.strictEqual(mipsRes.status, 404);
    });

    test("sha256 route matches the file", async () => {
        const binRes = await fetch(`${base}/agent/download/amd64`);
        const binBuf = Buffer.from(await binRes.arrayBuffer());
        const expectedHash = crypto.createHash("sha256").update(binBuf).digest("hex");

        const shaRes = await fetch(`${base}/agent/download/amd64.sha256`);
        assert.strictEqual(shaRes.status, 200);
        const shaText = await shaRes.text();
        assert.strictEqual(shaText.trim().split(/\s+/)[0], expectedHash);
    });

    test("install.sh refuses a missing or malformed token with 400", async () => {
        const missing = await fetch(`${base}/agent/install.sh`);
        assert.strictEqual(missing.status, 400);

        const bad = await fetch(`${base}/agent/install.sh?token=bad_token`);
        assert.strictEqual(bad.status, 400);
    });

    // The installer is a Linux sh script that systemd runs, so Windows runners cannot execute it
    test("install.sh adds SupplementaryGroups only when SB_DOCKER_SOCKET is set", { skip: process.platform === "win32" }, async () => {
        const token = "sbs_AbCdEfGhIjKlMnOpQrStUvWxYz012345";
        const res = await fetch(`${base}/agent/install.sh?token=${encodeURIComponent(token)}`);
        assert.strictEqual(res.status, 200);
        const script = await res.text();

        assert.ok(script.includes("stat -c %G"));
        assert.ok(script.includes("SupplementaryGroups="));
        assert.match(script, /Docker API/i);

        // Execute the unit generation section in sh -eu with a stub stat command
        const marker = "echo \"Installing systemd unit...\"";
        const idx = script.indexOf(marker);
        assert.ok(idx !== -1);
        const unitEnd = script.indexOf("chmod 0644 \"$UNIT_PATH\"", idx);
        assert.ok(unitEnd !== -1);
        const unitSnippet = script.slice(idx, unitEnd + "chmod 0644 \"$UNIT_PATH\"".length);

        const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "sb-unit-test-"));
        try {
            const binDir = path.join(sandbox, "bin");
            fs.mkdirSync(binDir);
            const fakeStat = path.join(binDir, "stat");
            fs.writeFileSync(fakeStat, "#!/bin/sh\necho docker\n");
            fs.chmodSync(fakeStat, 0o755);

            const unitWithout = path.join(sandbox, "without.service");
            execFileSync("sh", ["-eu"], {
                input: `UNIT_PATH='${unitWithout}'\n${unitSnippet}\n`,
                env: { PATH: `${binDir}:${process.env.PATH}` },
            });
            const textWithout = fs.readFileSync(unitWithout, "utf8");
            assert.strictEqual(textWithout.includes("SupplementaryGroups=docker"), false);
            assert.ok(textWithout.includes("User=statusboard-agent"));

            // The log group is only asked for where it exists and log lines are wanted
            const fakeGetent = path.join(binDir, "getent");
            fs.writeFileSync(fakeGetent, "#!/bin/sh\nexit 0\n");
            fs.chmodSync(fakeGetent, 0o755);
            for (const [setting, expected] of [["on", true], ["off", false]]) {
                const unitLogs = path.join(sandbox, `logs-${setting}.service`);
                execFileSync("sh", ["-eu"], {
                    input: `UNIT_PATH='${unitLogs}'\n${unitSnippet}\n`,
                    env: { PATH: `${binDir}:${process.env.PATH}`, SB_LOG_TAIL: setting },
                });
                const text = fs.readFileSync(unitLogs, "utf8");
                assert.strictEqual(text.includes("SupplementaryGroups=systemd-journal"), expected);
            }

            const fakeSock = path.join(sandbox, "docker.sock");
            fs.writeFileSync(fakeSock, "");
            const unitWith = path.join(sandbox, "with.service");
            const outWith = execFileSync(
                "sh",
                ["-eu"],
                {
                    input: `UNIT_PATH='${unitWith}'\n${unitSnippet}\n`,
                    env: {
                        PATH: `${binDir}:${process.env.PATH}`,
                        SB_DOCKER_SOCKET: fakeSock,
                    },
                    encoding: "utf8",
                }
            );
            const textWith = fs.readFileSync(unitWith, "utf8");
            assert.ok(textWith.includes("SupplementaryGroups=docker"));
            assert.match(outWith, /read access to the Docker API/i);
        } finally {
            fs.rmSync(sandbox, { recursive: true, force: true });
        }
    });
});
