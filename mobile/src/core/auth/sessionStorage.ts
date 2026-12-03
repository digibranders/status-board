/** What expo-secure-store offers, behind an interface so tests can use memory. */
export interface KeyValueStore {
    getItem: (key: string) => Promise<string | null>;
    setItem: (key: string, value: string) => Promise<void>;
    deleteItem: (key: string) => Promise<void>;
}

export interface Session {
    serverUrl: string;
    username: string;
    token: string;
}

const SESSION_KEY = "session";
const LAST_SERVER_KEY = "lastServer";

export function createSessionStorage(store: KeyValueStore) {
    return {
        async load(): Promise<Session | null> {
            const raw = await store.getItem(SESSION_KEY);
            if (!raw) {
                return null;
            }
            try {
                const value = JSON.parse(raw) as Partial<Session>;
                if (value.serverUrl && value.username && value.token) {
                    return { serverUrl: value.serverUrl, username: value.username, token: value.token };
                }
            } catch {
                // Damaged data is the same as no data: the user signs in again
            }
            return null;
        },
        async save(session: Session): Promise<void> {
            await store.setItem(SESSION_KEY, JSON.stringify(session));
            await store.setItem(LAST_SERVER_KEY, session.serverUrl);
        },
        /** Sign out. The server address stays, so the next sign in only asks for credentials. */
        async clear(): Promise<void> {
            await store.deleteItem(SESSION_KEY);
        },
        lastServerUrl(): Promise<string | null> {
            return store.getItem(LAST_SERVER_KEY);
        },
    };
}

export type SessionStorage = ReturnType<typeof createSessionStorage>;
