const { R } = require("redbean-node");
const { Settings } = require("../settings");
const { Notification } = require("../notification");

/**
 * @returns {Promise<?object>} The channel client emails go through, null when there is none
 * shortcut: Brevo channels only, add SMTP when someone runs Statusboard without Brevo
 */
async function mailChannel() {
    const rows = await R.knex("notification").where({ active: true }).orderBy("id");
    return rows.map((row) => Notification.configOf(row)).find((config) => config.type === "Brevo") ?? null;
}

/**
 * @returns {Promise<string>} Address of this Statusboard without a trailing slash
 * @throws {Error} When it is not set, because a link in an email needs it
 */
async function baseUrl() {
    const url = await Settings.get("primaryBaseURL");
    if (!url) {
        throw new Error("Set the primary base URL in Settings, General first");
    }
    return url.replace(/\/+$/, "");
}

/**
 * @param {string} text Plain text
 * @returns {string} The same as HTML, with its web addresses as links
 */
function toHtml(text) {
    return text
        .replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
        .replace(/https?:\/\/[^\s<&]+/g, '<a href="$&">$&</a>');
}

/**
 * Email someone outside Statusboard.
 * @param {object} mail Email
 * @param {string} mail.to Address
 * @param {string} mail.subject Subject
 * @param {string} mail.text Plain text
 * @param {?string} mail.unsubscribeUrl Address that ends the subscription with one POST
 * @returns {Promise<void>}
 */
async function sendMail({ to, subject, text, unsubscribeUrl = null }) {
    const channel = await mailChannel();
    if (!channel) {
        throw new Error("Add a Brevo notification channel first, client emails go through it");
    }
    const headers = unsubscribeUrl
        ? { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
        : null;
    await Notification.send(
        {
            ...channel,
            brevoToEmail: to,
            brevoCcEmail: "",
            brevoBccEmail: "",
            brevoSubject: subject.replace(/\s+/g, " ").slice(0, 200),
            brevoHeaders: headers,
        },
        toHtml(text)
    );
}

module.exports = { baseUrl, mailChannel, sendMail, toHtml };
