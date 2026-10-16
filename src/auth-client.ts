import { createAuthClient } from "better-auth/vue";
import { twoFactorClient, usernameClient } from "better-auth/client/plugins";
import { apiKeyClient } from "@better-auth/api-key/client";
import { reconnectSocket } from "./mixins/socket";

export const baseURL =
    process.env.NODE_ENV === "development" || localStorage.dev === "dev"
        ? location.protocol + "//" + location.hostname + ":3002"
        : "";

export const authClient = createAuthClient({
    baseURL,
    plugins: [usernameClient(), twoFactorClient(), apiKeyClient()],
});
/**
 * @returns Check if the user is logged in
 */
export async function isLoggedIn() {
    const session = await authClient.getSession();
    return session.data !== null;
}

/**
 * @param username Username
 * @param password Password
 * @param remember Remember Me
 */
export async function login(username: string, password: string, remember: boolean = true) {
    const { data, error } = await authClient.signIn.username({
        username,
        password,
        rememberMe: remember,
    });

    if (error) {
        throw new Error(error.message);
    }

    if ("twoFactorRedirect" in data) {
        return "twoFactorRequired";
    }

    reconnectSocket();
}

/**
 * @param token Token
 */
export async function verifyTotp(token: string) {
    const { error } = await authClient.twoFactor.verifyTotp({
        code: token,
    });

    if (error) {
        throw new Error(error.message);
    }

    reconnectSocket();
}

/**
 * @param onSuccess
 */
export async function logout(onSuccess = () => {}) {
    await authClient.signOut({
        fetchOptions: {
            onSuccess,
        },
    });
}

/**
 * @returns Whether password reset by email is configured on the server
 */
export async function isPasswordResetEnabled() {
    try {
        const res = await fetch(baseURL + "/api/password-reset/enabled");
        return (await res.json()).enabled === true;
    } catch {
        return false;
    }
}

/**
 * Ask the server to email a reset link. The server answers ok whether or not the username exists.
 * @param username Username
 */
export async function requestPasswordReset(username: string) {
    const res = await fetch(baseURL + "/api/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
    });
    if (!res.ok) {
        throw new Error("Request failed");
    }
}

/**
 * @param newPassword New password
 * @param token Token from the reset email link
 */
export async function resetPassword(newPassword: string, token: string) {
    const { error } = await authClient.resetPassword({ newPassword, token });
    if (error) {
        throw new Error(error.message);
    }
}
