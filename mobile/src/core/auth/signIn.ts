import { ApiError } from "../api/socketClient";

type FetchLike = typeof fetch;

export type SignInResult = { status: "signed-in"; token: string } | { status: "two-factor" };

const UNREACHABLE = "Can't reach the server. Check the address and your connection.";
const NO_TOKEN = "This server does not support the mobile app yet. Update Status Board.";

async function post(fetchImpl: FetchLike, url: string, body: unknown): Promise<Response> {
    try {
        // `include` keeps the short-lived two-factor cookie between the sign-in and the code step
        return await fetchImpl(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            credentials: "include",
        });
    } catch {
        throw new ApiError(UNREACHABLE, "network");
    }
}

async function readBody(response: Response): Promise<Record<string, unknown>> {
    try {
        return (await response.json()) as Record<string, unknown>;
    } catch {
        return {};
    }
}

async function failure(response: Response, fallback: string): Promise<ApiError> {
    if (response.status === 429) {
        return new ApiError("Too many attempts. Wait a minute and try again.", "server");
    }
    const body = await readBody(response);
    return new ApiError(typeof body.message === "string" ? body.message : fallback, "server");
}

/**
 * Sign in with username and password. The token for later requests comes back in the `set-auth-token` response
 * header, which exists only when the server runs the bearer plugin.
 */
export async function signIn(
    { serverUrl, username, password }: { serverUrl: string; username: string; password: string },
    fetchImpl: FetchLike = fetch
): Promise<SignInResult> {
    const response = await post(fetchImpl, `${serverUrl}/api/auth/sign-in/username`, {
        username,
        password,
        rememberMe: true,
    });
    if (!response.ok) {
        throw await failure(response, "Sign in failed");
    }

    const body = await readBody(response);
    if (body.twoFactorRedirect === true) {
        return { status: "two-factor" };
    }

    const token = response.headers.get("set-auth-token");
    if (!token) {
        throw new ApiError(NO_TOKEN, "server");
    }
    return { status: "signed-in", token };
}

/** Finish a sign in that asked for a two-factor code. */
export async function verifyTotp(
    { serverUrl, code }: { serverUrl: string; code: string },
    fetchImpl: FetchLike = fetch
): Promise<string> {
    const response = await post(fetchImpl, `${serverUrl}/api/auth/two-factor/verify-totp`, { code });
    if (!response.ok) {
        throw await failure(response, "That code did not work");
    }

    const token = response.headers.get("set-auth-token");
    if (!token) {
        throw new ApiError(NO_TOKEN, "server");
    }
    return token;
}
