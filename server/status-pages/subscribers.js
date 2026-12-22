const crypto = require("node:crypto");
const { R } = require("redbean-node");
const { log } = require("../../src/util");
const { toSqlDateTime } = require("../mobile/time");
const mail = require("../reports/mail");

const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const RESEND_MS = 60 * 60 * 1000;
const UNCONFIRMED_DAYS = 7;

/**
 * @param {unknown} value Typed address
 * @returns {string} Clean address
 * @throws {Error} When it is not one
 */
function cleanEmail(value) {
    const email = String(value ?? "")
        .trim()
        .toLowerCase();
    if (email.length > 254 || !EMAIL.test(email)) {
        throw new Error("Enter a valid email address");
    }
    return email;
}

/**
 * Ask someone to confirm. The caller answers the same whether or not the address was known, so the form does not tell
 * who is subscribed.
 * @param {object} page status_page row
 * @param {string} address Typed address
 * @param {(mail: object) => Promise<void>} send Sends an email
 * @returns {Promise<void>}
 */
async function subscribe(page, address, send = mail.sendMail) {
    const email = cleanEmail(address);
    const base = await mail.baseUrl();
    const known = await R.knex("status_page_subscriber").where({ status_page_id: page.id, email }).first();
    const recent = toSqlDateTime(new Date(Date.now() - RESEND_MS));
    if (known && (known.confirmed_at || String(known.sent_at) > recent)) {
        return;
    }
    const token = known?.token ?? crypto.randomBytes(24).toString("hex");
    const sentAt = toSqlDateTime(new Date());
    if (known) {
        await R.knex("status_page_subscriber").where({ id: known.id }).update({ sent_at: sentAt });
    } else {
        await R.knex("status_page_subscriber").insert({ status_page_id: page.id, email, token, sent_at: sentAt });
    }
    await send({
        to: email,
        subject: `Confirm updates from ${page.title}`,
        text:
            `Someone asked to send updates from ${page.title} to this address.\n\n` +
            `Confirm: ${base}/status-subscription/confirm/${token}\n\n` +
            "If it was not you, ignore this email. Nothing more will be sent.",
    });
}

/**
 * @param {string} token Token from an email
 * @returns {Promise<?object>} Subscriber with the title and slug of the page
 */
async function findSubscriber(token) {
    return (
        (await R.knex("status_page_subscriber as s")
            .join("status_page as p", "p.id", "s.status_page_id")
            .where("s.token", String(token))
            .select("s.*", "p.title", "p.slug")
            .first()) ?? null
    );
}

/**
 * @param {string} token Token from an email
 * @returns {Promise<void>}
 */
async function confirmSubscriber(token) {
    await R.knex("status_page_subscriber")
        .where({ token: String(token) })
        .whereNull("confirmed_at")
        .update({ confirmed_at: toSqlDateTime(new Date()) });
}

/**
 * @param {string} token Token from an email
 * @returns {Promise<void>}
 */
async function unsubscribe(token) {
    await R.knex("status_page_subscriber").where({ token: String(token) }).delete();
}

/**
 * Email everyone who confirmed. A failed address does not stop the others, and this never throws.
 * @param {number} pageId Status page
 * @param {string} title Title of the update
 * @param {string} text What was posted
 * @param {(mail: object) => Promise<void>} send Sends an email
 * @returns {Promise<number>} How many were sent
 */
async function notifySubscribers(pageId, title, text, send = mail.sendMail) {
    let sent = 0;
    try {
        const page = await R.knex("status_page").where({ id: pageId }).first();
        if (!page?.allow_subscribe) {
            return 0;
        }
        const people = await R.knex("status_page_subscriber")
            .where({ status_page_id: pageId })
            .whereNotNull("confirmed_at");
        const base = people.length > 0 ? await mail.baseUrl() : "";
        for (const person of people) {
            const unsubscribeUrl = `${base}/status-subscription/unsubscribe/${person.token}`;
            try {
                await send({
                    to: person.email,
                    subject: `${page.title}: ${title}`,
                    text: `${title}\n\n${text}\n\n${base}/status/${page.slug}\n\nStop these emails: ${unsubscribeUrl}`,
                    unsubscribeUrl,
                });
                sent += 1;
            } catch (error) {
                log.error("status-page", `Cannot email subscriber ${person.id}: ${error.message}`);
            }
        }
    } catch (error) {
        log.error("status-page", `Cannot email subscribers: ${error.message}`);
    }
    return sent;
}

/**
 * @returns {Promise<void>} Resolves once addresses that were never confirmed are gone
 */
async function clearUnconfirmed() {
    const limit = toSqlDateTime(new Date(Date.now() - UNCONFIRMED_DAYS * 24 * 60 * 60 * 1000));
    await R.knex("status_page_subscriber").whereNull("confirmed_at").where("sent_at", "<", limit).delete();
}

module.exports = {
    cleanEmail,
    clearUnconfirmed,
    confirmSubscriber,
    findSubscriber,
    notifySubscribers,
    subscribe,
    unsubscribe,
};
