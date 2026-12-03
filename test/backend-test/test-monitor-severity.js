const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");

// Loaded first on purpose: better-auth reads Database.dataDir from the module object it imports
require("../../server/better-auth");
const TestDB = require("../mock-testdb");

const testDb = new TestDB("./data/test-monitor-severity");

/**
 * @returns {object} Preload data where every lookup is empty, enough for Monitor.toJSON
 */
const emptyPreload = () => new Proxy({}, { get: () => new Map() });

describe("monitor severity", () => {
    before(async () => {
        await testDb.create();
    });

    after(async () => {
        await testDb.destroy();
    });

    const monitorBean = (severity) => {
        const bean = R.dispense("monitor");
        bean.interval = 60;
        bean.retryInterval = 60;
        bean.accepted_statuscodes_json = JSON.stringify(["200-299"]);
        bean.conditions = "[]";
        bean.kafkaProducerBrokers = "[]";
        bean.kafkaProducerSaslOptions = "{}";
        bean.rabbitmqNodes = "[]";
        bean.severity = severity;
        return bean;
    };

    test("validate() accepts critical, normal and low", () => {
        for (const severity of ["critical", "normal", "low"]) {
            assert.doesNotThrow(() => monitorBean(severity).validate());
        }
    });

    test("validate() rejects any other severity", () => {
        assert.throws(() => monitorBean("urgent").validate(), /severity/);
    });

    test("validate() accepts a monitor that has no severity yet", () => {
        assert.doesNotThrow(() => monitorBean(undefined).validate());
    });

    test("toJSON() exposes the severity and defaults to normal", () => {
        assert.strictEqual(monitorBean("critical").toJSON(emptyPreload(), false).severity, "critical");
        assert.strictEqual(monitorBean(undefined).toJSON(emptyPreload(), false).severity, "normal");
    });

    test("a new monitor row gets the normal severity from the database default", async () => {
        const [id] = await R.knex("monitor").insert({ name: "x", type: "http", url: "https://example.com" });
        assert.strictEqual((await R.getRow("SELECT severity FROM monitor WHERE id = ?", [id])).severity, "normal");
    });
});
