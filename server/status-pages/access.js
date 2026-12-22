const crypto = require("node:crypto");
const { R } = require("redbean-node");
const passwordHash = require("../password-hash");
const { getSession } = require("../better-auth");
const { getSessionFromBearer } = require("../mobile/session");
const { resolveAccess } = require("../team/access");

const COOKIE_DAYS = 30;
const MIN_PASSWORD = 6;

const cookieName = (page) => `statusboard_page_${page.id}`;

/**
 * What a visitor holds after giving the password. It is derived from the stored hash, so a new password ends every
 * earlier visit without a table of sessions.
 * @param {object} page status_page row
 * @returns {string} Ticket
 */
function ticketOf(page) {
    return crypto.createHmac("sha256", page.password).update(`status-page:${page.id}`).digest("hex");
}

/**
 * @param {object} page status_page row
 * @param {?string} cookies Cookie header
 * @param {?string} authorization Authorization header of the phone app, which has no cookies
 * @returns {Promise<boolean>} Whether this visitor may see the page
 */
async function mayView(page, cookies = "", authorization = null) {
    if (!page.password) {
        return true;
    }
    const prefix = `${cookieName(page)}=`;
    const given = cookies
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(prefix));
    const expected = Buffer.from(ticketOf(page));
    const actual = Buffer.from(given?.slice(prefix.length) ?? "");
    if (actual.length === expected.length && crypto.timingSafeEqual(actual, expected)) {
        return true;
    }
    const session = cookies.includes("session_token")
        ? await getSession(cookies)
        : await getSessionFromBearer(authorization);
    const access = session && (await resolveAccess(session.user));
    return Boolean(access && !access.brands && access.role !== "notify");
}

/**
 * @param {string} slug Page slug
 * @returns {Promise<?object>} status_page row
 */
async function findPage(slug) {
    return (await R.knex("status_page").where({ slug: String(slug).toLowerCase() }).first()) ?? null;
}

/**
 * Stops visitors without the password. It must run before the response cache, which knows nothing about visitors.
 * @param {(res: object) => void} refuse Answer for a visitor who may not see the page
 * @returns {Function} Express middleware for a route with an optional :slug
 */
function guard(refuse) {
    return async (req, res, next) => {
        try {
            const page = await findPage(req.params.slug || "default");
            if (!page?.password) {
                return next();
            }
            res.set("Cache-Control", "private, no-store");
            if (await mayView(page, req.headers.cookie, req.headers.authorization)) {
                return next();
            }
            return refuse(res);
        } catch (error) {
            return next(error);
        }
    };
}

/** Guard for everything that answers with data */
const guardData = guard((res) => res.status(401).json({ status: "fail", msg: "Password required", locked: true }));

/**
 * The logo of a page with a password, which is a plain file.
 * @param {object} req Request, below /upload
 * @param {object} res Response
 * @param {Function} next Next handler
 * @returns {Promise<void>}
 */
async function guardLogo(req, res, next) {
    try {
        const id = /^\/+logo(\d+)\.png$/i.exec(decodeURIComponent(req.path))?.[1];
        const page = id ? await R.knex("status_page").where({ id: Number(id) }).first() : null;
        if (page && !(await mayView(page, req.headers.cookie))) {
            res.sendStatus(401);
            return;
        }
        next();
    } catch (error) {
        next(error);
    }
}

/**
 * @param {string} slug Page slug
 * @param {string} password What the visitor typed
 * @returns {Promise<?{name: string, value: string, maxAge: number}>} Cookie to set, null when it is wrong
 */
async function unlock(slug, password) {
    const page = await findPage(slug);
    if (!page?.password || typeof password !== "string" || !passwordHash.verify(password, page.password)) {
        return null;
    }
    return { name: cookieName(page), value: ticketOf(page), maxAge: COOKIE_DAYS * 24 * 60 * 60 * 1000 };
}

/**
 * The password column after someone saved the page form.
 * @param {?string} current Stored hash
 * @param {{hasPassword: boolean, password: string}} config Form
 * @returns {Promise<?string>} New hash, the current one when nothing was typed, or null for a page without a password
 */
async function nextPassword(current, { hasPassword, password }) {
    if (hasPassword === undefined) {
        return current;
    }
    if (!hasPassword) {
        return null;
    }
    if (!password) {
        if (!current) {
            throw new Error("Enter a password for this page");
        }
        return current;
    }
    if (String(password).length < MIN_PASSWORD) {
        throw new Error(`The page password needs at least ${MIN_PASSWORD} characters`);
    }
    return passwordHash.generate(String(password));
}

module.exports = { findPage, guard, guardData, guardLogo, mayView, nextPassword, unlock };
