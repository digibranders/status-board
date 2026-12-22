const axios = require("axios");
const { R } = require("redbean-node");
const DomainExpiry = require("../model/domain_expiry");

const TIMEOUT_MS = 10000;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_PAGES = 5;

/**
 * @param {string} url Address
 * @returns {Promise<?{status: number, type: string, body: string}>} Answer, or null when there is none
 */
async function look(url) {
    try {
        const response = await axios.get(url, {
            timeout: TIMEOUT_MS,
            signal: AbortSignal.timeout(TIMEOUT_MS),
            maxContentLength: MAX_BYTES,
            responseType: "text",
            validateStatus: () => true,
            headers: { "User-Agent": "Statusboard" },
        });
        return {
            status: response.status,
            type: String(response.headers["content-type"] ?? ""),
            body: String(response.data ?? ""),
        };
    } catch {
        return null;
    }
}

const works = (answer) => Boolean(answer) && answer.status >= 200 && answer.status < 300;

/**
 * @param {string} xml Sitemap
 * @returns {string[]} Addresses in it
 */
function locations(xml) {
    return [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/g)].map(([, address]) =>
        address.replaceAll("&amp;", "&")
    );
}

/**
 * @param {string} origin Origin of the website
 * @param {string[]} hosts Hosts that belong to the website
 * @returns {Promise<string[]>} Its top pages without the home page, those closest to the root first
 */
async function pagesInSitemap(origin, hosts) {
    const own = (list) => list.filter((address) => URL.canParse(address) && hosts.includes(new URL(address).host));
    const sitemap = await look(`${origin}/sitemap.xml`);
    let found = works(sitemap) ? own(locations(sitemap.body)) : [];
    if (sitemap?.body.includes("<sitemapindex") && found.length > 0) {
        const first = await look(found[0]);
        found = works(first) ? own(locations(first.body)) : [];
    }
    const depth = (address) => new URL(address).pathname.split("/").filter(Boolean).length;
    return [...new Set(found.map((address) => new URL(address).href))]
        .filter((address) => depth(address) > 0)
        .sort((a, b) => depth(a) - depth(b) || a.length - b.length)
        .slice(0, MAX_PAGES);
}

/**
 * Look at a website and say what is worth checking. Nothing is saved.
 * @param {string} userId Owner
 * @param {string} domain Domain or web address
 * @param {boolean} owned Did the user say that the site is theirs?
 * @returns {Promise<{domain: string, domainExpiry: boolean, checks: {url: string, kind: string, status: ?number, works: boolean, known: boolean}[]}>} Proposal
 * @throws {Error} When the domain is not valid, or the user did not say that it is theirs
 */
async function proposeChecks(userId, domain, owned) {
    if (owned !== true) {
        throw new Error("Confirm that you own this website or may monitor it");
    }
    const text = String(domain ?? "").trim();
    const address = /^https?:\/\//i.test(text) ? text : `https://${text}`;
    if (!text || !URL.canParse(address)) {
        throw new Error("Invalid domain, expected something like example.com");
    }
    const { protocol, host } = new URL(address);
    const bare = host.replace(/^www\./, "");
    const other = host === bare ? `www.${bare}` : bare;
    const origin = `${protocol}//${host}`;

    const [home, twin, pages, ...apis] = await Promise.all([
        look(`${origin}/`),
        look(`${protocol}//${other}/`),
        pagesInSitemap(origin, [host, other]),
        look(`${protocol}//api.${bare}/health`),
        look(`${protocol}//api.${bare}/`),
        look(`${origin}/api/health`),
    ]);
    const apiUrls = [`${protocol}//api.${bare}/health`, `${protocol}//api.${bare}/`, `${origin}/api/health`];
    // Many sites answer every unknown path with their home page, which is not an API
    const api = apis.findIndex((answer, index) => works(answer) && (index < 2 || !answer.type.includes("html")));

    const checks = [{ url: `${origin}/`, kind: "home", answer: home }];
    if (works(twin)) {
        checks.push({ url: `${protocol}//${other}/`, kind: "www", answer: twin });
    }
    if (api !== -1) {
        checks.push({ url: apiUrls[api], kind: "api", answer: apis[api] });
    }
    checks.push(...pages.map((url) => ({ url, kind: "page", answer: null })));

    const known = new Set(await R.knex("monitor").where({ user_id: userId, type: "http" }).pluck("url"));
    const domainExpiry = await DomainExpiry.checkSupport({ type: "http", url: `${origin}/` }).then(
        () => true,
        () => false
    );
    return {
        domain: bare,
        domainExpiry,
        checks: checks.map(({ url, kind, answer }) => ({
            url,
            kind,
            status: answer?.status ?? null,
            works: kind === "page" || works(answer),
            known: known.has(url),
        })),
    };
}

module.exports = { proposeChecks };
