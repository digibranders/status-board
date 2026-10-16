import express from "express";
import { toNodeHandler } from "better-auth/node";
import { auth } from "../better-auth";
import { R } from "redbean-node";
import { log } from "../../src/util";

// @ts-ignore
import { allowDevOrigin } from "../util-server.js";
import { generalErrorResponse } from "../util2";
import { isPasswordResetEnabled } from "../password-reset";

let processingSetup = false;
let _hasUser = false;
let expired = false;
let setupTimeout: NodeJS.Timeout | null = null;

// Keeps the reset endpoint from being used to spam the owner's mailbox
let lastResetRequest = 0;
const RESET_COOLDOWN_MS = 60 * 1000;

const expiredMsg = "Setup has expired. Please restart the server to try again.";

/**
 * For testing: http://localhost:3001/api/auth/ok
 * @returns Express Router with better-auth routes and setup route.
 */
export async function createBetterAuthRouter() {
    const betterAuthRouter = express.Router();
    betterAuthRouter.all("/api/auth/*", async (req, res) => {
        allowDevOrigin(req, res);
        return toNodeHandler(auth())(req, res);
    });

    betterAuthRouter.get("/api/password-reset/enabled", (_req, res) => {
        res.json({ enabled: isPasswordResetEnabled() });
    });

    // Always answers ok, so it can not be used to find out which usernames exist
    betterAuthRouter.post("/api/password-reset/request", async (req, res) => {
        allowDevOrigin(req, res);

        try {
            const username = req.body?.username;
            const now = Date.now();
            if (isPasswordResetEnabled() && typeof username === "string" && now - lastResetRequest > RESET_COOLDOWN_MS) {
                lastResetRequest = now;
                const user = await R.knex("better_auth_user").where({ username }).first();
                if (user) {
                    await auth().api.requestPasswordReset({ body: { email: user.email } });
                }
            }
        } catch (e) {
            log.error("auth", "Password reset request error:", e instanceof Error ? e.message : e);
        }
        res.json({ ok: true });
    });

    // First Setup
    betterAuthRouter.post("/api/setup", async (req, res) => {
        allowDevOrigin(req, res);

        try {
            if (expired) {
                log.error("auth", expiredMsg);
                throw new Error(expiredMsg);
            }

            if (processingSetup) {
                throw new Error("Setup is already in progress. Please wait.");
            }

            try {
                if (!(await needSetup())) {
                    throw new Error(
                        "Status Board has been initialized. If you want to run setup again, please delete the database."
                    );
                }
                processingSetup = true;

                const username = req.body.username;
                const password = req.body.password;
                const user = await auth().api.createUser({
                    body: {
                        name: username,
                        email: `${username}@noreply.status-board.internal`,
                        password,
                        role: "admin",
                        data: {
                            username,
                        },
                    },
                });

                log.debug("auth", "First user created:", user);

                _hasUser = true;
                res.json({ ok: true });
            } finally {
                processingSetup = false;
            }
        } catch (e) {
            log.error("auth", "Setup error:", e instanceof Error ? e.message : e);
            generalErrorResponse(res, e);
        }
    });

    return betterAuthRouter;
}

/**
 *
 */
export async function hasUser() {
    if (_hasUser) {
        return true;
    }
    const { count } = await R.knex("better_auth_user").count("id as count").first();
    return Number(count) !== 0;
}

/**
 * @returns Whether setup is needed.
 */
export async function needSetup() {
    if (!setupTimeout) {
        setupTimeout = setTimeout(
            () => {
                expired = true;
                log.error("auth", expiredMsg);
            },
            1000 * 60 * 10
        );
    }

    if (expired) {
        return false;
    }
    if (processingSetup) {
        return false;
    }

    if (await hasUser()) {
        return false;
    }

    // The user may be in the old user table, check that as well
    const oldUserCountRow = await R.knex("user").count("id as count").first();
    const hasOldUser = Number(oldUserCountRow.count) !== 0;
    return !hasOldUser;
}
