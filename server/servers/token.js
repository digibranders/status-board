const crypto = require("node:crypto");

const TOKEN_PREFIX = "sbs_";
const TOKEN_PATTERN = /^sbs_[A-Za-z0-9_-]{20,}$/;

/**
 * Generate a new server ingest token.
 * @returns {string} Raw bearer token
 */
function generateToken() {
    return TOKEN_PREFIX + crypto.randomBytes(32).toString("base64url");
}

/**
 * Hash a token for storage and constant-shape lookup.
 * @param {string} token Raw token
 * @returns {string} SHA-256 hex digest
 */
function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

module.exports = {
    TOKEN_PATTERN,
    generateToken,
    hashToken,
};
