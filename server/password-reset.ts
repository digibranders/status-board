import { log } from "../src/util";

/**
 * Password reset mail goes out through the Brevo transactional API.
 * The admin accounts have placeholder addresses, so the link is sent to one configured owner address.
 * The feature stays off until all four variables are set.
 */
function config() {
    const { STATUSBOARD_BREVO_API_KEY, STATUSBOARD_RESET_EMAIL_FROM, STATUSBOARD_RESET_EMAIL_TO, STATUSBOARD_PUBLIC_URL } =
        process.env;

    if (!STATUSBOARD_BREVO_API_KEY || !STATUSBOARD_RESET_EMAIL_FROM || !STATUSBOARD_RESET_EMAIL_TO || !STATUSBOARD_PUBLIC_URL) {
        return null;
    }

    return {
        apiKey: STATUSBOARD_BREVO_API_KEY,
        from: STATUSBOARD_RESET_EMAIL_FROM,
        to: STATUSBOARD_RESET_EMAIL_TO,
        publicUrl: STATUSBOARD_PUBLIC_URL.replace(/\/+$/, ""),
    };
}

/**
 * @returns Whether password reset by email is configured
 */
export function isPasswordResetEnabled() {
    return config() !== null;
}

/**
 * Email the reset link for a better-auth reset token
 * @param username Account the reset was requested for
 * @param token better-auth reset token
 * @throws Error if the feature is not configured or Brevo rejects the request
 */
export async function sendPasswordResetEmail(username: string, token: string) {
    const c = config();
    if (!c) {
        throw new Error("Password reset email is not configured");
    }

    const link = `${c.publicUrl}/reset-password?token=${encodeURIComponent(token)}`;
    const safeUser = username.replace(/[&<>"']/g, "");

    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": c.apiKey, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
            sender: { email: c.from, name: "Statusboard" },
            to: [{ email: c.to }],
            subject: "Reset your Statusboard password",
            htmlContent:
                `<p>A password reset was requested for <b>${safeUser}</b>.</p>` +
                `<p><a href="${link}">Choose a new password</a></p>` +
                `<p>The link expires in 1 hour. If you did not request this, ignore this email.</p>`,
            textContent: `Password reset for ${safeUser}: ${link}\nThe link expires in 1 hour.`,
        }),
    });

    if (!res.ok) {
        log.error("auth", `Brevo rejected the reset email: ${res.status} ${await res.text()}`);
        throw new Error("Failed to send reset email");
    }
}
