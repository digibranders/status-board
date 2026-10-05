import { test } from "node:test";
import { auth, checkPassword } from "../../server/better-auth";
import assert from "node:assert";

// @ts-ignore
import TestDB from "../mock-testdb";

const testDb = new TestDB();

test("Basic Auth", async (t) => {
    t.before(async () => {
        await testDb.create();
        await auth().api.createUser({
            body: {
                name: "admin",
                email: "admin@noreply.status-board.internal",
                password: "Board-Test-8f4Q2xR9p",
                role: "admin",
                data: {
                    username: "admin",
                },
            },
        });
    });

    t.after(async () => {
        console.log("Cleaning up test database...");
        await testDb.destroy();
    });

    await t.test("[Basic Auth] returns true for valid credentials", async () => {
        const result = await checkPassword("admin", "Board-Test-8f4Q2xR9p");
        assert.strictEqual(result, true);
    });

    await t.test("returns false for wrong password", async () => {
        const result = await checkPassword("admin", "wrongpassword");
        assert.strictEqual(result, false);
    });

    await t.test("password hook rejects a breached password and fails open when offline", async () => {
        const realFetch = globalThis.fetch;
        const create = (name: string, password: string) =>
            auth().api.createUser({
                body: {
                    name,
                    email: `${name}@noreply.status-board.internal`,
                    password,
                    role: "admin",
                    data: { username: name },
                },
            });

        try {
            // Every suffix is listed as breached
            globalThis.fetch = (async (url: string) => {
                const prefix = String(url).split("/").pop() as string;
                const { createHash } = await import("node:crypto");
                const sha1 = createHash("sha1").update("Breached-Pass-1234").digest("hex").toUpperCase();
                return new Response(prefix === sha1.substring(0, 5) ? `${sha1.substring(5)}:5\n` : "");
            }) as typeof fetch;
            await assert.rejects(create("breached", "Breached-Pass-1234"), /compromised/);

            // Service unreachable: the account can still be created
            globalThis.fetch = (async () => {
                throw new Error("offline");
            }) as typeof fetch;
            await create("offline", "Offline-Pass-5678-xq");
        } finally {
            globalThis.fetch = realFetch;
        }
    });

    await t.test("returns false for non-existent user", async () => {
        const result = await checkPassword("nonexistent", "Board-Test-8f4Q2xR9p");
        assert.strictEqual(result, false);
    });
});
