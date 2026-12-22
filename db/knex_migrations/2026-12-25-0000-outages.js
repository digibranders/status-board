/*
 * Stored outages, so an incident keeps its evidence, notes and alert history:
 * - outage: one row per time a monitor went down or became slow. `incident` already belongs to status pages.
 * - outage_event: the timeline
 * - escalation_policy: who is told, in which order
 * outage_key is "<monitor id>@<start time>", the id that incident_ack, the phone app and the API already use.
 */
/**
 * Outages from before this table: every Down beat that follows something else, until the next Up beat.
 * @param {object} knex Knex
 * @returns {Promise<void>}
 */
async function backfill(knex) {
    const events = await knex("heartbeat")
        .where("important", true)
        .whereIn("status", [0, 1])
        .orderBy(["monitor_id", "time"])
        .select("monitor_id", "status", "time", "msg");
    const severities = new Map((await knex("monitor").select("id", "severity")).map((row) => [row.id, row.severity]));
    const rows = [];
    let open = null;
    for (const event of events) {
        if (open && open.monitor_id !== event.monitor_id) {
            open = null;
        }
        if (event.status === 0 && !open) {
            open = {
                outage_key: `${event.monitor_id}@${event.time}`,
                monitor_id: event.monitor_id,
                cause: event.msg || "",
                severity: severities.get(event.monitor_id) ?? "normal",
                started_at: event.time,
                resolved_at: null,
                // Their alerts already went out, so a recovery must still be announced
                alert_state: "sent",
            };
            rows.push(open);
        } else if (event.status === 1 && open) {
            open.resolved_at = event.time;
            open = null;
        }
    }
    const known = rows.filter((row) => severities.has(row.monitor_id));
    await knex.batchInsert("outage", known, 50);
}

exports.backfill = backfill;

exports.up = async function (knex) {
    await knex.schema.createTable("escalation_policy", (table) => {
        table.increments("id");
        table
            .string("user_id", 255)
            .notNullable()
            .references("id")
            .inTable("better_auth_user")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("name", 100).notNullable();
        table.text("steps").notNullable();
        table.integer("repeat_minutes").notNullable().defaultTo(0);
        table.string("quiet_from", 5).notNullable().defaultTo("");
        table.string("quiet_to", 5).notNullable().defaultTo("");
        table.datetime("created_date").notNullable().defaultTo(knex.fn.now());
    });

    await knex.schema.alterTable("monitor", (table) => {
        table.integer("escalation_policy_id").unsigned().nullable();
        table.integer("recovery_threshold").notNullable().defaultTo(1);
        table.integer("slow_threshold").notNullable().defaultTo(0);
        table.text("runbook");
    });

    await knex.schema.createTable("outage", (table) => {
        table.increments("id");
        table.string("outage_key", 255).notNullable().unique();
        table
            .integer("monitor_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("monitor")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("kind", 10).notNullable().defaultTo("down");
        table.text("cause");
        table.string("severity", 10).notNullable().defaultTo("normal");
        table.datetime("started_at", { precision: 3 }).notNullable();
        table.datetime("resolved_at", { precision: 3 }).nullable();
        table.text("evidence", "mediumtext").nullable();
        // waiting, sent, grouped, silenced or quiet
        table.string("alert_state", 10).notNullable().defaultTo("quiet");
        table.datetime("alert_due_at").nullable();
        // Empty until asked, then confirmed, local or unknown
        table.string("confirm_state", 10).notNullable().defaultTo("");
        table.string("group_key", 40).nullable();
        table.integer("next_step").notNullable().defaultTo(0);
        table.datetime("next_step_at").nullable();
        table.index(["monitor_id", "started_at"], "outage_monitor_started");
        table.index(["resolved_at", "started_at"], "outage_open");
        table.index("group_key", "outage_group");
    });

    await knex.schema.createTable("outage_event", (table) => {
        table.increments("id");
        table
            .integer("outage_id")
            .unsigned()
            .notNullable()
            .references("id")
            .inTable("outage")
            .onDelete("CASCADE")
            .onUpdate("CASCADE");
        table.string("kind", 20).notNullable();
        table.string("user_id", 255).nullable();
        table.text("body");
        table.datetime("created_date").notNullable();
        table.index(["outage_id", "id"], "outage_event_outage");
    });

    await backfill(knex);
};

exports.down = async function (knex) {
    await knex.schema.dropTable("outage_event");
    await knex.schema.dropTable("outage");
    await knex.schema.alterTable("monitor", (table) => {
        table.dropColumn("escalation_policy_id");
        table.dropColumn("recovery_threshold");
        table.dropColumn("slow_threshold");
        table.dropColumn("runbook");
    });
    await knex.schema.dropTable("escalation_policy");
};
