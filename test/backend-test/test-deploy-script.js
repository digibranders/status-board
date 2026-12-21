const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCRIPT = path.resolve(__dirname, "../../deploy/deploy.sh");
const TAG = `sha-${"a".repeat(40)}`;
const TOKEN = "ghs_unit_test_token_value";

const DOCKER_STUB = `#!/usr/bin/env bash
echo "docker $*" >> "$STUB_LOG"
case "$1" in
  login) cat > /dev/null; echo "$DOCKER_CONFIG" >> "$STUB_LOG.configs" ;;
  image) echo "sha256:new" ;;
  inspect)
    case "$*" in
      *Health*)
        ups=$(cat "$STUB_STATE/ups" 2>/dev/null || echo 0)
        if [ -n "\${STUB_FAIL_FIRST:-}" ] && [ "$ups" = "1" ]; then echo unhealthy; else echo healthy; fi ;;
      *) echo "\${STUB_OLD_ID-sha256:old}" ;;
    esac ;;
  compose)
    case "$*" in
      *" up "*)
        ups=$(cat "$STUB_STATE/ups" 2>/dev/null || echo 0)
        echo $((ups + 1)) > "$STUB_STATE/ups"
        if [ "$ups" = "0" ]; then touch "$SB_DEPLOY_DIR/data/migrated.flag"; fi ;;
    esac ;;
esac
exit 0
`;

/**
 * Create an isolated deploy folder with stub binaries.
 * @returns {{dir: string, bin: string, state: string, log: string}} Paths used by one test
 */
function makeSandbox() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "sb-deploy-"));
    const dir = path.join(root, "statusboard");
    const bin = path.join(root, "bin");
    const state = path.join(root, "state");
    for (const d of [dir, bin, state, path.join(dir, "data")]) {
        fs.mkdirSync(d, { recursive: true });
    }
    fs.writeFileSync(path.join(dir, "compose.yml"), "services: {}\n");
    fs.writeFileSync(path.join(dir, "data", "statusboard.db"), "original");
    fs.writeFileSync(path.join(bin, "docker"), DOCKER_STUB, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "curl"), "#!/usr/bin/env bash\nexit 0\n", { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "sleep"), "#!/usr/bin/env bash\nexit 0\n", { mode: 0o755 });
    return { root, dir, bin, state, log: path.join(root, "docker.log") };
}

/**
 * Run deploy.sh in a sandbox.
 * @param {object} box Sandbox from makeSandbox
 * @param {{tag?: string, token?: string, env?: Record<string, string>}} options Run options
 * @returns {import("node:child_process").SpawnSyncReturns<string>} Process result
 */
function runDeploy(box, { tag = TAG, token = TOKEN, env = {} } = {}) {
    return spawnSync("bash", [SCRIPT, tag], {
        input: token,
        encoding: "utf8",
        env: {
            PATH: `${box.bin}:${process.env.PATH}`,
            HOME: box.root,
            SB_DEPLOY_DIR: box.dir,
            SB_MIN_FREE_KB: "0",
            SB_HEALTH_TIMEOUT: "1",
            STUB_LOG: box.log,
            STUB_STATE: box.state,
            ...env,
        },
    });
}

/**
 * @param {object} box Sandbox
 * @returns {string[]} Docker stub calls in order
 */
function dockerCalls(box) {
    return fs.existsSync(box.log) ? fs.readFileSync(box.log, "utf8").trim().split("\n") : [];
}

