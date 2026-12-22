/*
 * How fast pages are for real visitors, see server/errors/web-vitals.js.
 * One row counts the visits of one hour whose value fell in one bucket. No visitor is stored.
 */
exports.up = async function (knex) {
    await knex.schema.createTable("web_vital", (table) => {
        table
            .integer("project_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("error_project")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        // Start of the hour, unix seconds
        table.integer("hour").unsigned().notNullable();
        table.string("path", 200).notNullable();
        table.string("metric", 3).notNullable();
        table.integer("bucket").unsigned().notNullable();
        table.integer("samples").unsigned().notNullable();
        table.primary(["project_id", "hour", "path", "metric", "bucket"]);
        table.index("hour");
    });
};

exports.down = async function (knex) {
    await knex.schema.dropTableIfExists("web_vital");
};
