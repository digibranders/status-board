const http2 = require("node:http2");
const { createPrivateKey, createSign } = require("node:crypto");

const PRODUCTION_AUTHORITY = "https://api.push.apple.com";
const SANDBOX_AUTHORITY = "https://api.sandbox.push.apple.com";

/** Apple wants a provider token refreshed no sooner than 20 minutes and no later than 60 minutes after it was made */
const TOKEN_LIFETIME_MS = 50 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8 * 1000;

/**
 * Failure from APNs. `code` is Apple's reason, such as Unregistered for a dead device token or BadDeviceToken, or
 * HTTP_<status> when the answer had no reason, or NETWORK when no answer arrived.
 */
class ApnsError extends Error {
    /**
     * @param {string} code Reason code
     * @param {string} message Human readable reason
     */
    constructor(code, message) {
        super(message);
        this.name = "ApnsError";
        this.code = code;
    }
}

/**
 * Check the details of the APNs key created in the Apple developer portal.
 * @param {object} input Key contents and identifiers
 * @param {string} input.keyP8 Contents of the AuthKey_XXXXXXXXXX.p8 file
 * @param {string} input.keyId The 10 character key id
 * @param {string} input.teamId The 10 character Apple team id
 * @param {string} input.bundleId Bundle id of the app, which APNs calls the topic
 * @param {boolean} input.production True for TestFlight and App Store builds, false for development builds
 * @returns {{keyP8: string, keyId: string, teamId: string, bundleId: string, production: boolean}} Checked config
 * @throws {Error} With a message that can be shown to the admin
 */
function parseApnsConfig(input) {
    const keyP8 = typeof input?.keyP8 === "string" ? input.keyP8 : "";
    if (!keyP8.includes("BEGIN PRIVATE KEY")) {
        throw new Error("Paste the contents of the .p8 key file from Apple");
    }

    // Apple signs with an EC key. A key that does not parse would otherwise fail on the first alert, as a network error.
    try {
        if (createPrivateKey(keyP8).asymmetricKeyType !== "ec") {
            throw new Error("not an EC key");
        }
    } catch {
        throw new Error("The .p8 key could not be read. Paste the whole file, including the BEGIN and END lines");
    }

    const keyId = String(input.keyId ?? "").trim();
    if (!/^[A-Z0-9]{10}$/.test(keyId)) {
        throw new Error("Key ID must be 10 letters and digits");
    }
    const teamId = String(input.teamId ?? "").trim();
    if (!/^[A-Z0-9]{10}$/.test(teamId)) {
        throw new Error("Team ID must be 10 letters and digits");
    }
    const bundleId = String(input.bundleId ?? "").trim();
    if (!/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(bundleId)) {
        throw new Error("Bundle ID must look like com.example.app");
    }

    return { keyP8, keyId, teamId, bundleId, production: input.production === true };
}

/**
 * Create a client for the APNs HTTP/2 provider API. It signs its own provider token and keeps one connection open,
 * so no Apple library is needed.
 * @param {object} options Options
 * @param {object} options.config Result of `parseApnsConfig`
 * @param {string} options.authority Replaces the Apple host, for tests
 * @param {() => number} options.now Clock in milliseconds, replaceable in tests
 * @param {Function} options.connect Opens an HTTP/2 session, replaceable in tests
 * @returns {{send: Function, close: Function}} Client
 */
function createApnsClient({
    config,
    authority = config.production ? PRODUCTION_AUTHORITY : SANDBOX_AUTHORITY,
    now = Date.now,
    connect = http2.connect,
}) {
    let session = null;
    let cached = null;

    const providerToken = () => {
        if (cached && now() - cached.at < TOKEN_LIFETIME_MS) {
            return cached.token;
        }
        const unsigned = [
            Buffer.from(JSON.stringify({ alg: "ES256", kid: config.keyId })).toString("base64url"),
            Buffer.from(JSON.stringify({ iss: config.teamId, iat: Math.floor(now() / 1000) })).toString("base64url"),
        ].join(".");
        const signature = createSign("SHA256")
            .update(unsigned)
            .sign({ key: config.keyP8, dsaEncoding: "ieee-p1363" }, "base64url");
        cached = { token: `${unsigned}.${signature}`, at: now() };
        return cached.token;
    };

    const openSession = () => {
        if (session && !session.closed && !session.destroyed) {
            return session;
        }
        const opened = connect(authority);
        const forget = () => {
            if (session === opened) {
                session = null;
            }
        };
        opened.on("error", forget);
        opened.on("close", forget);
        // An idle connection must never keep the server from shutting down
        opened.unref();
        session = opened;
        return opened;
    };

    return {
        /**
         * @param {object} message Message to send
         * @param {string} message.token APNs device token
         * @param {Record<string, string>} message.headers apns-topic, apns-push-type and the other apns headers
         * @param {object} message.body JSON body, including `aps`
         * @returns {Promise<{apnsId: ?string}>} Apple's id for the notification
         * @throws {ApnsError} When APNs rejects the notification or cannot be reached
         */
        send({ token, headers = {}, body }) {
            return new Promise((resolve, reject) => {
                let request;
                try {
                    request = openSession().request({
                        ":method": "POST",
                        // The token comes from a client, so it must not be able to add path segments or a query
                        ":path": `/3/device/${encodeURIComponent(token)}`,
                        authorization: `bearer ${providerToken()}`,
                        "content-type": "application/json",
                        ...headers,
                    });
                } catch (e) {
                    reject(new ApnsError("NETWORK", e.message));
                    return;
                }

                let status = 0;
                let apnsId = null;
                const chunks = [];

                request.setTimeout(REQUEST_TIMEOUT_MS, () => {
                    request.close(http2.constants.NGHTTP2_CANCEL);
                    reject(new ApnsError("NETWORK", "APNs did not answer in time"));
                });
                request.on("response", (responseHeaders) => {
                    status = responseHeaders[":status"];
                    apnsId = responseHeaders["apns-id"] ?? null;
                });
                request.on("data", (chunk) => chunks.push(chunk));
                request.on("end", () => {
                    if (status === 200) {
                        resolve({ apnsId });
                        return;
                    }
                    let reason = `HTTP_${status}`;
                    try {
                        reason = JSON.parse(Buffer.concat(chunks).toString()).reason ?? reason;
                    } catch {
                        // An error page instead of JSON keeps the HTTP status as the reason
                    }
                    reject(new ApnsError(reason, `APNs rejected the notification: ${reason}`));
                });
                request.on("error", (e) => reject(new ApnsError("NETWORK", e.message)));
                // A stream that closes without an answer, for example a refused connection, would otherwise never settle
                request.on("close", () => reject(new ApnsError("NETWORK", "The connection to APNs closed")));
                request.end(JSON.stringify(body));
            });
        },

        close() {
            session?.close();
            session = null;
        },
    };
}

module.exports = {
    ApnsError,
    createApnsClient,
    parseApnsConfig,
};
