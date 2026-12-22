const fs = require("fs");
const path = require("path");
const serverUrl = require("../../playwright.config.js").url;

const dbPath = "./../../data/playwright-test/statusboard.db";

/**
 * @param {TestInfo} testInfo Test info
 * @param {Page} page Page
 * @returns {Promise<void>}
 */
export async function screenshot(testInfo, page) {
    const screenshot = await page.screenshot();
    await testInfo.attach("screenshot", {
        body: screenshot,
        contentType: "image/png",
    });
}

/**
 * @param {Page} page Page
 * @returns {Promise<void>}
 */
export async function login(page) {
    // Login
    await page.getByPlaceholder("Username").click();
    await page.getByPlaceholder("Username").fill("admin");
    await page.getByPlaceholder("Username").press("Tab");
    await page.getByPlaceholder("Password").fill("Board-E2E-8f4Q2xR9p");
    await page.getByLabel("Remember me").check();
    await page.getByRole("button", { name: "Log in" }).click();
    await page.isVisible("text=Add New Monitor");
}

/**
 * Determines if the SQLite database has been created. This indicates setup has completed.
 * @returns {boolean} True if exists
 */
export function getSqliteDatabaseExists() {
    return fs.existsSync(path.resolve(__dirname, dbPath));
}

/**
 * Makes a request to the server to take a snapshot of the SQLite database.
 * @param {Page|null} page Page
 * @returns {Promise<Response>} Promise of response from snapshot request.
 */
export async function takeSqliteSnapshot(page = null) {
    if (page) {
        return page.goto("./_e2e/take-sqlite-snapshot");
    } else {
        return fetch(`${serverUrl}/_e2e/take-sqlite-snapshot`);
    }
}

/**
 * Makes a request to the server to restore the snapshot of the SQLite database.
 * @returns {Promise<Response>} Promise of response from restoration request.
 */
export async function restoreSqliteSnapshot() {
    return fetch(`${serverUrl}/_e2e/restore-sqlite-snapshot`);
}

/**
 * Choose an option of a custom select (AppSelect). The test id is on the trigger button,
 * and options are identified by their value.
 * @param {Page} page Page
 * @param {string} testId data-testid of the select
 * @param {string} value Value of the option to choose
 * @returns {Promise<void>}
 */
export async function selectOption(page, testId, value) {
    // The add form shows the list of every type only after this choice
    const other = page.getByTestId("monitor-type-other");
    if (testId === "monitor-type-select") {
        await other.or(page.getByTestId(testId)).first().waitFor();
        if (await other.isVisible()) {
            await other.click();
        }
    }
    await page.getByTestId(testId).click();
    await page.locator(`[role="option"][data-value="${value}"]`).click();
}

/**
 * Let the first failed check count as down. New monitors retry once by default and are pending until then.
 * @param {Page} page Page
 * @returns {Promise<void>}
 */
export async function disableRetries(page) {
    await page.getByRole("spinbutton", { name: /^Retries/ }).fill("0");
}

/**
 * Expand the collapsed Advanced section of the monitor form (add and edit pages).
 * Does nothing when it is already open.
 * @param {Page} page Page
 * @returns {Promise<void>}
 */
export async function openMonitorAdvanced(page) {
    const toggle = page.getByRole("button", { name: "Advanced" });
    if ((await toggle.getAttribute("aria-expanded")) === "false") {
        await toggle.click();
    }
}

/**
 * Expand the Advanced group in the status page editor sidebar (domains, analytics, RSS, custom CSS).
 * Does nothing when it is already open.
 * @param {Page} page Page
 * @returns {Promise<void>}
 */
export async function openStatusPageAdvanced(page) {
    const details = page.locator("details.ui-sb-details");
    if (!(await details.evaluate((el) => el.open))) {
        await details.locator("summary").click();
    }
}
