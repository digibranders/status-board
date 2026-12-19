/*
 * error_project.github_repo: the repository auto-fix fixes for this project, as owner/repo.
 * Empty means the repository set on the auto-fix channel is used.
 */
exports.up = async function (knex) {
    const has = await knex.schema.hasColumn("error_project", "github_repo");
    if (!has) {
        await knex.schema.alterTable("error_project", (table) => {
            table.string("github_repo", 200).notNullable().defaultTo("");
        });
    }
};

exports.down = async function (knex) {
    const has = await knex.schema.hasColumn("error_project", "github_repo");
    if (has) {
        await knex.schema.alterTable("error_project", (table) => {
            table.dropColumn("github_repo");
        });
    }
};
