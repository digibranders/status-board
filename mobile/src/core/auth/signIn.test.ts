import { signIn, verifyTotp } from "./signIn";

type FakeResponse = { ok: boolean; status: number; headers: { get: (name: string) => string | null }; json: () => Promise<unknown> };

const reply = (status: number, body: unknown, headers: Record<string, string> = {}): FakeResponse => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    json: async () => body,
});

const server = "https://status.example.com";

describe("signIn()", () => {
    it("posts the credentials and returns the bearer token from the set-auth-token header", async () => {
        const calls: { url: string; init: RequestInit }[] = [];
        const fetchImpl = async (url: string, init: RequestInit) => {
            calls.push({ url, init });
            return reply(200, { token: "x" }, { "set-auth-token": "abc.def" });
        };

        const result = await signIn({ serverUrl: server, username: "meera", password: "pw" }, fetchImpl as never);

        expect(result).toEqual({ status: "signed-in", token: "abc.def" });
        expect(calls[0]?.url).toBe(`${server}/api/auth/sign-in/username`);
        expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ username: "meera", password: "pw", rememberMe: true });
        expect(calls[0]?.init.credentials).toBe("include");
    });

    it("reports when a two-factor code is needed", async () => {
        const fetchImpl = async () => reply(200, { twoFactorRedirect: true });

        await expect(signIn({ serverUrl: server, username: "a", password: "b" }, fetchImpl as never)).resolves.toEqual({
            status: "two-factor",
        });
    });

    it("surfaces the server's message for a wrong password", async () => {
        const fetchImpl = async () => reply(401, { message: "Invalid username or password" });

        await expect(signIn({ serverUrl: server, username: "a", password: "b" }, fetchImpl as never)).rejects.toThrow(
            "Invalid username or password"
        );
    });

    it("explains the rate limit", async () => {
        const fetchImpl = async () => reply(429, {});

        await expect(signIn({ serverUrl: server, username: "a", password: "b" }, fetchImpl as never)).rejects.toThrow(
            "Too many attempts. Wait a minute and try again."
        );
    });

    it("explains when the server does not hand out mobile tokens", async () => {
        const fetchImpl = async () => reply(200, { token: "x" });

        await expect(signIn({ serverUrl: server, username: "a", password: "b" }, fetchImpl as never)).rejects.toThrow(
            "This server does not support the mobile app yet. Update Status Board."
        );
    });

    it("explains a network failure", async () => {
        const fetchImpl = async () => {
            throw new TypeError("Network request failed");
        };

        await expect(signIn({ serverUrl: server, username: "a", password: "b" }, fetchImpl as never)).rejects.toThrow(
            "Can't reach the server. Check the address and your connection."
        );
    });
});

describe("verifyTotp()", () => {
    it("posts the code and returns the token", async () => {
        const calls: { url: string; body: unknown }[] = [];
        const fetchImpl = async (url: string, init: RequestInit) => {
            calls.push({ url, body: JSON.parse(String(init.body)) });
            return reply(200, {}, { "set-auth-token": "tok" });
        };

        await expect(verifyTotp({ serverUrl: server, code: "123456" }, fetchImpl as never)).resolves.toBe("tok");
        expect(calls[0]).toEqual({ url: `${server}/api/auth/two-factor/verify-totp`, body: { code: "123456" } });
    });

    it("rejects a wrong code with the server message", async () => {
        const fetchImpl = async () => reply(401, { message: "Invalid code" });

        await expect(verifyTotp({ serverUrl: server, code: "000000" }, fetchImpl as never)).rejects.toThrow("Invalid code");
    });
});
