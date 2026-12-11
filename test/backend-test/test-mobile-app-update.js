// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const express = require("express");

const TestDB = require("../mock-testdb");
const { auth } = require("../../server/better-auth");
const { createMobileRouter } = require("../../server/routers/mobile-router");
const { createAppUpdateChecker, isNewerVersion, pickLatestAppRelease, CACHE_MS } = require("../../server/mobile/app-update");
const { buildUpdateSpec, buildAndroidMessage, presentationFor } = require("../../server/mobile/push-payload");

const password = "Board-Test-8f4Q2xR9p";

/**
 * @param {string} tag Release tag
 * @param {object[]} assets Release assets
 * @param {object} extra Fields merged into the release
 * @returns {object} A GitHub release as the releases API returns it
 */
function release(tag, assets, extra = {}) {
    return {
        tag_name: tag,
        html_url: `https://github.com/digibranders/status-board/releases/tag/${tag}`,
        body: `Changes in ${tag}`,
        draft: false,
        prerelease: false,
        assets,
        ...extra,
    };
}

/**
 * @param {string} version Version the APK is for
 * @returns {object[]} Assets for an app release: the APK and its checksum
 */
function appAssets(version) {
    return [
        { name: `status-board-${version}.apk`, browser_download_url: `https://example.test/${version}/app.apk` },
        { name: `status-board-${version}.apk.sha256`, browser_download_url: `https://example.test/${version}/app.sha256` },
    ];
}

describe("isNewerVersion", () => {
    test("compares numbers, not text, so 1.10.0 is newer than 1.9.2", () => {
        assert.strictEqual(isNewerVersion("1.10.0", "1.9.2"), true);
    });

    test("is false for the same version and for an older one", () => {
        assert.strictEqual(isNewerVersion("1.2.0", "1.2.0"), false);
        assert.strictEqual(isNewerVersion("1.2.0", "1.3.0"), false);
    });

    test("is false when either side is not a version", () => {
        assert.strictEqual(isNewerVersion("latest", "1.0.0"), false);
        assert.strictEqual(isNewerVersion("1.0.0", ""), false);
    });
});

describe("pickLatestAppRelease", () => {
    test("picks the highest app-v release with an APK and checksum, skipping other tags", () => {
        const releases = [
            release("v9.0.0", appAssets("9.0.0")),
            release("app-v1.9.2", appAssets("1.9.2")),
            release("app-v1.10.0", appAssets("1.10.0"), { body: "Faster alerts" }),
            release("app-v1.11.0", appAssets("1.11.0"), { draft: true }),
            release("app-v1.12.0-beta.1", appAssets("1.12.0-beta.1"), { prerelease: true }),
        ];

        assert.deepStrictEqual(pickLatestAppRelease(releases), {
            version: "1.10.0",
            apkUrl: "https://example.test/1.10.0/app.apk",
            sha256Url: "https://example.test/1.10.0/app.sha256",
            releaseUrl: "https://github.com/digibranders/status-board/releases/tag/app-v1.10.0",
            notes: "Faster alerts",
        });
    });

    test("skips a release that has no checksum asset", () => {
        const releases = [release("app-v2.0.0", [appAssets("2.0.0")[0]])];
        assert.strictEqual(pickLatestAppRelease(releases), null);
    });

    test("returns null for an empty or non-array list", () => {
        assert.strictEqual(pickLatestAppRelease([]), null);
        assert.strictEqual(pickLatestAppRelease(null), null);
    });
});

/**
 * Builds a checker whose GitHub, clock, settings and push are all fakes, and records what it did.
 * @param {object} overrides Replacements for any dependency
 * @returns {{checker: ReturnType<typeof createAppUpdateChecker>, state: object}} The checker and its fake state
 */
function fakeChecker(overrides = {}) {
    const state = {
        now: 1_000_000,
        fetches: 0,
        releases: [release("app-v1.0.0", appAssets("1.0.0"))],
        fetchError: null,
        announced: null,
        saves: [],
        sends: [],
        users: ["user-a", "user-b"],
        failSendFor: null,
    };
    const checker = createAppUpdateChecker({
        fetchReleases: async () => {
            state.fetches += 1;
            if (state.fetchError) {
                throw state.fetchError;
            }
            return state.releases;
        },
        now: () => state.now,
        loadAnnounced: async () => state.announced,
        saveAnnounced: async (version) => {
            state.saves.push(version);
            state.announced = version;
        },
        listUserIds: async () => state.users,
        sendToUser: async (userId, spec) => {
            if (userId === state.failSendFor) {
                throw new Error("No phone is registered.");
            }
            state.sends.push({ userId, spec });
        },
        ...overrides,
    });
    return { checker, state };
}

