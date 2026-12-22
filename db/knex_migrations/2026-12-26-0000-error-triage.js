/*
 * Working through errors:
 * - error_issue: priority, assignee, how long an ignored issue stays ignored, resolved in the next release
 * - error_alias: fingerprints that were merged into another issue
 * - error_release: versions of an app and when they were deployed
 * - error_rule: which channels hear about which errors
 * - error_feedback: what users wrote in the feedback form of an app
 */
exports.up = async function (knex) {
    const reference = (table, column, target) =>
        table
            .integer(column)
            .unsigned()
            .notNullable()
            .references("id")
            .inTable(target)
            .onDelete("CASCADE")
            .onUpdate("CASCADE");

    await knex.schema.alterTable("error_issue", (table) => {
        table.string("priority", 6).notNullable().defaultTo("medium");
        table.boolean("escalating").notNullable().defaultTo(false);
        table.string("assignee_id", 255).nullable();
        table.datetime("ignore_until").nullable();
        table.integer("ignore_at_count").unsigned().nullable();
        table.boolean("ignore_until_escalating").notNullable().defaultTo(false);
        // The release that still has the bug when an issue was resolved "in the next release"
        table.string("resolved_release", 200).nullable();
    });
    await knex("error_issue").where({ level: "fatal" }).update({ priority: "high" });
    await knex("error_issue").whereNotIn("level", ["fatal", "error"]).update({ priority: "low" });

    await knex.schema.createTable("error_alias", (table) => {
        table.increments("id");
        reference(table, "project_id", "error_project");
        reference(table, "issue_id", "error_issue");
        table.string("fingerprint", 64).notNullable();
        table.string("title", 500).notNullable().defaultTo("");
        table.unique(["project_id", "fingerprint"], { indexName: "error_alias_fingerprint" });
    });

    await knex.schema.createTable("error_release", (table) => {
        table.increments("id");
        reference(table, "project_id", "error_project");
        table.string("version", 200).notNullable();
        table.string("commit_sha", 40).notNullable().defaultTo("");
        table.datetime("first_seen").notNullable();
        table.datetime("deployed_at").nullable();
        table.unique(["project_id", "version"], { indexName: "error_release_version" });
    });

    // The versions seen so far, oldest first, so that "the next release" has something to compare with
    const seen = await knex("error_issue")
        .whereNot("last_release", "")
        .groupBy("project_id", "last_release")
        .select("project_id", "last_release as version")
        .min({ first_seen: "last_seen" })
        .orderBy("first_seen");
    for (const row of seen) {
        await knex("error_release").insert(row);
    }

    await knex.schema.createTable("error_rule", (table) => {
        table.increments("id");
        reference(table, "project_id", "error_project");
        table.string("name", 100).notNullable();
        table.text("definition").notNullable();
    });

    await knex.schema.createTable("error_feedback", (table) => {
        table.increments("id");
        reference(table, "project_id", "error_project");
        table
            .integer("issue_id")
            .unsigned()
            .nullable()
            .references("id")
            .inTable("error_issue")
            .onDelete("SET NULL")
            .onUpdate("CASCADE");
        table.string("name", 100).notNullable().defaultTo("");
        table.string("email", 200).notNullable().defaultTo("");
        table.text("message").notNullable();
        table.string("url", 500).notNullable().defaultTo("");
        table.datetime("created_date").notNullable();
        table.index("created_date", "error_feedback_created");
    });
};

exports.down = async function (knex) {
    for (const table of ["error_feedback", "error_rule", "error_release", "error_alias"]) {
        await knex.schema.dropTableIfExists(table);
    }
    await knex.schema.alterTable("error_issue", (table) => {
        for (const column of [
            "priority",
            "escalating",
            "assignee_id",
            "ignore_until",
            "ignore_at_count",
            "ignore_until_escalating",
            "resolved_release",
        ]) {
            table.dropColumn(column);
        }
    });
};
