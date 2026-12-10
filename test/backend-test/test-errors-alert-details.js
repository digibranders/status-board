const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const net = require("node:net");

const { parseUserAgent } = require("../../server/errors/useragent");
const { normalizeEvent } = require("../../server/errors/normalize");
const { alertDetails, detailsText } = require("../../server/errors/alert-details");
const Webhook = require("../../server/notification-providers/webhook");
const SMTP = require("../../server/notification-providers/smtp");

const CHROME_MAC =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const IPHONE =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
const EDGE_WINDOWS =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.3537.0";

const event = () =>
    normalizeEvent({
        event_id: "f".repeat(32),
        platform: "javascript",
        environment: "production",
        release: "abc123",
        request: { url: "https://app.test/pay?token=s3cret", headers: { "User-Agent": IPHONE, Cookie: "sid=1" } },
        user: { id: "42", email: "buyer@example.com" },
        tags: { viewport: "390x844", request_id: "req-9" },
        breadcrumbs: [{ category: "ui.click", message: "Pay now" }],
        exception: {
            values: [
                {
                    type: "TypeError",
                    value: "total is undefined",
                    stacktrace: {
                        frames: [
                            { function: "submit", filename: "app/pay.tsx", lineno: 4 },
                            {
                                function: "total",
                                filename: "app/cart.ts",
                                lineno: 9,
                                context_line: "return cart.total;",
                                vars: { password: "hunter2", cart: "x" },
                            },
                        ],
                    },
                },
            ],
        },
    });

const details = () =>
    alertDetails("Shop", { change: "new", title: "TypeError: total is undefined" }, event(), "https://b.test/errors/3");

describe("user agent", () => {
    test("names the browser, system and kind of device", () => {
        assert.deepStrictEqual(parseUserAgent(CHROME_MAC), {
            browser: { name: "Chrome", version: "141" },
            os: { name: "macOS", version: "" },
            device: "desktop",
        });
        assert.deepStrictEqual(parseUserAgent(IPHONE), {
            browser: { name: "Safari", version: "18" },
            os: { name: "iOS", version: "18.2" },
            device: "mobile",
        });
        assert.strictEqual(parseUserAgent(EDGE_WINDOWS).browser.name, "Edge");
        assert.strictEqual(parseUserAgent("curl/8.4.0"), null);
    });

    test("is added to an event that only has the raw header", () => {
        assert.strictEqual(event().contexts.browser.name, "Safari");
        assert.strictEqual(event().contexts.client_os.name, "iOS");
        assert.strictEqual(event().contexts.device.type, "mobile");
    });
});

describe("alert details", () => {
    test("carry what is needed to act, newest call first", () => {
        const found = details();
        assert.strictEqual(found.message, "total is undefined");
        assert.strictEqual(found.browser, "Safari 18");
        assert.strictEqual(found.os, "iOS 18.2");
        assert.strictEqual(found.viewport, "390x844");
        assert.strictEqual(found.requestId, "req-9");
        assert.deepStrictEqual(found.user, { id: "42", email: "buyer@example.com", username: "" });
        assert.match(found.stack[0], /^total \(app\/cart\.ts:9\) {2}return cart\.total;$/);
        assert.match(found.breadcrumbs[0], /ui\.click: Pay now/);
    });

    test("never carry secrets, cookies or local variables", () => {
        const text = JSON.stringify(details()) + detailsText(details());
        assert.ok(!/s3cret|hunter2|sid=1/.test(text));
        assert.ok(!text.includes("vars"));
    });
});

describe("delivery", () => {
    const received = { webhook: [], mail: "" };
    let web;
    let mail;

    before(async () => {
        web = http.createServer((request, response) => {
            let body = "";
            request.on("data", (chunk) => (body += chunk));
            request.on("end", () => {
                received.webhook.push(JSON.parse(body));
                response.end("ok");
            });
        });
        // Just enough of SMTP for one message
        mail = net.createServer((socket) => {
            let data = false;
            socket.write("220 test\r\n");
            socket.on("data", (chunk) => {
                const text = chunk.toString();
                if (data) {
                    received.mail += text;
                    if (received.mail.endsWith("\r\n.\r\n")) {
                        data = false;
                        socket.write("250 stored\r\n");
                    }
                } else if (text.startsWith("DATA")) {
                    data = true;
                    socket.write("354 go\r\n");
                } else {
                    socket.write(text.startsWith("QUIT") ? "221 bye\r\n" : "250 ok\r\n");
                }
            });
        });
        await new Promise((resolve) => web.listen(0, "127.0.0.1", resolve));
        await new Promise((resolve) => mail.listen(0, "127.0.0.1", resolve));
    });

    after(() => {
        web.close();
        mail.close();
    });

    const message = "[Shop] New error: TypeError: total is undefined\ntotal in app/cart.ts";
    const meta = () => ({ kind: "error", error: details() });

    test("a webhook gets the details beside the message", async () => {
        const config = { webhookURL: `http://127.0.0.1:${web.address().port}/`, webhookContentType: "json" };
        await new Webhook().send(config, message, null, null, meta());
        await new Webhook().send(config, "monitor is down", null, null);
        assert.strictEqual(received.webhook[0].msg, message);
        assert.strictEqual(received.webhook[0].error.user.email, "buyer@example.com");
        assert.deepStrictEqual(Object.keys(received.webhook[1]), ["heartbeat", "monitor", "msg"]);
    });

    test("an email has a one line subject and the stack in its body", async () => {
        await new SMTP().send(
            {
                smtpHost: "127.0.0.1",
                smtpPort: mail.address().port,
                smtpIgnoreSTARTTLS: true,
                smtpFrom: "board@example.com",
                smtpTo: "dev@example.com",
            },
            message,
            null,
            null,
            meta()
        );
        const unfolded = received.mail.replace(/=\r\n/g, "").replace(/=3D/g, "=");
        assert.match(unfolded, /Subject: \[Shop\] New error: TypeError: total is undefined\r\n/);
        assert.match(unfolded, /buyer@example\.com/);
        assert.match(unfolded, /app\/cart\.ts:9/);
    });
});
