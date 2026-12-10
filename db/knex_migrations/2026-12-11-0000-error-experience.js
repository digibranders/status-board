/*
 * What the error pages show beyond the first version:
 * - error_project.platform and alert_mode, chosen when the project is created
 * - error_issue.error_type, error_value and handled, so the list can show them without opening an event
 * - error_stat: events per issue per hour, for charts. Stored events are trimmed, these counts are not.
 * - error_activity: what happened to an issue, and notes written on it
 */
exports.up = async function (knex) {
    await knex.schema.alterTable("error_project", (table) => {
        table.string("platform", 20).notNullable().defaultTo("");
        table.string("alert_mode", 10).notNullable().defaultTo("new");
    });

    await knex.schema.alterTable("error_issue", (table) => {
        table.string("error_type", 200).notNullable().defaultTo("");
        table.string("error_value", 500).notNullable().defaultTo("");
        table.boolean("handled").notNullable().defaultTo(true);
    });

    await knex.schema.createTable("error_stat", (table) => {
        table.increments("id");
        table
            .integer("issue_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("error_issue")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        // Hours since 1970
        table.integer("hour").unsigned().notNullable();
        table.integer("events").unsigned().notNullable().defaultTo(0);
        table.unique(["issue_id", "hour"], { indexName: "error_stat_hour" });
    });

    await knex.schema.createTable("error_activity", (table) => {
        table.increments("id");
        table
            .integer("issue_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("error_issue")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("kind", 20).notNullable();
        table.string("note", 2000).notNullable().defaultTo("");
        table.datetime("created_date").notNullable();
        table.index(["issue_id", "id"], "error_activity_issue");
    });
};

exports.down = async function (knex) {
    await knex.schema.dropTableIfExists("error_activity");
    await knex.schema.dropTableIfExists("error_stat");
    await knex.schema.alterTable("error_issue", (table) => {
        table.dropColumn("error_type");
        table.dropColumn("error_value");
        table.dropColumn("handled");
    });
    await knex.schema.alterTable("error_project", (table) => {
        table.dropColumn("platform");
        table.dropColumn("alert_mode");
    });
};
