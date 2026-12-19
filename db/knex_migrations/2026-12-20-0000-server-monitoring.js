/*
 * Tables for server and per-project resource monitoring:
 * - server: registered VPS hosts, hashed ingest token, linked monitor, latest facts/software/snapshot
 * - server_project: priority-ordered workload matching rules per server
 * - server_workload: registry of seen workloads per server (tracks required vs retired)
 * - server_metric: 30s, 5m, and 1h resource series for host, unassigned, and project scopes
 * - server_event: restarts, OOM kills, status transitions, and agent up/down events
 */

exports.up = async function (knex) {
    await knex.schema.createTable("server", (table) => {
        table.increments("id");
        table
            .string("user_id", 255)
            .notNullable()
            .references("id")
            .inTable("better_auth_user")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("name", 100).notNullable();
        table.string("token_hash", 64).notNullable().unique();
        table
            .integer("monitor_id")
            .unsigned()
            .nullable()
            .references("id")
            .inTable("monitor")
            .onDelete("SET NULL")
            .onUpdate("CASCADE");
        table.string("agent_version", 32).notNullable().defaultTo("");
        table.text("facts", "mediumtext").nullable();
        table.text("software", "mediumtext").nullable();
        table.text("snapshot", "mediumtext").nullable();
        table.datetime("last_seen").nullable();
        table.integer("last_seq").notNullable().defaultTo(0);
        table.datetime("created_date").notNullable().defaultTo(knex.fn.now());
    });

    await knex.schema.createTable("server_project", (table) => {
        table.increments("id");
        table
            .integer("server_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("server")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("name", 100).notNullable();
        table.text("rules").notNullable();
        table.integer("priority").notNullable().defaultTo(0);
        table
            .integer("monitor_id")
            .unsigned()
            .nullable()
            .references("id")
            .inTable("monitor")
            .onDelete("SET NULL")
            .onUpdate("CASCADE");
        table
            .integer("error_project_id")
            .unsigned()
            .nullable()
            .references("id")
            .inTable("error_project")
            .onDelete("SET NULL")
            .onUpdate("CASCADE");
        table.datetime("created_date").notNullable().defaultTo(knex.fn.now());
        table.index(["server_id", "priority"], "server_project_order");
    });

    await knex.schema.createTable("server_workload", (table) => {
        table.increments("id");
        table
            .integer("server_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("server")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("kind", 20).notNullable();
        table.string("name", 200).notNullable();
        table.datetime("first_seen").notNullable();
        table.datetime("last_seen").notNullable();
        table.boolean("retired").notNullable().defaultTo(false);
        table.unique(["server_id", "kind", "name"], { indexName: "server_workload_unique" });
    });

    await knex.schema.createTable("server_metric", (table) => {
        table
            .integer("server_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("server")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.integer("scope").notNullable();
        table.integer("res").notNullable();
        table.integer("ts").notNullable();
        table.integer("cpu").notNullable().defaultTo(0);
        table.bigInteger("mem").notNullable().defaultTo(0);
        table.bigInteger("io_read").notNullable().defaultTo(0);
        table.bigInteger("io_write").notNullable().defaultTo(0);
        table.bigInteger("net_rx").nullable();
        table.bigInteger("net_tx").nullable();
        table.float("load1").nullable();
        table.bigInteger("mem_total").nullable();
        table.bigInteger("swap_used").nullable();
        table.bigInteger("disk_used").nullable();
        table.bigInteger("disk_total").nullable();
        table.primary(["server_id", "scope", "res", "ts"]);
    });

    await knex.schema.createTable("server_event", (table) => {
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
            .nullable()
            .references("id")
            .inTable("server_project")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.integer("ts").notNullable();
        table.string("kind", 20).notNullable();
        table.string("detail", 300).notNullable().defaultTo("");
        table.index(["server_id", "ts"], "server_event_server_ts");
    });
};

exports.down = async function (knex) {
    await knex.schema.dropTableIfExists("server_event");
    await knex.schema.dropTableIfExists("server_metric");
    await knex.schema.dropTableIfExists("server_workload");
    await knex.schema.dropTableIfExists("server_project");
    await knex.schema.dropTableIfExists("server");
};
