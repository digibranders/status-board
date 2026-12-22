const { R } = require("redbean-node");

const MAX_VIEWS = 50;
const MAX_VALUE_LENGTH = 200;
const FIELDS = [
    "status",
    "projectId",
    "environment",
    "hours",
    "sort",
    "trend",
    "search",
    "assigneeId",
    "release",
    "view",
    "layout",
];

/**
 * @param {string} accountId Whose views
 * @returns {Promise<{id: number, name: string, query: object}[]>} Saved views by name
 */
async function listViews(accountId) {
    const rows = await R.knex("error_view").where({ account_id: accountId }).orderBy("name").orderBy("id");
    return rows.map(({ id, name, query }) => ({ id, name, query: JSON.parse(query) }));
}

/**
 * Save the filters of the error list. A name that exists is replaced.
 * @param {string} accountId Whose view
 * @param {{name: string, query: object}} input Name and address parameters
 * @returns {Promise<void>}
 * @throws {Error} When the name is missing or there are too many views
 */
async function saveView(accountId, input) {
    const name = String(input?.name ?? "").trim();
    if (!name || name.length > 60) {
        throw new Error("A name needs 1 to 60 characters");
    }
    const query = Object.fromEntries(
        FIELDS.filter((field) => typeof input.query?.[field] === "string").map((field) => [
            field,
            input.query[field].slice(0, MAX_VALUE_LENGTH),
        ])
    );
    const values = { name, query: JSON.stringify(query) };
    const views = await listViews(accountId);
    const same = views.find((view) => view.name === name);
    if (same) {
        await R.knex("error_view").where({ id: same.id }).update(values);
        return;
    }
    if (views.length >= MAX_VIEWS) {
        throw new Error(`You can save ${MAX_VIEWS} views. Delete one first.`);
    }
    await R.knex("error_view").insert({ ...values, account_id: accountId });
}

/**
 * @param {string} accountId Whose view
 * @param {number} id View
 * @returns {Promise<void>}
 */
async function deleteView(accountId, id) {
    await R.knex("error_view")
        .where({ account_id: accountId, id: Number(id) || 0 })
        .delete();
}

module.exports = { deleteView, listViews, saveView };
