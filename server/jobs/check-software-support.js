const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { refreshSupport, supported } = require("../servers/support");
const { syncFindings } = require("../servers/posture");

/**
 * Find software on the servers that gets no security fixes any more.
 * @returns {Promise<void>}
 */
async function checkSoftwareSupport() {
    try {
        const servers = (await R.knex("server").whereNotNull("facts").select("id", "facts", "software")).map((row) => ({
            id: row.id,
            facts: JSON.parse(row.facts),
            software: JSON.parse(row.software ?? "[]"),
        }));
        await refreshSupport(servers.flatMap(({ facts, software }) => supported(facts, software).map((item) => item.product)));
        for (const { id, facts, software } of servers) {
            await syncFindings(id, facts, software);
        }
    } catch (e) {
        log.error("servers", `Cannot check the support of software: ${e.message}`);
    }
}

module.exports = { checkSoftwareSupport };
