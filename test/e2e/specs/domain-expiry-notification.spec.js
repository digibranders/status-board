import { expect, test } from "@playwright/test";
import { login, openMonitorAdvanced, restoreSqliteSnapshot, screenshot, selectOption } from "../util-test";

test.describe("Domain Expiry Notification", () => {
    test.beforeEach(async ({ page }) => {
        await restoreSqliteSnapshot(page);
    });

    test("TLD enabled for new monitor", async ({ page }, testInfo) => {
        await page.goto("./add");
        await login(page);

        await selectOption(page, "monitor-type-select", "http");

        await page.getByTestId("url-input").fill("https://example.com");

        await openMonitorAdvanced(page);
        const checkbox = page.getByLabel("Domain Name Expiry Notification");
        await expect(checkbox).toBeChecked();

        await screenshot(testInfo, page);
    });
});
