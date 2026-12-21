const { describe, test } = require("node:test");
const assert = require("node:assert");
const { EventEmitter } = require("node:events");

const { projectBrandsSocketHandler } = require("../../server/socket-handlers/project-brands-socket-handler");

/**
 * A socket that records handlers and can fire them with a callback.
 * @param {boolean} loggedIn Whether the socket has a session
 * @returns {object} Fake socket with an emitAsync helper
 */
function fakeSocket(loggedIn) {
    const bus = new EventEmitter();
    return {
        session: loggedIn ? { user: { id: 1 } } : undefined,
        on: (event, fn) => bus.on(event, fn),
        emitAsync: (event, ...args) => new Promise((resolve) => bus.emit(event, ...args, resolve)),
    };
}

/**
 * In-memory stand-in for the setting table.
 * @param {unknown} initial Stored value
 * @returns {{value: unknown, get: Function, set: Function}} Store
 */
function memoryStore(initial) {
    const store = {
        value: initial,
        get: async () => store.value,
        set: async (v) => {
            store.value = v;
        },
    };
    return store;
}

describe("project brands socket events", () => {
    test("a guest can neither read nor save", async () => {
        const socket = fakeSocket(false);
        const store = memoryStore(undefined);
        projectBrandsSocketHandler(socket, store);
        assert.strictEqual((await socket.emitAsync("getProjectBrands")).ok, false);
        assert.strictEqual((await socket.emitAsync("setProjectBrands", { assignments: { a: "B" } })).ok, false);
        assert.strictEqual(store.value, undefined);
    });

    test("an empty or malformed stored value loads as an empty config", async () => {
        for (const stored of [ undefined, null, "garbage", 5 ]) {
            const socket = fakeSocket(true);
            projectBrandsSocketHandler(socket, memoryStore(stored));
            const res = await socket.emitAsync("getProjectBrands");
            assert.deepStrictEqual(res, { ok: true, config: { assignments: {}, aliases: {} } });
        }
    });

    test("saving stores only the cleaned config and returns it", async () => {
        const socket = fakeSocket(true);
        const store = memoryStore(undefined);
        projectBrandsSocketHandler(socket, store);
        const res = await socket.emitAsync("setProjectBrands", {
            assignments: { "errors:1": " Acme ", "errors:2": 9 },
            aliases: { Acm: "Acme" },
            extra: "dropped",
        });
        assert.deepStrictEqual(res.config, { assignments: { "errors:1": "Acme" }, aliases: { acm: "Acme" } });
        assert.deepStrictEqual(store.value, res.config);
        assert.deepStrictEqual((await socket.emitAsync("getProjectBrands")).config, res.config);
    });

    test("an oversized config is refused and nothing is stored", async () => {
        const socket = fakeSocket(true);
        const store = memoryStore(undefined);
        projectBrandsSocketHandler(socket, store);
        const assignments = {};
        for (let i = 0; i < 5000; i++) {
            assignments[`uptime:${i}`] = "Brand name number " + i;
        }
        const res = await socket.emitAsync("setProjectBrands", { assignments });
        assert.strictEqual(res.ok, false);
        assert.strictEqual(store.value, undefined);
    });
});
