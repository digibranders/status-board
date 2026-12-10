/*
 * Tables for error tracking:
 * - error_project: one per app, holds the public DSN key and the hashed source map upload token
 * - error_issue: a group of identical errors
 * - error_event: the stored occurrences of an issue (the newest ones only, see server/errors/store.js)
 * - error_issue_user: distinct affected users per issue, as hashes
 * - error_artifact: uploaded source maps, found by Debug ID
 */
exports.up = async function (knex) {
    await knex.schema.createTable("error_project", (table) => {
        table.increments("id");
        table
            .string("user_id", 255)
            .notNullable()
            .references("id")
            .inTable("better_auth_user")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("name", 150).notNullable();
        table.string("slug", 100).notNullable().unique();
        table.string("public_key", 32).notNullable().unique();
        table.string("token_hash", 64);
        table
            .integer("monitor_id")
            .unsigned()
            .nullable()
            .references("id")
            .inTable("monitor")
            .onDelete("SET NULL")
            .onUpdate("CASCADE");
        table.text("notification_ids");
        table.datetime("created_date").notNullable().defaultTo(knex.fn.now());
    });

    await knex.schema.createTable("error_issue", (table) => {
        table.increments("id");
        table
            .integer("project_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("error_project")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("fingerprint", 64).notNullable();
        table.string("title", 500).notNullable();
        table.string("culprit", 500).notNullable().defaultTo("");
        table.string("level", 10).notNullable().defaultTo("error");
        table.string("platform", 30).notNullable().defaultTo("");
        table.string("environment", 100).notNullable().defaultTo("");
        table.string("first_release", 200).notNullable().defaultTo("");
        table.string("last_release", 200).notNullable().defaultTo("");
        table.string("status", 12).notNullable().defaultTo("unresolved");
        table.boolean("regressed").notNullable().defaultTo(false);
        table.integer("event_count").unsigned().notNullable().defaultTo(0);
        table.datetime("first_seen").notNullable();
        table.datetime("last_seen").notNullable();
        table.unique(["project_id", "fingerprint"], { indexName: "error_issue_fingerprint" });
        table.index(["project_id", "status", "last_seen"], "error_issue_list");
    });

    await knex.schema.createTable("error_event", (table) => {
        table.increments("id");
        table
            .integer("issue_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("error_issue")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.integer("project_id").unsigned().notNullable();
        table.string("event_id", 32).notNullable();
        // MariaDB's plain text type stops at 64 KB, and an event with breadcrumbs can be larger
        table.text("data", "mediumtext").notNullable();
        table.datetime("received_at").notNullable();
        table.index(["issue_id", "id"], "error_event_issue");
        table.index("received_at", "error_event_received");
        table.index(["project_id", "id"], "error_event_project");
    });

    await knex.schema.createTable("error_issue_user", (table) => {
        table.increments("id");
        table
            .integer("issue_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("error_issue")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("user_hash", 32).notNullable();
        table.unique(["issue_id", "user_hash"], { indexName: "error_issue_user_unique" });
    });

    await knex.schema.createTable("error_artifact", (table) => {
        table.increments("id");
        table
            .integer("project_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("error_project")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("debug_id", 36).notNullable();
        table.string("release", 200).notNullable().defaultTo("");
        table.datetime("created_date").notNullable().defaultTo(knex.fn.now());
        table.unique(["project_id", "debug_id"], { indexName: "error_artifact_debug_id" });
    });
};

exports.down = async function (knex) {
    await knex.schema.dropTableIfExists("error_artifact");
    await knex.schema.dropTableIfExists("error_issue_user");
    await knex.schema.dropTableIfExists("error_event");
    await knex.schema.dropTableIfExists("error_issue");
    await knex.schema.dropTableIfExists("error_project");
};
