const { describe, test } = require("node:test");
const assert = require("node:assert");
const { parseReleases } = require("../../server/check-version");

describe("parseReleases()", () => {
    test("picks the newest stable and pre-release versions and strips the v prefix", () => {
        const versions = parseReleases([
            { tag_name: "v3.1.0-beta.1", prerelease: true, draft: false },
            { tag_name: "v3.0.1", prerelease: false, draft: false },
            { tag_name: "3.0.0", prerelease: false, draft: false },
            { tag_name: "v3.1.0-beta.0", prerelease: true, draft: false },
        ]);
        assert.deepStrictEqual(versions, { slow: "3.0.1", beta: "3.1.0-beta.1" });
    });

    test("ignores drafts and tags that are not versions", () => {
        const versions = parseReleases([
            { tag_name: "v9.9.9", prerelease: false, draft: true },
            { tag_name: "nightly", prerelease: false, draft: false },
            { tag_name: "v1.2.3", prerelease: false, draft: false },
        ]);
        assert.deepStrictEqual(versions, { slow: "1.2.3", beta: null });
    });

    test("handles an unexpected response", () => {
        assert.deepStrictEqual(parseReleases(null), { slow: null, beta: null });
        assert.deepStrictEqual(parseReleases({ message: "Not Found" }), { slow: null, beta: null });
    });
});
