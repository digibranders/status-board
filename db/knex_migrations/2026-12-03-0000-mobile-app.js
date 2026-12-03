/*
 * Tables for the mobile app:
 * - mobile_device: phones that receive push alerts
 * - incident_ack: acknowledgement and snooze state of an outage, keyed like the incidents the clients derive
 * - notification_delivery: what happened when an alert was sent to a channel
 * Also adds monitor.severity, which decides whether a down alert rings the phone.
 */
exports.up = async function (knex) {
    await knex.schema.createTable("mobile_device", (table) => {
        table.increments("id");
        table
            .string("user_id", 255)
            .notNullable()
            .references("id")
            .inTable("better_auth_user")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("platform", 10).notNullable();
        table.string("push_token", 512).notNullable().unique();
        table.string("device_name", 255).notNullable().defaultTo("Phone");
        table.string("app_version", 50);
        table.string("os_version", 50);
        table.text("capabilities");
        table.boolean("enabled").notNullable().defaultTo(true);
        table.datetime("last_seen_at");
        table.datetime("last_push_ok_at");
        table.datetime("created_date").notNullable().defaultTo(knex.fn.now());
        table.index("user_id", "mobile_device_user_id");
    });

    await knex.schema.createTable("incident_ack", (table) => {
        table.increments("id");
        table
            .integer("monitor_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("monitor")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("incident_key", 255).notNullable().unique();
        table
            .string("user_id", 255)
            .nullable()
            .references("id")
            .inTable("better_auth_user")
            .onDelete("SET NULL")
            .onUpdate("CASCADE");
        table.datetime("acked_at");
        table.datetime("snoozed_until");
    });

    await knex.schema.createTable("notification_delivery", (table) => {
        table.increments("id");
        table
            .integer("notification_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("notification")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table
            .integer("monitor_id")
            .unsigned()
            .nullable()
            .references("id")
            .inTable("monitor")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("incident_key", 255).notNullable().defaultTo("");
        table.string("kind", 20).notNullable();
        table.string("status", 10).notNullable();
        table.text("error");
        table.integer("latency_ms").notNullable().defaultTo(0);
        table.datetime("created_date").notNullable().defaultTo(knex.fn.now());
        table.index(["incident_key"], "notification_delivery_incident");
        table.index(["monitor_id", "created_date"], "notification_delivery_monitor_time");
    });

    await knex.schema.alterTable("monitor", (table) => {
        table.string("severity", 10).notNullable().defaultTo("normal");
    });
};

exports.down = async function (knex) {
    await knex.schema.alterTable("monitor", (table) => {
        table.dropColumn("severity");
    });
    await knex.schema.dropTableIfExists("notification_delivery");
    await knex.schema.dropTableIfExists("incident_ack");
    await knex.schema.dropTableIfExists("mobile_device");
};
