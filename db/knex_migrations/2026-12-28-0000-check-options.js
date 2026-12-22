/*
 * Options of the newer checks, and what they record:
 * - monitor.check_options: JSON, see server/monitors/options.js
 * - job_run: one run of a scheduled job that reports to a heartbeat monitor
 * - region_sample: response time as seen from other places in the world
 * - error_event.trace_id: links an error to the check that caused it
 * - api_key.can_manage: the key may create, change and delete monitors
 */
exports.up = async function (knex) {
    await knex.schema.alterTable("monitor", (table) => {
        table.text("check_options").nullable();
    });
    await knex.schema.alterTable("api_key", (table) => {
        table.boolean("can_manage").notNullable().defaultTo(false);
    });
    await knex.schema.alterTable("error_event", (table) => {
        table.string("trace_id", 32).nullable();
        table.index("trace_id", "error_event_trace");
    });

    await knex.schema.createTable("job_run", (table) => {
        table.increments("id");
        monitorReference(table);
        table.string("status", 10).notNullable();
        table.datetime("started_at", { precision: 3 }).nullable();
        table.datetime("finished_at", { precision: 3 }).nullable();
        table.bigInteger("duration_ms").nullable();
        table.string("message", 500).notNullable().defaultTo("");
        table.index(["monitor_id", "id"], "job_run_monitor");
    });

    await knex.schema.createTable("region_sample", (table) => {
        table.increments("id");
        monitorReference(table);
        table.string("region", 2).notNullable();
        table.string("place", 150).notNullable();
        table.integer("total_ms").nullable();
        table.datetime("created_date").notNullable();
        table.index(["monitor_id", "created_date"], "region_sample_monitor");
    });
};

/**
 * @param {object} table Table builder
 * @returns {void}
 */
function monitorReference(table) {
    table
        .integer("monitor_id")
        .unsigned()
        .notNullable()
        .references("id")
        .inTable("monitor")
        .onDelete("CASCADE")
        .onUpdate("CASCADE");
}

exports.down = async function (knex) {
    await knex.schema.dropTableIfExists("region_sample");
    await knex.schema.dropTableIfExists("job_run");
    await knex.schema.alterTable("error_event", (table) => {
        table.dropIndex("trace_id", "error_event_trace");
        table.dropColumn("trace_id");
    });
    await knex.schema.alterTable("api_key", (table) => {
        table.dropColumn("can_manage");
    });
    await knex.schema.alterTable("monitor", (table) => {
        table.dropColumn("check_options");
    });
};
