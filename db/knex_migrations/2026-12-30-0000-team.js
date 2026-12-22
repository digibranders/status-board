/*
 * More people on one Statusboard, see docs/superpowers/specs/2026-12-22-team-roles.md
 * - team_member: whose data an account works on, its role, and the brands it is limited to
 * - audit_log: who changed what
 * - mobile_device.account_id: whose phone it is. user_id stays the owner of the monitors
 */
exports.up = async function (knex) {
    await knex.schema.createTable("team_member", (table) => {
        table.string("user_id", 255).primary();
        table.string("owner_id", 255).notNullable().index("team_member_owner_id");
        // admin, member, viewer or notify
        table.string("role", 10).notNullable();
        // JSON list of brand names, null for everything
        table.text("brands").nullable();
        table.datetime("created_date").notNullable();
    });
    await knex.schema.createTable("audit_log", (table) => {
        table.increments("id");
        table.string("owner_id", 255).notNullable();
        table.string("actor_id", 255).notNullable();
        table.string("actor_name", 255).notNullable();
        table.string("action", 50).notNullable();
        table.string("target", 255).notNullable().defaultTo("");
        table.datetime("created_date").notNullable();
        table.index(["owner_id", "id"], "audit_log_owner_id");
    });
    await knex.schema.alterTable("mobile_device", (table) => {
        table.string("account_id", 255).nullable();
    });
    await knex("mobile_device").update({ account_id: knex.ref("user_id") });
};

exports.down = async function (knex) {
    await knex.schema.alterTable("mobile_device", (table) => {
        table.dropColumn("account_id");
    });
    await knex.schema.dropTableIfExists("audit_log");
    await knex.schema.dropTableIfExists("team_member");
};
