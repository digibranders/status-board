import { test } from "@playwright/test";
import { getSqliteDatabaseExists, login, screenshot, takeSqliteSnapshot } from "../util-test";

test.describe("Status Board Setup", () => {
    test.skip(() => getSqliteDatabaseExists(), "Must only run once per session");

    test.afterEach(async ({ page }, testInfo) => {
        await screenshot(testInfo, page);
    });

    /*
     * Setup
     */

    test("setup sqlite", async ({ page }, testInfo) => {
        await page.goto("./setup-database");
        await page.getByText("SQLite", { exact: true }).click();
        await page.getByRole("button", { name: "Next" }).click();
        await screenshot(testInfo, page);
        await page.waitForURL("/setup"); // ensures the server is ready to continue to the next test
    });

    test("setup admin", async ({ page }) => {
        await page.goto("./setup");
        await page.getByRole("textbox", { name: "Username" }).click();
        await page.getByRole("textbox", { name: "Username" }).fill("admin");
        // Password inputs do not have the textbox role
        await page.locator('input[type="password"]').nth(0).fill("Board-E2E-8f4Q2xR9p");
        await page.locator('input[type="password"]').nth(1).fill("Board-E2E-8f4Q2xR9p");
        await page.getByRole("button", { name: "Create" }).click();
        // User is auto-logged in and redirected to dashboard
        await page.waitForURL("/dashboard");
    });

    /*
     * All other tests should be run after setup
     */

    test("login", async ({ page }) => {
        await page.goto("./dashboard");
        await login(page);
    });

    test("failed login shows error alert", async ({ page }, testInfo) => {
        await page.goto("./dashboard");
        await page.getByPlaceholder("Username").fill("admin");
        await page.getByPlaceholder("Password").fill("wrongpassword");
        await page.getByRole("button", { name: "Log in" }).click();
        await page.waitForSelector(".ui-login__error", { state: "visible" });
        await screenshot(testInfo, page);
    });

    test("logout", async ({ page }) => {
        await page.goto("./dashboard");
        await login(page);
        await page.locator(".ui-sidebar__user").click();
        await page.getByRole("menuitem", { name: "Log out" }).click();
    });

    test("take sqlite snapshot", async ({ page }) => {
        await takeSqliteSnapshot(page);
    });
});
