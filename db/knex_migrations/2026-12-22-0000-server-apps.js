/*
 * Add server_app table and nullable app_id foreign key on server_event.
 */

exports.up = async function (knex) {
    await knex.schema.createTable("server_app", (table) => {
        table.increments("id");
        table
            .integer("server_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("server")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table
            .integer("project_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("server_project")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("name", 100).notNullable();
        table.string("url", 200).nullable();
        table.text("rules").notNullable();
        table.integer("priority").notNullable().defaultTo(0);
        table.datetime("created_date").notNullable().defaultTo(knex.fn.now());
        table.index(["project_id", "priority"], "server_app_order");
    });

    await knex.schema.alterTable("server_event", (table) => {
        table
            .integer("app_id")
            .unsigned()
            .nullable()
            .references("id")
            .inTable("server_app")
            .onDelete("SET NULL")
            .onUpdate("CASCADE");
    });
};

exports.down = async function (knex) {
    const hasAppId = await knex.schema.hasColumn("server_event", "app_id");
    if (hasAppId) {
        await knex.schema.alterTable("server_event", (table) => {
            table.dropForeign("app_id");
            table.dropColumn("app_id");
        });
    }
    await knex.schema.dropTableIfExists("server_app");
};
