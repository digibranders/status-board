import { expect, test } from "@playwright/test";
import { login, restoreSqliteSnapshot } from "../util-test";

test.describe("Sidebar Resize", () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await restoreSqliteSnapshot(page);
    });

    test("renders narrower defaults and allows resizing both sidebars", async ({ page }) => {
        await page.goto("./dashboard");
        await login(page);

        const navSidebar = page.locator(".ui-sidebar");
        const monitorSidebar = page.locator(".ui-dashboard__sidebar");
        const dashboardContent = page.locator(".ui-dashboard__content");

        await expect(navSidebar).toBeVisible();
        await expect(monitorSidebar).toBeVisible();

        const initialNavBox = await navSidebar.boundingBox();
        const initialMonitorBox = await monitorSidebar.boundingBox();
        const initialContentBox = await dashboardContent.boundingBox();

        expect(Math.round(initialNavBox.width)).toBe(188);
        expect(Math.round(initialMonitorBox.width)).toBe(256);

        // Resize navigation sidebar wider by 40px via pointer drag
        const navHandle = page.getByRole("separator", { name: "Resize navigation sidebar" });
        const navHandleBox = await navHandle.boundingBox();
        const navStartX = navHandleBox.x + navHandleBox.width / 2;
        const navStartY = navHandleBox.y + navHandleBox.height / 2;

        await page.mouse.move(navStartX, navStartY);
        await page.mouse.down();
        await page.mouse.move(navStartX + 40, navStartY, { steps: 5 });
        await page.mouse.up();

        const resizedNavBox = await navSidebar.boundingBox();
        expect(Math.round(resizedNavBox.width)).toBe(228);

        // Resize monitor sidebar narrower by 40px via pointer drag and verify main content grows
        const monitorHandle = page.getByRole("separator", { name: "Resize monitor sidebar" });
        const monitorHandleBox = await monitorHandle.boundingBox();
        const monitorStartX = monitorHandleBox.x + monitorHandleBox.width / 2;
        const monitorStartY = monitorHandleBox.y + monitorHandleBox.height / 2;

        await page.mouse.move(monitorStartX, monitorStartY);
        await page.mouse.down();
        await page.mouse.move(monitorStartX - 40, monitorStartY, { steps: 5 });
        await page.mouse.up();

        const resizedMonitorBox = await monitorSidebar.boundingBox();
        const resizedContentBox = await dashboardContent.boundingBox();
        expect(Math.round(resizedMonitorBox.width)).toBe(216);
        // Main content width stays balanced (lost 40px to nav, gained 40px from monitor)
        expect(Math.round(resizedContentBox.width)).toBe(Math.round(initialContentBox.width));

        // Verify persistence across reload
        await page.reload();
        await expect(navSidebar).toBeVisible();
        await expect(monitorSidebar).toBeVisible();

        expect(Math.round((await navSidebar.boundingBox()).width)).toBe(228);
        expect(Math.round((await monitorSidebar.boundingBox()).width)).toBe(216);

        // Collapse nav sidebar -> hides handle and collapses width; expand restores 228px
        await page.locator(".ui-sidebar__collapse-btn").click();
        await expect(navHandle).toBeHidden();
        await expect.poll(async () => Math.round((await navSidebar.boundingBox()).width)).toBe(68);

        await page.locator(".ui-sidebar__collapse-btn").click();
        await expect(navHandle).toBeVisible();
        await expect.poll(async () => Math.round((await navSidebar.boundingBox()).width)).toBe(228);

        // Double-click resets both sidebars to defaults
        await navHandle.dblclick();
        await monitorHandle.dblclick();
        expect(Math.round((await navSidebar.boundingBox()).width)).toBe(188);
        expect(Math.round((await monitorSidebar.boundingBox()).width)).toBe(256);
    });
});