// The script runs on the Linux server and the stubs are bash, so Windows runners cannot exercise it
describe("deploy/deploy.sh", { skip: process.platform === "win32" }, () => {
    const boxes = [];
    const sandbox = () => {
        const box = makeSandbox();
        boxes.push(box);
        return box;
    };
    after(() => {
        for (const box of boxes) {
            fs.rmSync(box.root, { recursive: true, force: true });
        }
    });
    before(() => assert.ok(fs.existsSync(SCRIPT)));

    test("rejects a tag that is not a full commit sha and touches nothing", () => {
        const box = sandbox();
        for (const bad of ["edge", "latest", "sha-abc", `sha-${"A".repeat(40)}`, `${TAG}; rm -rf /`]) {
            const res = runDeploy(box, { tag: bad });
            assert.notStrictEqual(res.status, 0, bad);
        }
        assert.deepStrictEqual(dockerCalls(box), []);
        assert.strictEqual(fs.readFileSync(path.join(box.dir, "data", "statusboard.db"), "utf8"), "original");
    });

    test("requires a registry token on stdin", () => {
        const box = sandbox();
        const res = runDeploy(box, { token: "" });
        assert.notStrictEqual(res.status, 0);
        assert.deepStrictEqual(dockerCalls(box), []);
    });

    test("deploys in order, backs up data and never persists the token", () => {
        const box = sandbox();
        const res = runDeploy(box);
        assert.strictEqual(res.status, 0, res.stderr);

        const calls = dockerCalls(box).map((c) => c.replace(/\s+/g, " "));
        const index = (needle) => calls.findIndex((c) => c.includes(needle));
        assert.ok(index("login ghcr.io") >= 0);
        assert.ok(index("login") < index("pull ghcr.io/digibranders/statusboard:" + TAG));
        assert.ok(index("pull") < index(" stop statusboard"));
        assert.ok(index(" stop statusboard") < index("tag ghcr.io/digibranders/statusboard:" + TAG + " statusboard:local"));
        assert.ok(index("statusboard:local") < index(" up -d statusboard"));
        assert.ok(calls.some((c) => c.endsWith("tag sha256:old statusboard:previous")));

        const backups = fs.readdirSync(box.dir).filter((n) => n.startsWith("data.bak-deploy-"));
        assert.strictEqual(backups.length, 1);
        assert.strictEqual(fs.readFileSync(path.join(box.dir, backups[0], "statusboard.db"), "utf8"), "original");
        assert.ok(fs.existsSync(path.join(box.dir, "data", "migrated.flag")), "new version keeps its data");

        const leaked = [fs.readFileSync(box.log, "utf8"), fs.readFileSync(path.join(box.dir, "deploy.log"), "utf8"), res.stdout, res.stderr];
        assert.ok(leaked.every((text) => !text.includes(TOKEN)), "token must not appear in logs or output");
        for (const cfg of fs.readFileSync(`${box.log}.configs`, "utf8").trim().split("\n")) {
            assert.ok(!fs.existsSync(cfg), "temporary docker config is removed");
        }
        assert.ok(!fs.existsSync(path.join(box.dir, ".deploy.lock")), "lock is released");
    });

    test("does nothing when the same image is already running", () => {
        const box = sandbox();
        const res = runDeploy(box, { env: { STUB_OLD_ID: "sha256:new" } });
        assert.strictEqual(res.status, 0, res.stderr);
        assert.ok(!dockerCalls(box).some((c) => c.includes("compose")));
        assert.strictEqual(fs.readdirSync(box.dir).filter((n) => n.startsWith("data.bak-")).length, 0);
    });

    test("rolls back data and image when the new version is unhealthy", () => {
        const box = sandbox();
        const res = runDeploy(box, { env: { STUB_FAIL_FIRST: "1" } });
        assert.notStrictEqual(res.status, 0);
        assert.match(res.stderr, /rolled back/);

        assert.ok(!fs.existsSync(path.join(box.dir, "data", "migrated.flag")), "restored data has no migration from the failed version");
        assert.strictEqual(fs.readFileSync(path.join(box.dir, "data", "statusboard.db"), "utf8"), "original");
        const failed = fs.readdirSync(box.dir).filter((n) => n.startsWith("data.failed-"));
        assert.strictEqual(failed.length, 1, "failed data is kept for inspection");
        assert.ok(fs.existsSync(path.join(box.dir, failed[0], "migrated.flag")));

        const calls = dockerCalls(box).map((c) => c.replace(/\s+/g, " "));
        assert.ok(calls.some((c) => c.endsWith("tag statusboard:previous statusboard:local")));
        assert.strictEqual(calls.filter((c) => c.includes(" up -d statusboard")).length, 2);
    });

    test("refuses to run while another deploy holds the lock and leaves that lock alone", () => {
        const box = sandbox();
        fs.mkdirSync(path.join(box.dir, ".deploy.lock"));
        const res = runDeploy(box);
        assert.notStrictEqual(res.status, 0);
        assert.match(res.stderr, /another deploy is running/);
        assert.ok(fs.existsSync(path.join(box.dir, ".deploy.lock")));
        assert.deepStrictEqual(dockerCalls(box), []);
    });

    test("keeps only the newest backups and never deletes other folders", () => {
        const box = sandbox();
        const now = Date.now() / 1000;
        for (let i = 1; i <= 6; i++) {
            const dir = path.join(box.dir, `data.bak-deploy-2020010${i}-000000`);
            fs.mkdirSync(dir);
            fs.utimesSync(dir, now - 86400 * (10 - i), now - 86400 * (10 - i));
        }
        fs.mkdirSync(path.join(box.dir, "data.bak-seed-manual"));
        const res = runDeploy(box, { env: { SB_KEEP_BACKUPS: "2" } });
        assert.strictEqual(res.status, 0, res.stderr);
        const left = fs.readdirSync(box.dir).filter((n) => n.startsWith("data.bak-deploy-"));
        assert.strictEqual(left.length, 2);
        assert.ok(fs.existsSync(path.join(box.dir, "data.bak-seed-manual")));
    });
});
