/*
 * Add server_workload.job: true for timer-triggered or one-shot units that are not running between runs.
 * Jobs are not required workloads, so a finished job does not make its project look down.
 */

exports.up = async function (knex) {
    const hasJob = await knex.schema.hasColumn("server_workload", "job");
    if (!hasJob) {
        await knex.schema.alterTable("server_workload", (table) => {
            table.boolean("job").notNullable().defaultTo(false);
        });
    }
};

exports.down = async function (knex) {
    const hasJob = await knex.schema.hasColumn("server_workload", "job");
    if (hasJob) {
        await knex.schema.alterTable("server_workload", (table) => {
            table.dropColumn("job");
        });
    }
};
