import { describe, test, afterEach } from "node:test";
import assert from "node:assert";
import { createHash } from "node:crypto";
import { checkPwnedPassword } from "../../server/pwned-password";

const realFetch = globalThis.fetch;

/**
 * Replace fetch for the duration of a test
 * @param impl Fake fetch
 * @returns void
 */
function mockFetch(impl: (url: string) => Promise<Response>) {
    globalThis.fetch = ((url: string) => impl(String(url))) as typeof fetch;
}

describe("checkPwnedPassword()", () => {
    afterEach(() => {
        globalThis.fetch = realFetch;
        delete process.env.STATUS_BOARD_DISABLE_PWNED_CHECK;
    });

    test("rejects a password that is in the breach list and only sends the hash prefix", async () => {
        const sha1 = createHash("sha1").update("password123").digest("hex").toUpperCase();
        let requested = "";
        mockFetch(async (url) => {
            requested = url;
            return new Response(`0000000000000000000000000000000000A:1\n${sha1.substring(5)}:99\n`);
        });

        await assert.rejects(checkPwnedPassword("password123"), /compromised/);
        assert.strictEqual(requested, `https://api.pwnedpasswords.com/range/${sha1.substring(0, 5)}`);
    });

    test("accepts a password that is not in the breach list", async () => {
        mockFetch(async () => new Response("0000000000000000000000000000000000A:1\n"));
        await checkPwnedPassword("a-very-unique-passphrase-9f3k");
    });

    test("fails open when the service cannot be reached", async () => {
        mockFetch(async () => {
            throw new Error("getaddrinfo ENOTFOUND api.pwnedpasswords.com");
        });
        await checkPwnedPassword("password123");
    });

    test("fails open on a non-200 response", async () => {
        mockFetch(async () => new Response("denied", { status: 403 }));
        await checkPwnedPassword("password123");
    });

    test("does nothing when disabled", async () => {
        process.env.STATUS_BOARD_DISABLE_PWNED_CHECK = "1";
        mockFetch(async () => {
            throw new Error("must not be called");
        });
        await checkPwnedPassword("password123");
    });
});
