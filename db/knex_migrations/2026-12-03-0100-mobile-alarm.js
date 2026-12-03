/*
 * Tables for the alarm engine, which rings critical outages on a ladder until someone acknowledges:
 * - alarm_session: one run of the alarm for a user, from the first ring until it ends
 * - alarm_incident: the critical outages the alarm covers, keyed like incident_ack
 * - alarm_ring: each ring sent to a device, with the receipt the app sends back
 */
exports.up = async function (knex) {
    await knex.schema.createTable("alarm_session", (table) => {
        table.increments("id");
        table
            .string("user_id", 255)
            .notNullable()
            .references("id")
            .inTable("better_auth_user")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table
            .integer("notification_id")
            .unsigned()
            .nullable()
            .references("id")
            .inTable("notification")
            .onDelete("SET NULL")
            .onUpdate("CASCADE");
        table.datetime("started_at").notNullable();
        table.integer("stage").notNullable().defaultTo(1);
        table.datetime("next_ring_at").nullable();
        table.datetime("ended_at").nullable();
        table.string("end_reason", 20).nullable();
        table.index(["ended_at", "next_ring_at"], "alarm_session_due");
    });

    await knex.schema.createTable("alarm_incident", (table) => {
        table.increments("id");
        table
            .string("user_id", 255)
            .notNullable()
            .references("id")
            .inTable("better_auth_user")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table
            .integer("monitor_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("monitor")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("incident_key", 255).notNullable().unique();
        table.string("monitor_name", 255).notNullable();
        table.text("cause");
        table.datetime("opened_at").notNullable();
        table.datetime("resolved_at").nullable();
        table.datetime("muted_at").nullable();
        table.index("user_id", "alarm_incident_user_id");
    });

    await knex.schema.createTable("alarm_ring", (table) => {
        table.increments("id");
        table
            .integer("session_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("alarm_session")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table
            .integer("device_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("mobile_device")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.integer("stage").notNullable();
        table.string("form", 10).notNullable();
        table.datetime("sent_at").notNullable();
        table.datetime("received_at").nullable();
        table.datetime("fallback_at").nullable();
        table.index(["session_id", "stage"], "alarm_ring_session_stage");
    });
};

exports.down = async function (knex) {
    await knex.schema.dropTableIfExists("alarm_ring");
    await knex.schema.dropTableIfExists("alarm_incident");
    await knex.schema.dropTableIfExists("alarm_session");
};
