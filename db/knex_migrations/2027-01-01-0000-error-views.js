/*
 * Views of the error list that someone saved under a name, see server/errors/views.js
 */
exports.up = async function (knex) {
    await knex.schema.createTable("error_view", (table) => {
        table.increments("id");
        table.string("account_id", 255).notNullable().index("error_view_account_id");
        table.string("name", 60).notNullable();
        // JSON object with the address parameters of the list
        table.text("query").notNullable();
    });
};

exports.down = async function (knex) {
    await knex.schema.dropTableIfExists("error_view");
};
