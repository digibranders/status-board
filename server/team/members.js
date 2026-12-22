const { R } = require("redbean-node");
const { auth } = require("../better-auth");
const { toSqlDateTime } = require("../mobile/time");
const { ROLES, listBrandNames } = require("./access");

const USERNAME = /^[a-z0-9._]{3,30}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

/**
 * @param {{role: string, brands: ?string[]}} input Form
 * @param {string} ownerId Owner
 * @returns {Promise<{role: string, brands: ?string}>} Columns
 * @throws {Error} When the role or a brand does not exist
 */
async function permissions({ role, brands }, ownerId) {
    if (!ROLES.includes(role)) {
        throw new Error(`Invalid role, expected one of ${ROLES.join(", ")}`);
    }
    if (role === "admin" || brands === null || brands === undefined) {
        return { role, brands: null };
    }
    const known = await listBrandNames(ownerId);
    // An empty list must never turn into "everything"
    if (!Array.isArray(brands) || brands.length === 0 || brands.some((name) => !known.includes(name))) {
        throw new Error("Choose at least one brand that exists");
    }
    return { role, brands: JSON.stringify([...new Set(brands)].sort()) };
}

/**
 * @param {string} ownerId Owner
 * @returns {Promise<object[]>} The owner, then everyone on the team
 */
async function listTeam(ownerId) {
    const owner = await R.knex("better_auth_user").where({ id: ownerId }).first("id", "name", "username", "email");
    const rows = await R.knex("team_member as t")
        .join("better_auth_user as u", "u.id", "t.user_id")
        .where("t.owner_id", ownerId)
        .orderBy("u.name")
        .select("u.id", "u.name", "u.username", "u.email", "u.twoFactorEnabled", "t.role", "t.brands");
    return [
        ...(owner ? [{ ...owner, role: "admin", brands: null, isOwner: true }] : []),
        ...rows.map((row) => ({
            id: row.id,
            name: row.name,
            username: row.username,
            email: row.email,
            role: row.role,
            brands: row.brands ? JSON.parse(row.brands) : null,
            twoFactor: Boolean(row.twoFactorEnabled),
            isOwner: false,
        })),
    ];
}

/**
 * Create an account for someone and put it on the team.
 * @param {string} ownerId Owner
 * @param {object} input Form
 * @param {string} input.name Name
 * @param {string} input.username Username to sign in with
 * @param {string} input.email Email address, optional
 * @param {string} input.password First password
 * @param {string} input.role Role
 * @param {?string[]} input.brands Brands, null for everything
 * @returns {Promise<string>} Account id
 */
async function addMember(ownerId, input) {
    const name = String(input?.name ?? "").trim();
    const username = String(input?.username ?? "").trim().toLowerCase();
    const email = String(input?.email ?? "").trim().toLowerCase() || `${username}@noreply.statusboard.internal`;
    const password = typeof input?.password === "string" ? input.password : "";
    if (!name || name.length > 100) {
        throw new Error("A name needs 1 to 100 characters");
    }
    if (!USERNAME.test(username)) {
        throw new Error("A username needs 3 to 30 letters, numbers, dots or underscores");
    }
    if (!EMAIL.test(email) || email.length > 255) {
        throw new Error("Enter a valid email address");
    }
    if (password.length < MIN_PASSWORD || password.length > 128) {
        throw new Error(`The password needs ${MIN_PASSWORD} to 128 characters`);
    }
    const columns = await permissions(input, ownerId);
    if (await R.knex("better_auth_user").where({ username }).orWhere({ email }).first("id")) {
        throw new Error("This username or email address is already in use");
    }

    // The role "user" gives no rights by itself: without the row below the account cannot do anything
    const { user } = await auth().api.createUser({ body: { name, email, password, role: "user", data: { username } } });
    await R.knex("team_member").insert({
        ...columns,
        user_id: user.id,
        owner_id: ownerId,
        created_date: toSqlDateTime(new Date()),
    });
    return user.id;
}

/**
 * @param {string} ownerId Owner
 * @param {string} userId Account
 * @returns {Promise<void>}
 * @throws {Error} When the account is not on this team
 */
async function requireMember(ownerId, userId) {
    const row = await R.knex("team_member").where({ owner_id: ownerId, user_id: String(userId) }).first();
    if (!row) {
        throw new Error("Person not found");
    }
}

/**
 * @param {string} ownerId Owner
 * @param {string} userId Account
 * @param {{role: string, brands: ?string[]}} input New role and brands
 * @returns {Promise<void>}
 */
async function editMember(ownerId, userId, input) {
    await requireMember(ownerId, userId);
    await R.knex("team_member").where({ user_id: String(userId) }).update(await permissions(input ?? {}, ownerId));
}

/**
 * Delete an account with everything that lets it in: sessions, phones and tokens.
 * @param {string} ownerId Owner
 * @param {string} userId Account
 * @returns {Promise<void>}
 */
async function removeMember(ownerId, userId) {
    await requireMember(ownerId, userId);
    const id = String(userId);
    const hasTokens = await R.knex.schema.hasTable("mcp_oauth_token");
    await R.knex.transaction(async (trx) => {
        await trx("better_auth_session").where({ userId: id }).delete();
        await trx("mobile_device").where({ account_id: id }).delete();
        await trx("error_view").where({ account_id: id }).delete();
        if (hasTokens) {
            await trx("mcp_oauth_token").where({ user_id: id }).delete();
        }
        await trx("better_auth_twoFactor").where({ userId: id }).delete();
        await trx("better_auth_account").where({ userId: id }).delete();
        await trx("better_auth_user").where({ id }).delete();
        await trx("team_member").where({ user_id: id }).delete();
    });
}

module.exports = { addMember, editMember, listTeam, removeMember };
