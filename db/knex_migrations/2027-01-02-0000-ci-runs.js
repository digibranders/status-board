/*
 * Runner and CI run tracking:
 * - server: runner name and labels, webhook secret, and when GitHub last delivered a verified event
 * - ci_run: one row per GitHub Actions job, keyed by (server_id, job_id), with timestamps in unix seconds
 *   and the CPU, memory and host samples copied from the server series when the job completes
 */

exports.up = async function (knex) {
    await knex.schema.alterTable("server", (table) => {
        table.string("runner_name", 100).nullable();
        table.string("runner_labels", 500).nullable();
        table.text("webhook_secret").nullable();
        table.datetime("webhook_verified_at").nullable();
    });

    await knex.schema.createTable("ci_run", (table) => {
        table.increments("id");
        table
            .integer("server_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("server")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.bigInteger("job_id").notNullable();
        table.string("repo", 200).notNullable();
        table.string("workflow_name", 200).notNullable().defaultTo("");
        table.string("job_name", 200).notNullable();
        table.bigInteger("run_id").nullable();
        table.integer("run_attempt").nullable();
        table.string("head_branch", 255).nullable();
        table.string("head_sha", 40).nullable();
        table.string("html_url", 500).nullable();
        table.string("status", 20).notNullable();
        table.string("conclusion", 20).nullable();
        table.integer("queued_at").nullable();
        table.integer("started_at").nullable();
        table.integer("completed_at").nullable();
        table.float("cpu_seconds").nullable();
        table.bigInteger("mem_peak").nullable();
        table.bigInteger("mem_total").nullable();
        table.boolean("metrics_final").notNullable().defaultTo(false);
        table.text("samples", "mediumtext").nullable();
        table.text("steps", "mediumtext").nullable();
        table.unique(["server_id", "job_id"], { indexName: "ci_run_job" });
        table.index(["server_id", "started_at"], "ci_run_server_started");
        table.index(["repo", "workflow_name", "job_name", "started_at"], "ci_run_job_started");
    });
};

exports.down = async function (knex) {
    await knex.schema.dropTableIfExists("ci_run");
    await knex.schema.alterTable("server", (table) => {
        table.dropColumn("runner_name");
        table.dropColumn("runner_labels");
        table.dropColumn("webhook_secret");
        table.dropColumn("webhook_verified_at");
    });
};
