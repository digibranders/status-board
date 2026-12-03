const { auth } = require("../better-auth");

/**
 * Resolve a bearer token, as returned in the `set-auth-token` header at sign-in, to a better-auth session.
 * Used for the mobile REST routes and for the Socket.IO handshake.
 * @param {unknown} authorization Value of the Authorization header
 * @returns {Promise<?{user: object, session: object}>} The session, or null when there is no valid token
 */
async function getSessionFromBearer(authorization) {
    if (typeof authorization !== "string" || !authorization.startsWith("Bearer ")) {
        return null;
    }
    try {
        return await auth().api.getSession({ headers: new Headers({ authorization }) });
    } catch (e) {
        return null;
    }
}

module.exports = {
    getSessionFromBearer,
};
