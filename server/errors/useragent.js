/*
 * Browser SDKs send only the raw User-Agent. This names the browser, system and kind of device from it, for the
 * browsers that matter. It reads at most the first 400 characters, so a hostile header costs nothing.
 */

// Order matters: Edge, Opera and Samsung also say "Chrome", and every one of them says "Safari"
const BROWSERS = [
    ["Edge", /(?:Edg|EdgiOS|EdgA)\/(\d+)/],
    ["Opera", /(?:OPR|OPT)\/(\d+)/],
    ["Samsung Internet", /SamsungBrowser\/(\d+)/],
    ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/],
    ["Chrome", /(?:Chrome|CriOS)\/(\d+)/],
    ["Safari", /Version\/(\d+)[^ ]* (?:Mobile\/\w+ )?Safari\//],
];

const SYSTEMS = [
    ["iOS", /(?:iPhone|CPU) OS (\d+(?:_\d+)?)/],
    ["Android", /Android (\d+)/],
    ["Windows", /Windows NT/],
    // Browsers freeze the macOS version they report, so none is given
    ["macOS", /Mac OS X/],
    ["ChromeOS", /CrOS/],
    ["Linux", /Linux/],
];

/**
 * @param {string} userAgent User-Agent header
 * @returns {?{browser: {name: string, version: string}, os: {name: string, version: string}, device: string}} What
 * it says, or null when it is not a browser or crawler
 */
function parseUserAgent(userAgent) {
    const text = String(userAgent ?? "").slice(0, 400);
    const bot = /bot|crawl|spider|headless/i.test(text);
    const browser = BROWSERS.find(([, pattern]) => pattern.test(text));
    if (!browser && !bot) {
        return null;
    }
    const system = SYSTEMS.find(([, pattern]) => pattern.test(text));

    let device = "desktop";
    if (bot) {
        device = "bot";
    } else if (/iPad|Tablet|Android(?!.*Mobi)/.test(text)) {
        device = "tablet";
    } else if (/Mobi|iPhone/.test(text)) {
        device = "mobile";
    }

    return {
        browser: browser ? { name: browser[0], version: browser[1].exec(text)[1] } : { name: "Bot", version: "" },
        os: { name: system?.[0] ?? "", version: (system?.[1].exec(text)?.[1] ?? "").replace("_", ".") },
        device,
    };
}

module.exports = {
    parseUserAgent,
};
