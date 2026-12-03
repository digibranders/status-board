const { createSign } = require("node:crypto");
const axios = require("axios");

const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const TOKEN_LIFETIME_SECONDS = 3600;
const REFRESH_MARGIN_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 8 * 1000;

/**
 * Failure from Google. `code` is the FCM error code when there is one (for example UNREGISTERED for a dead device
 * token, or UNAVAILABLE), NETWORK when no answer arrived, and AUTH when the access token could not be obtained.
 */
class FcmError extends Error {
    /**
     * @param {string} code Error code
     * @param {string} message Human readable reason
     */
    constructor(code, message) {
        super(message);
        this.name = "FcmError";
        this.code = code;
    }
}

/**
 * Check the service account JSON downloaded from the Firebase console.
 * @param {string} text Contents of the JSON file
 * @returns {{project_id: string, client_email: string, private_key: string, token_uri: string}} Parsed account
 * @throws {Error} When the text is not JSON or lacks a field needed to sign requests
 */
function parseServiceAccount(text) {
    let account;
    try {
        account = JSON.parse(text);
    } catch (e) {
        throw new Error("Service account is not valid JSON");
    }

    for (const field of ["project_id", "client_email", "private_key"]) {
        if (typeof account?.[field] !== "string" || account[field] === "") {
            throw new Error(`Service account is missing ${field}`);
        }
    }

    return { ...account, token_uri: account.token_uri || DEFAULT_TOKEN_URI };
}

/**
 * @param {object} value Object to encode
 * @returns {string} base64url encoded JSON
 */
function encodeSegment(value) {
    return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/**
 * @param {object} error Error thrown by the HTTP client
 * @returns {FcmError} Error with the FCM code when the response carried one
 */
function toFcmError(error) {
    if (!error?.response) {
        return new FcmError("NETWORK", error?.message ?? "No response from FCM");
    }

    const body = error.response.data?.error;
    const detailCode = body?.details?.find((detail) => detail.errorCode)?.errorCode;
    return new FcmError(detailCode ?? body?.status ?? `HTTP_${error.response.status}`, body?.message ?? error.message);
}

/**
 * Create a client for the FCM HTTP v1 API. It signs its own access token with the service account key, so no Google
 * library is needed.
 * @param {object} options Options
 * @param {object} options.serviceAccount Result of `parseServiceAccount`
 * @param {Function} options.post axios-style post, replaceable in tests
 * @param {() => number} options.now Clock in milliseconds, replaceable in tests
 * @param {object} options.axiosConfig Extra axios config for every request, for example a proxy agent
 * @returns {{send: (body: {message: object}) => Promise<object>}} Client
 */
function createFcmClient({ serviceAccount, post = axios.post.bind(axios), now = Date.now, axiosConfig = {} }) {
    let cached = null;
    let inFlight = null;

    const requestAccessToken = async () => {
        const issuedAt = Math.floor(now() / 1000);
        const unsigned = [
            encodeSegment({ alg: "RS256", typ: "JWT" }),
            encodeSegment({
                iss: serviceAccount.client_email,
                scope: SCOPE,
                aud: serviceAccount.token_uri,
                iat: issuedAt,
                exp: issuedAt + TOKEN_LIFETIME_SECONDS,
            }),
        ].join(".");
        const signature = createSign("RSA-SHA256").update(unsigned).sign(serviceAccount.private_key, "base64url");

        const form = new URLSearchParams({
            grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
            assertion: `${unsigned}.${signature}`,
        });

        try {
            const { data } = await post(serviceAccount.token_uri, form.toString(), {
                ...axiosConfig,
                timeout: REQUEST_TIMEOUT_MS,
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
            });
            cached = { token: data.access_token, expiresAt: now() + data.expires_in * 1000 };
            return cached.token;
        } catch (e) {
            const reason = e?.response?.data?.error_description ?? e?.message ?? "Token request failed";
            throw new FcmError("AUTH", reason);
        }
    };

    const accessToken = async () => {
        if (cached && now() < cached.expiresAt - REFRESH_MARGIN_MS) {
            return cached.token;
        }
        // Share one token request between messages sent at the same moment to several devices
        inFlight ??= requestAccessToken().finally(() => {
            inFlight = null;
        });
        return inFlight;
    };

    return {
        /**
         * @param {{message: object}} body FCM v1 request body
         * @returns {Promise<object>} FCM response
         * @throws {FcmError} When FCM rejects the message
         */
        async send(body) {
            const token = await accessToken();
            try {
                const { data } = await post(
                    `https://fcm.googleapis.com/v1/projects/${serviceAccount.project_id}/messages:send`,
                    body,
                    { ...axiosConfig, timeout: REQUEST_TIMEOUT_MS, headers: { Authorization: `Bearer ${token}` } }
                );
                return data;
            } catch (e) {
                throw toFcmError(e);
            }
        },
    };
}

module.exports = {
    FcmError,
    createFcmClient,
    parseServiceAccount,
};
