/*
 * More about servers:
 * - server_finding: what is not safe on a server, such as an open database port, see server/servers/posture.js
 * - server_event.log: the last lines a unit wrote before it failed
 * - server.disks: use of each disk in the newest report
 */
exports.up = async function (knex) {
    await knex.schema.createTable("server_finding", (table) => {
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
        table.string("subject", 100).notNullable().defaultTo("");
        table.string("severity", 10).notNullable();
        // open, accepted or resolved
        table.string("state", 10).notNullable();
        table.text("data").notNullable();
        table.datetime("first_seen").notNullable();
        table.datetime("last_seen").notNullable();
        table.unique(["server_id", "kind", "subject"], { indexName: "server_finding_unique" });
    });
    await knex.schema.alterTable("server_event", (table) => {
        table.text("log").nullable();
    });
    await knex.schema.alterTable("server", (table) => {
        table.text("disks").nullable();
    });
};

exports.down = async function (knex) {
    await knex.schema.alterTable("server", (table) => {
        table.dropColumn("disks");
    });
    await knex.schema.alterTable("server_event", (table) => {
        table.dropColumn("log");
    });
    await knex.schema.dropTableIfExists("server_finding");
};