describe("app update checker cache", () => {
    test("fetches once for calls inside the hour, then again after it", async () => {
        const { checker, state } = fakeChecker();
        await checker.getLatest();
        state.now += CACHE_MS - 1;
        await checker.getLatest();
        assert.strictEqual(state.fetches, 1);
        state.now += 1;
        await checker.getLatest();
        assert.strictEqual(state.fetches, 2);
    });

    test("keeps the last good value when GitHub fails, and waits an hour before asking again", async () => {
        const { checker, state } = fakeChecker();
        const good = await checker.getLatest();
        assert.strictEqual(good.version, "1.0.0");

        state.fetchError = new Error("rate limited");
        state.now += CACHE_MS;
        assert.strictEqual((await checker.getLatest()).version, "1.0.0");
        assert.strictEqual(state.fetches, 2);

        assert.strictEqual((await checker.getLatest()).version, "1.0.0");
        assert.strictEqual(state.fetches, 2);
    });

    test("returns null when GitHub has never answered", async () => {
        const { checker, state } = fakeChecker();
        state.fetchError = new Error("offline");
        assert.strictEqual(await checker.getLatest(), null);
    });
});

describe("app update announcement", () => {
    test("remembers the first version it sees without pushing it", async () => {
        const { checker, state } = fakeChecker();
        await checker.checkAndAnnounce();
        assert.deepStrictEqual(state.saves, ["1.0.0"]);
        assert.deepStrictEqual(state.sends, []);
    });

    test("sends one update notice to each user when a newer version appears", async () => {
        const { checker, state } = fakeChecker();
        await checker.checkAndAnnounce();

        state.releases = [release("app-v1.1.0", appAssets("1.1.0"))];
        state.now += CACHE_MS;
        await checker.checkAndAnnounce();

        assert.deepStrictEqual(
            state.sends.map((send) => send.userId),
            ["user-a", "user-b"]
        );
        assert.strictEqual(state.sends[0].spec.type, "notice");
        assert.strictEqual(state.sends[0].spec.payload.kind, "update");
        assert.strictEqual(state.sends[0].spec.payload.version, "1.1.0");
    });

    test("does not push the same version twice", async () => {
        const { checker, state } = fakeChecker();
        state.announced = "1.0.0";
        await checker.checkAndAnnounce();
        await checker.checkAndAnnounce();
        assert.deepStrictEqual(state.sends, []);
    });

    test("saves the version before sending, and keeps going when one user's push fails", async () => {
        const order = [];
        const { checker, state } = fakeChecker({
            saveAnnounced: async (version) => {
                order.push(`save ${version}`);
                state.announced = version;
            },
            sendToUser: async (userId) => {
                order.push(`send ${userId}`);
                if (userId === "user-a") {
                    throw new Error("No phone is registered.");
                }
            },
        });
        state.announced = "0.9.0";
        await checker.checkAndAnnounce();
        assert.deepStrictEqual(order, ["save 1.0.0", "send user-a", "send user-b"]);
    });
});

describe("update notice payload", () => {
    test("is a notice that carries the version and does not ring", () => {
        const spec = buildUpdateSpec("1.4.0");
        assert.strictEqual(spec.type, "notice");
        assert.strictEqual(spec.ring, false);
        assert.deepStrictEqual(spec.payload, { v: 2, type: "notice", ring: false, kind: "update", version: "1.4.0" });
        assert.strictEqual(presentationFor(spec).channel, "notices");
    });

    test("is sent to Android as data with the payload in the body, so an older app reads it as a plain notice", () => {
        const message = buildAndroidMessage({ platform: "android", push_token: "t" }, buildUpdateSpec("1.4.0"));
        assert.strictEqual(message.message.data.channelId, "notices");
        assert.strictEqual(JSON.parse(message.message.data.body).kind, "update");
    });
});

describe("GET /api/mobile/app-update", () => {
    let server;
    let base;
    const testDb = new TestDB("./data/test-mobile-app-update");

    before(async () => {
        await testDb.create();
        const app = express();
        app.use(
            createMobileRouter({
                appUpdate: {
                    getLatest: async () => ({
                        version: "1.4.0",
                        apkUrl: "https://example.test/app.apk",
                        sha256Url: "https://example.test/app.sha256",
                        releaseUrl: "https://example.test/release",
                        notes: "Notes",
                    }),
                },
            })
        );
        await new Promise((resolve) => {
            server = app.listen(0, "127.0.0.1", resolve);
        });
        base = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
        await testDb.destroy();
    });

    test("refuses a request that is not signed in", async () => {
        const response = await fetch(`${base}/api/mobile/app-update`);
        assert.strictEqual(response.status, 401);
    });

    test("returns the latest release to a signed in phone", async () => {
        const realFetch = globalThis.fetch;
        globalThis.fetch = async () => {
            throw new Error("offline");
        };
        const username = "updater";
        try {
            await auth().api.createUser({
                body: { name: username, email: `${username}@noreply.status-board.internal`, password, role: "admin", data: { username } },
            });
        } finally {
            globalThis.fetch = realFetch;
        }
        const signedIn = await auth().api.signInUsername({ body: { username, password }, asResponse: true });
        const token = signedIn.headers.get("set-auth-token");

        const response = await fetch(`${base}/api/mobile/app-update`, { headers: { Authorization: `Bearer ${token}` } });
        const body = await response.json();
        assert.strictEqual(response.status, 200);
        assert.strictEqual(body.version, "1.4.0");
        assert.strictEqual(body.apkUrl, "https://example.test/app.apk");
    });
});
