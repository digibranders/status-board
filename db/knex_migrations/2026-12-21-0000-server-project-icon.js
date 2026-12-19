/*
 * Add optional CDN icon URL column to server_project.
 */

exports.up = async function (knex) {
    await knex.schema.alterTable("server_project", (table) => {
        table.string("icon_url", 500).nullable();
    });
};

exports.down = async function (knex) {
    await knex.schema.alterTable("server_project", (table) => {
        table.dropColumn("icon_url");
    });
};
