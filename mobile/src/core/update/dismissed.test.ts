import { dismissVersion, loadDismissedVersion } from "./dismissed";
import type { KeyValueStore } from "../auth/sessionStorage";

/** An in-memory store with the same shape as the secure store. */
function memoryStore(): KeyValueStore {
    const items = new Map<string, string>();
    return {
        getItem: async (key) => items.get(key) ?? null,
        setItem: async (key, value) => {
            items.set(key, value);
        },
        deleteItem: async (key) => {
            items.delete(key);
        },
    };
}

describe("dismissed update version", () => {
    it("is null when nothing was dismissed", async () => {
        expect(await loadDismissedVersion(memoryStore())).toBeNull();
    });

    it("is remembered after it is dismissed", async () => {
        const store = memoryStore();
        await dismissVersion(store, "1.4.0");
        expect(await loadDismissedVersion(store)).toBe("1.4.0");
    });

    it("keeps only the most recent dismissal", async () => {
        const store = memoryStore();
        await dismissVersion(store, "1.4.0");
        await dismissVersion(store, "1.5.0");
        expect(await loadDismissedVersion(store)).toBe("1.5.0");
    });
});
