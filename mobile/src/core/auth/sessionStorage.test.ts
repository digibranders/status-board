import { createSessionStorage, type KeyValueStore } from "./sessionStorage";

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return {
        data,
        getItem: async (key) => data.get(key) ?? null,
        setItem: async (key, value) => {
            data.set(key, value);
        },
        deleteItem: async (key) => {
            data.delete(key);
        },
    };
}

describe("createSessionStorage()", () => {
    it("returns null before anyone has signed in", async () => {
        expect(await createSessionStorage(memoryStore()).load()).toBeNull();
    });

    it("saves and loads the server, user and token", async () => {
        const storage = createSessionStorage(memoryStore());

        await storage.save({ serverUrl: "https://status.example.com", username: "meera", token: "tok" });

        expect(await storage.load()).toEqual({ serverUrl: "https://status.example.com", username: "meera", token: "tok" });
    });

    it("keeps the server address after signing out so the next sign in is quicker", async () => {
        const storage = createSessionStorage(memoryStore());
        await storage.save({ serverUrl: "https://status.example.com", username: "meera", token: "tok" });

        await storage.clear();

        expect(await storage.load()).toBeNull();
        expect(await storage.lastServerUrl()).toBe("https://status.example.com");
    });

    it("treats damaged stored data as signed out", async () => {
        const store = memoryStore();
        store.data.set("session", "{not json");

        expect(await createSessionStorage(store).load()).toBeNull();
    });

    it("treats stored data with missing fields as signed out", async () => {
        const store = memoryStore();
        store.data.set("session", JSON.stringify({ serverUrl: "https://x" }));

        expect(await createSessionStorage(store).load()).toBeNull();
    });
});
