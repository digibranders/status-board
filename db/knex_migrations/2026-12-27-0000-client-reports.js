/*
 * What clients see:
 * - status_page: 90-day bars and email sign-up. `password` exists since the first version and is used from now on.
 * - incident.state and incident_update: an update on a status page grows as a thread
 * - status_page_subscriber: people who asked for updates by email
 * - brand_report: the uptime promise and the monthly report of one brand
 */
exports.up = async function (knex) {
    await knex.schema.alterTable("status_page", (table) => {
        table.boolean("show_daily_bars").notNullable().defaultTo(true);
        table.boolean("allow_subscribe").notNullable().defaultTo(false);
    });

    await knex.schema.alterTable("incident", (table) => {
        // Empty for updates from before this column
        table.string("state", 20).notNullable().defaultTo("");
    });

    await knex.schema.createTable("incident_update", (table) => {
        table.increments("id");
        table
            .integer("incident_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("incident")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("state", 20).notNullable();
        table.text("body").notNullable();
        table.datetime("created_date").notNullable();
        table.index(["incident_id", "id"], "incident_update_incident");
    });

    await knex.schema.createTable("status_page_subscriber", (table) => {
        table.increments("id");
        table
            .integer("status_page_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("status_page")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("email", 254).notNullable();
        table.string("token", 64).notNullable().unique();
        table.datetime("confirmed_at").nullable();
        table.datetime("sent_at").notNullable();
        table.unique(["status_page_id", "email"], { indexName: "subscriber_page_email" });
    });

    await knex.schema.createTable("brand_report", (table) => {
        table.increments("id");
        table
            .string("user_id", 255)
            .notNullable()
            .references("id")
            .inTable("better_auth_user")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("brand", 100).notNullable();
        table.text("monitor_ids").notNullable();
        table.text("error_project_ids").notNullable();
        table.decimal("target", 6, 3).notNullable();
        table.integer("warn_percent").notNullable();
        table.text("emails").notNullable();
        table.boolean("send_monthly").notNullable().defaultTo(false);
        table.string("token", 64).notNullable().unique();
        table.string("last_sent_month", 7).notNullable().defaultTo("");
        table.string("warned_month", 7).notNullable().defaultTo("");
        table.unique(["user_id", "brand"], { indexName: "brand_report_brand" });
    });
};

exports.down = async function (knex) {
    await knex.schema.dropTable("brand_report");
    await knex.schema.dropTable("status_page_subscriber");
    await knex.schema.dropTable("incident_update");
    await knex.schema.alterTable("incident", (table) => {
        table.dropColumn("state");
    });
    await knex.schema.alterTable("status_page", (table) => {
        table.dropColumn("show_daily_bars");
        table.dropColumn("allow_subscribe");
    });
};
