const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert");

const runnerReport = require("../../src/mixins/runnerReport").default;

/**
 * A page object with the mixin's data and methods, and a server whose replies the test settles by hand.
 * @param {object} query Address query
 * @returns {object} The page; page.calls holds {event, request, resolve, reject}
 */
function makePage(query = {}) {
    const page = {
        ...runnerReport.data(),
        ...runnerReport.methods,
        reportEvent: "getCiRepo",
        calls: [],
        $route: { path: "/runners/repos/a/b", query },
        $t: (key) => key,
        $root: { timezone: "Asia/Kolkata" },
        callServersQuiet: (event, request) =>
            new Promise((resolve, reject) => page.calls.push({ event, request, resolve, reject })),
        scheduleLoad: { cancel: () => page.cancelled++ },
        cancelled: 0,
    };
    for (const [ name, get ] of Object.entries(runnerReport.computed)) {
        Object.defineProperty(page, name, { get });
    }
    return page;
}

describe("runner report pages", () => {
    let page;

    beforeEach(() => {
        page = makePage();
    });

    test("the range comes from the address, and anything not offered means the default", () => {
        assert.strictEqual(makePage({ days: "30" }).days, 30);
        assert.strictEqual(makePage({ days: [ "30", "7" ] }).days, 30);
        for (const days of [ "30abc", "8", "", undefined, "-30" ]) {
            assert.strictEqual(makePage({ days }).days, 7, String(days));
        }
    });

    test("only the newest request changes the screen", async () => {
        const first = page.load();
        const second = page.load();
        page.calls[1].resolve({ runs: 2 });
        page.calls[0].resolve({ runs: 1 });
        await Promise.all([ first, second ]);
        assert.strictEqual(page.report.runs, 2);
        assert.strictEqual(page.loading, false);
    });

    test("a failed first load shows its error on the page, without a toast", async () => {
        const done = page.load();
        page.calls[0].reject(new Error("Repo not found"));
        await done;
        assert.strictEqual(page.error, "Repo not found");
        assert.strictEqual(page.loading, false);
    });

    test("a failed background refresh keeps the report", async () => {
        page.report = { runs: 5 };
        const done = page.load({ silent: true });
        page.calls[0].reject(new Error("offline"));
        await done;
        assert.deepStrictEqual([ page.report.runs, page.error ], [ 5, "" ]);
    });

    test("a new range or subject drops the pending background refresh and loads once", () => {
        runnerReport.watch.days.call(Object.assign(page, { pagePath: page.$route.path }));
        assert.deepStrictEqual([ page.cancelled, page.calls.length ], [ 1, 1 ]);
        page.report = { runs: 5 };
        runnerReport.watch.reportKey.call(page);
        assert.deepStrictEqual([ page.cancelled, page.calls.length, page.report ], [ 2, 2, null ]);
    });

    test("the clock follows the time zone of the settings", () => {
        assert.strictEqual(page.clock(1782000000), 330);
    });
});
