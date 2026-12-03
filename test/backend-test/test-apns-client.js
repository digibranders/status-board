const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const http2 = require("node:http2");
const { generateKeyPairSync, createVerify } = require("node:crypto");

const { createApnsClient, parseApnsConfig, ApnsError } = require("../../server/mobile/apns");

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const keyP8 = privateKey.export({ type: "pkcs8", format: "pem" });

const rsaKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });

const config = { keyP8, keyId: "ABC123DEFG", teamId: "TEAM123456", bundleId: "com.digibranders.statusboard", production: false };

describe("createApnsClient()", () => {
    let server;
    let authority;
    let requests;
    let sessions;

    before(async () => {
        requests = [];
        sessions = 0;
        server = http2.createServer((req, res) => {
            const chunks = [];
            req.on("data", (chunk) => chunks.push(chunk));
            req.on("end", () => {
                const path = req.headers[":path"];
                requests.push({ path, headers: req.headers, body: Buffer.concat(chunks).toString() });
                if (path.endsWith("/gone")) {
                    res.writeHead(410, { "content-type": "application/json" });
                    res.end(JSON.stringify({ reason: "Unregistered" }));
                } else if (path.endsWith("/bad")) {
                    res.writeHead(400, { "content-type": "application/json" });
                    res.end(JSON.stringify({ reason: "BadDeviceToken" }));
                } else if (path.endsWith("/html")) {
                    res.writeHead(500, { "content-type": "text/html" });
                    res.end("<html>oops</html>");
                } else {
                    res.writeHead(200, { "apns-id": "11111111-2222-3333-4444-555555555555" });
                    res.end();
                }
            });
        });
        server.on("session", () => {
            sessions++;
        });
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        authority = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
    });

    const send = (client, token, extra = {}) =>
        client.send({ token, headers: { "apns-topic": config.bundleId, "apns-push-type": "alert", "apns-priority": "10" }, body: { aps: { alert: "x" } }, ...extra });

    test("signs an ES256 provider token with the key id and team id", async () => {
        const client = createApnsClient({ config, authority });
        await send(client, "tok-1");
        client.close();

        const auth = requests.at(-1).headers.authorization;
        assert.match(auth, /^bearer /);
        const [header, claims, signature] = auth.slice("bearer ".length).split(".");
        assert.deepStrictEqual(JSON.parse(Buffer.from(header, "base64url")), { alg: "ES256", kid: "ABC123DEFG" });
        const body = JSON.parse(Buffer.from(claims, "base64url"));
        assert.strictEqual(body.iss, "TEAM123456");
        assert.ok(Math.abs(body.iat - Date.now() / 1000) < 10);

        const verifier = createVerify("SHA256");
        verifier.update(`${header}.${claims}`);
        assert.ok(verifier.verify({ key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url")));
    });

    test("posts the JSON body to the device path with the caller's headers", async () => {
        const client = createApnsClient({ config, authority });
        const result = await send(client, "tok-2");
        client.close();

        const request = requests.at(-1);
        assert.strictEqual(request.path, "/3/device/tok-2");
        assert.strictEqual(request.headers["apns-topic"], "com.digibranders.statusboard");
        assert.strictEqual(request.headers["apns-push-type"], "alert");
        assert.strictEqual(request.headers["apns-priority"], "10");
        assert.strictEqual(request.headers["content-type"], "application/json");
        assert.deepStrictEqual(JSON.parse(request.body), { aps: { alert: "x" } });
        assert.strictEqual(result.apnsId, "11111111-2222-3333-4444-555555555555");
    });

    test("reuses the provider token until it is nearly an hour old, then signs a new one", async () => {
        let clock = 1_000_000_000_000;
        const client = createApnsClient({ config, authority, now: () => clock });

        await send(client, "a");
        const first = requests.at(-1).headers.authorization;
        clock += 30 * 60 * 1000;
        await send(client, "b");
        assert.strictEqual(requests.at(-1).headers.authorization, first);

        clock += 25 * 60 * 1000;
        await send(client, "c");
        assert.notStrictEqual(requests.at(-1).headers.authorization, first);
        client.close();
    });

    test("keeps one connection for several sends", async () => {
        const before = sessions;
        const client = createApnsClient({ config, authority });

        await Promise.all([send(client, "p1"), send(client, "p2"), send(client, "p3")]);
        client.close();

        assert.strictEqual(sessions - before, 1);
    });

    test("reports a dead device token as Unregistered so the caller can delete it", async () => {
        const client = createApnsClient({ config, authority });

        await assert.rejects(send(client, "gone"), (error) => error instanceof ApnsError && error.code === "Unregistered");
        client.close();
    });

    test("keeps a device token from changing the request path", async () => {
        const client = createApnsClient({ config, authority });
        await send(client, "a/b?c#d");
        client.close();

        assert.strictEqual(requests.at(-1).path, "/3/device/a%2Fb%3Fc%23d");
    });

    test("keeps Apple's reason as the code for other rejections", async () => {
        const client = createApnsClient({ config, authority });

        await assert.rejects(send(client, "bad"), (error) => error.code === "BadDeviceToken");
        client.close();
    });

    test("falls back to the HTTP status when the error body is not JSON", async () => {
        const client = createApnsClient({ config, authority });

        await assert.rejects(send(client, "html"), (error) => error.code === "HTTP_500");
        client.close();
    });

    test("uses the NETWORK code when the server cannot be reached", async () => {
        const client = createApnsClient({ config, authority: "http://127.0.0.1:1" });

        await assert.rejects(send(client, "x"), (error) => error.code === "NETWORK");
        client.close();
    });

    test("picks the sandbox or production host from the config", () => {
        const refuse = (url) => {
            throw new Error(url);
        };
        const sandbox = createApnsClient({ config: { ...config, production: false }, connect: refuse });
        const production = createApnsClient({ config: { ...config, production: true }, connect: refuse });

        return Promise.all([
            assert.rejects(send(sandbox, "x"), /api\.sandbox\.push\.apple\.com/),
            assert.rejects(send(production, "x"), /https:\/\/api\.push\.apple\.com/),
        ]);
    });
});

describe("parseApnsConfig()", () => {
    const valid = { keyP8, keyId: "ABC123DEFG", teamId: "TEAM123456", bundleId: "com.digibranders.statusboard", production: true };

    test("accepts the details from the Apple developer portal", () => {
        assert.deepStrictEqual(parseApnsConfig(valid), valid);
    });

    test("defaults to the sandbox environment and trims whitespace", () => {
        const parsed = parseApnsConfig({ ...valid, production: undefined, keyId: " ABC123DEFG ", bundleId: " com.digibranders.statusboard " });

        assert.strictEqual(parsed.production, false);
        assert.strictEqual(parsed.keyId, "ABC123DEFG");
        assert.strictEqual(parsed.bundleId, "com.digibranders.statusboard");
    });

    for (const [name, change, message] of [
        ["a key that is not a private key", { keyP8: "not a key" }, /\.p8/],
        ["a private key block that is not a key", { keyP8: "-----BEGIN PRIVATE KEY-----\nbm9wZQ==\n-----END PRIVATE KEY-----" }, /could not be read/],
        ["a key that is not an EC key", { keyP8: rsaKey }, /could not be read/],
        ["a key id that is not 10 characters", { keyId: "short" }, /Key ID/],
        ["a team id that is not 10 characters", { teamId: "x" }, /Team ID/],
        ["a bundle id that is not reverse domain", { bundleId: "statusboard" }, /Bundle ID/],
    ]) {
        test(`rejects ${name}`, () => {
            assert.throws(() => parseApnsConfig({ ...valid, ...change }), message);
        });
    }
});
