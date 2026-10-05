import { createHash } from "node:crypto";
import { APIError } from "better-auth/api";
import { log } from "../src/util";

const PWNED_RANGE_URL = "https://api.pwnedpasswords.com/range/";
const PWNED_TIMEOUT_MS = 5000;

/**
 * Check a password against the Have I Been Pwned range API (k-anonymity: only the first 5 characters of the SHA-1
 * hash leave this server).
 *
 * The check is best effort. Self-hosted instances are often offline or behind a restricted proxy, and must still be
 * able to create the admin account, so a failed lookup only logs a warning. Only a confirmed breach is rejected.
 *
 * Set STATUS_BOARD_DISABLE_PWNED_CHECK=1 to skip the lookup entirely.
 * @param password Plain-text password to check
 * @returns Resolves when the password is acceptable
 * @throws {APIError} BAD_REQUEST if the password is known to be compromised
 */
export async function checkPwnedPassword(password: unknown): Promise<void> {
    if (typeof password !== "string" || password === "" || process.env.STATUS_BOARD_DISABLE_PWNED_CHECK === "1") {
        return;
    }

    const sha1 = createHash("sha1").update(password).digest("hex").toUpperCase();
    const prefix = sha1.substring(0, 5);
    const suffix = sha1.substring(5);

    let body: string;
    try {
        const res = await fetch(PWNED_RANGE_URL + prefix, {
            headers: {
                "Add-Padding": "true",
                "User-Agent": "Status Board Password Checker",
            },
            signal: AbortSignal.timeout(PWNED_TIMEOUT_MS),
        });

        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        body = await res.text();
    } catch (e) {
        log.warn(
            "auth",
            `Could not check the password against Have I Been Pwned, skipping (${e instanceof Error ? e.message : e})`
        );
        return;
    }

    if (body.split("\n").some((line) => line.split(":")[0].trim().toUpperCase() === suffix)) {
        throw new APIError("BAD_REQUEST", {
            message: "The password you entered has been compromised. Please choose a different password.",
        });
    }
}
