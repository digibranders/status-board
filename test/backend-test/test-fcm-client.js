const { describe, test } = require("node:test");
const assert = require("node:assert");
const { generateKeyPairSync, createVerify } = require("node:crypto");

const { createFcmClient, FcmError, parseServiceAccount } = require("../../server/mobile/fcm");

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

const serviceAccount = {
    type: "service_account",
    project_id: "kestrel-alerts",
    client_email: "push@kestrel-alerts.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
    token_uri: "https://oauth2.googleapis.com/token",
};

/**
 * Fake of the axios post used by the client. Records every call.
 * @param {object} options Options
 * @param {Function} options.onFcm Replaces the default successful FCM answer
 * @returns {{post: Function, calls: object[]}} Fake and its recorded calls
 */
function fakeHttp({ onFcm } = {}) {
    const calls = [];
    const post = async (url, data, config) => {
        calls.push({ url, data, config });
        if (url === serviceAccount.token_uri) {
            return { data: { access_token: `ya29.token-${calls.length}`, expires_in: 3600 } };
        }
        if (onFcm) {
            return onFcm(url, data, config);
        }
        return { data: { name: "projects/kestrel-alerts/messages/0:1" } };
    };
    return { post, calls };
}

describe("createFcmClient()", () => {
    test("signs an RS256 assertion for the messaging scope and exchanges it for an access token", async () => {
        const http = fakeHttp();
        await createFcmClient({ serviceAccount, post: http.post }).send({ message: { token: "t" } });

        const tokenCall = http.calls[0];
        const form = new URLSearchParams(tokenCall.data);
        assert.strictEqual(form.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");

        const [header, claims, signature] = form.get("assertion").split(".");
        assert.strictEqual(JSON.parse(Buffer.from(header, "base64url")).alg, "RS256");

        const body = JSON.parse(Buffer.from(claims, "base64url"));
        assert.strictEqual(body.iss, serviceAccount.client_email);
        assert.strictEqual(body.aud, serviceAccount.token_uri);
        assert.strictEqual(body.scope, "https://www.googleapis.com/auth/firebase.messaging");
        assert.ok(body.exp - body.iat <= 3600);

        const verifier = createVerify("RSA-SHA256");
        verifier.update(`${header}.${claims}`);
        assert.ok(verifier.verify(publicKey, Buffer.from(signature, "base64url")));
    });

    test("posts the message to the project's FCM v1 endpoint with the bearer token", async () => {
        const http = fakeHttp();
        const message = { message: { token: "device-1", data: { a: "b" } } };
        await createFcmClient({ serviceAccount, post: http.post }).send(message);

        const fcmCall = http.calls[1];
        assert.strictEqual(fcmCall.url, "https://fcm.googleapis.com/v1/projects/kestrel-alerts/messages:send");
        assert.strictEqual(fcmCall.config.headers.Authorization, "Bearer ya29.token-1");
        assert.deepStrictEqual(fcmCall.data, message);
    });

    test("reuses the access token until it is about to expire, then fetches a new one", async () => {
        const http = fakeHttp();
        let clock = 1_000_000;
        const client = createFcmClient({ serviceAccount, post: http.post, now: () => clock });

        await client.send({ message: {} });
        await client.send({ message: {} });
        assert.strictEqual(http.calls.filter((c) => c.url === serviceAccount.token_uri).length, 1);

        clock += 3600 * 1000;
        await client.send({ message: {} });
        assert.strictEqual(http.calls.filter((c) => c.url === serviceAccount.token_uri).length, 2);
    });

    test("reports a dead device token as UNREGISTERED so the caller can delete it", async () => {
        const http = fakeHttp({
            onFcm: () => {
                const error = new Error("Request failed with status code 404");
                error.response = {
                    status: 404,
                    data: { error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } },
                };
                throw error;
            },
        });

        await assert.rejects(
            createFcmClient({ serviceAccount, post: http.post }).send({ message: { token: "gone" } }),
            (error) => error instanceof FcmError && error.code === "UNREGISTERED"
        );
    });

    test("keeps the FCM status as the code for other failures", async () => {
        const http = fakeHttp({
            onFcm: () => {
                const error = new Error("Request failed with status code 503");
                error.response = { status: 503, data: { error: { status: "UNAVAILABLE", message: "try later" } } };
                throw error;
            },
        });

        await assert.rejects(
            createFcmClient({ serviceAccount, post: http.post }).send({ message: {} }),
            (error) => error.code === "UNAVAILABLE" && /try later/.test(error.message)
        );
    });

    test("uses the NETWORK code when no response arrives", async () => {
        const http = fakeHttp({
            onFcm: () => {
                throw new Error("getaddrinfo ENOTFOUND fcm.googleapis.com");
            },
        });

        await assert.rejects(
            createFcmClient({ serviceAccount, post: http.post }).send({ message: {} }),
            (error) => error.code === "NETWORK"
        );
    });
});

describe("parseServiceAccount()", () => {
    test("accepts the JSON downloaded from Firebase", () => {
        assert.strictEqual(parseServiceAccount(JSON.stringify(serviceAccount)).project_id, "kestrel-alerts");
    });

    test("rejects text that is not JSON", () => {
        assert.throws(() => parseServiceAccount("not json"), /not valid JSON/);
    });

    test("rejects JSON that lacks the fields needed to sign a request", () => {
        assert.throws(() => parseServiceAccount(JSON.stringify({ project_id: "x" })), /client_email/);
    });
});
