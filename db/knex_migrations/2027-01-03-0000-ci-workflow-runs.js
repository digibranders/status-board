/*
 * GitHub style run view:
 * - server.github_token: encrypted read-only token, used to read live steps and job logs
 * - ci_workflow_run: what GitHub shows about a whole workflow run (title, number, who started it). ci_run holds its jobs.
 *   Rows come from the workflow_run webhook, which can arrive before or after the job events. Times in unix seconds.
 */

exports.up = async function (knex) {
    await knex.schema.alterTable("server", (table) => {
        table.text("github_token").nullable();
    });

    await knex.schema.createTable("ci_workflow_run", (table) => {
        table.increments("id");
        table
            .integer("server_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("server")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.bigInteger("run_id").notNullable();
        table.integer("run_attempt").notNullable().defaultTo(1);
        table.string("repo", 200).notNullable();
        table.string("title", 500).nullable();
        table.integer("run_number").nullable();
        table.string("event", 50).nullable();
        table.string("actor", 100).nullable();
        table.integer("pr_number").nullable();
        table.string("status", 20).notNullable();
        table.string("conclusion", 20).nullable();
        table.integer("created_at").notNullable();
        table.unique(["server_id", "run_id"], { indexName: "ci_workflow_run_unique" });
    });

    await knex.schema.alterTable("ci_run", (table) => {
        table.index(["run_id"], "ci_run_run_id");
    });
};

exports.down = async function (knex) {
    await knex.schema.alterTable("ci_run", (table) => {
        table.dropIndex(["run_id"], "ci_run_run_id");
    });
    await knex.schema.dropTableIfExists("ci_workflow_run");
    await knex.schema.alterTable("server", (table) => {
        table.dropColumn("github_token");
    });
};
