const { describe, test } = require("node:test");
const assert = require("node:assert");
const zlib = require("node:zlib");

const { decodeBody, parseEnvelope } = require("../../server/errors/envelope");
const { normalizeEvent, isNoise } = require("../../server/errors/normalize");
const { describeIssue } = require("../../server/errors/grouping");

const event = (extra) => normalizeEvent({ event_id: "a".repeat(32), ...extra });
const thrown = (type, value, frames) => ({ exception: { values: [{ type, value, stacktrace: { frames } }] } });

describe("envelope", () => {
    test("reads length-prefixed and newline-terminated items", () => {
        const payload = JSON.stringify({ message: "line\nbreak" });
        const body = Buffer.from(
            `{"event_id":"abc"}\n{"type":"event","length":${Buffer.byteLength(payload)}}\n${payload}\n` +
                `{"type":"client_report"}\n{"a":1}\n`
        );
        const { header, items } = parseEnvelope(body);
        assert.strictEqual(header.event_id, "abc");
        assert.deepStrictEqual(
            items.map((item) => item.header.type),
            ["event", "client_report"]
        );
        assert.strictEqual(JSON.parse(items[0].payload).message, "line\nbreak");
    });

    test("rejects bytes that are not an envelope", () => {
        assert.throws(() => parseEnvelope(Buffer.from("not json")));
    });

    test("decodes each compression and stops a compression bomb", async () => {
        const text = Buffer.from("hello");
        for (const [encoding, packed] of [
            ["gzip", zlib.gzipSync(text)],
            ["br", zlib.brotliCompressSync(text)],
            ["deflate", zlib.deflateSync(text)],
        ]) {
            assert.strictEqual((await decodeBody(packed, encoding, 100)).toString(), "hello", encoding);
        }
        await assert.rejects(() => decodeBody(zlib.gzipSync(Buffer.alloc(1000)), "gzip", 100));
    });
});

describe("normalizeEvent", () => {
    test("removes secrets wherever they are", () => {
        const clean = event({
            request: {
                url: "https://app.test/pay?token=abc123&page=2",
                headers: { Authorization: "Bearer x", Cookie: "sid=1", Accept: "json" },
                cookies: { sid: "1" },
            },
            extra: { password: "hunter2", note: "ok" },
        });
        assert.strictEqual(clean.request.headers.Authorization, "[Filtered]");
        assert.strictEqual(clean.request.headers.Cookie, "[Filtered]");
        assert.strictEqual(clean.request.headers.Accept, "json");
        assert.strictEqual(clean.extra.password, "[Filtered]");
        assert.strictEqual(clean.extra.note, "ok");
        assert.strictEqual(clean.request.url, "https://app.test/pay?token=[Filtered]&page=2");
        assert.ok(!JSON.stringify(clean).includes("hunter2"));
    });

    test("bounds hostile input", () => {
        let deep = "x";
        for (let i = 0; i < 50; i++) {
            deep = { deep };
        }
        const clean = event({ message: "m".repeat(50000), extra: { deep, list: new Array(5000).fill(1) } });
        assert.ok(clean.message.length <= 8192);
        assert.ok(clean.extra.list.length <= 100);
        assert.ok(JSON.stringify(clean.extra.deep).length < 1000);
    });

    test("drops browser extension noise but keeps real errors", () => {
        assert.ok(
            isNoise(event(thrown("TypeError", "x", [{ filename: "chrome-extension://abc/inject.js", function: "a" }])))
        );
        assert.ok(
            isNoise(event(thrown("TypeError", "undefined is not an object (evaluating 'window.ethereum.x')", [])))
        );
        assert.ok(!isNoise(event(thrown("TypeError", "x is not a function", [{ filename: "app.js" }]))));
    });
});

describe("grouping", () => {
    const frames = (line) => [{ filename: "/srv/app/pay.py", function: "charge", lineno: line, in_app: true }];

    test("line numbers and values do not split an issue", () => {
        const one = describeIssue(event(thrown("ValueError", "order 17 failed", frames(10))));
        const two = describeIssue(event(thrown("ValueError", "order 99 failed", frames(25))));
        assert.strictEqual(one.fingerprint, two.fingerprint);
        assert.strictEqual(one.title, "ValueError: order 17 failed");
        assert.strictEqual(one.culprit, "charge in /srv/app/pay.py");
    });

    test("different functions are different issues", () => {
        const one = describeIssue(event(thrown("ValueError", "bad", frames(1))));
        const two = describeIssue(event(thrown("ValueError", "bad", [{ ...frames(1)[0], function: "refund" }])));
        assert.notStrictEqual(one.fingerprint, two.fingerprint);
    });

    test("messages group by template, or by the text with ids removed", () => {
        const a = describeIssue(event({ logentry: { message: "user %s failed", formatted: "user 1 failed" } }));
        const b = describeIssue(event({ logentry: { message: "user %s failed", formatted: "user 2 failed" } }));
        assert.strictEqual(a.fingerprint, b.fingerprint);
        const c = describeIssue(event({ message: "sub 3f2a9c1e-aaaa-bbbb-cccc-1234567890ab missing" }));
        const d = describeIssue(event({ message: "sub 99999999-aaaa-bbbb-cccc-1234567890ab missing" }));
        assert.strictEqual(c.fingerprint, d.fingerprint);
    });

    test("a memory address in the message template does not split an issue", () => {
        const unclosed = (address) =>
            describeIssue(event({ logentry: { message: `Unclosed session <ClientSession object at ${address}>` } }));
        assert.strictEqual(unclosed("0x7f1a2b3c4d50").fingerprint, unclosed("0x7f9988776650").fingerprint);
    });

    test("minified bundle stacks group by type and message", () => {
        const chunk = (file, names) =>
            names.map((name) => ({ filename: `/app/.next/server/chunks/${file}`, function: name, lineno: 69 }));
        const failed = (file, names, value) => describeIssue(event(thrown("Error", value, chunk(file, names))));
        const one = failed("_16hmq6onuyp25._.js", ["i", "C", "y"], "email failed: 401");
        assert.strictEqual(
            one.fingerprint,
            failed("_0abx7k2mnpq41._.js", ["i", "O", "P", "y"], "email failed: 401").fingerprint
        );
        assert.notStrictEqual(one.fingerprint, failed("_16hmq6onuyp25._.js", ["i", "C", "y"], "disk full").fingerprint);
    });

    test("minified stacks without a message stay apart per route", () => {
        const failed = (transaction) =>
            describeIssue(
                event({
                    transaction,
                    ...thrown("Error", "", [{ filename: "/app/.next/server/chunks/a.js", function: "y", lineno: 1 }]),
                })
            );
        assert.notStrictEqual(failed("GET /a").fingerprint, failed("GET /b").fingerprint);
    });

    test("a bundle frame with a real function name still groups by stack", () => {
        const failed = (name) =>
            describeIssue(
                event(thrown("Error", "x", [{ filename: "/app/.next/server/chunks/a.js", function: name, lineno: 1 }]))
            );
        assert.notStrictEqual(failed("sendInvoice").fingerprint, failed("sendReminder").fingerprint);
    });

    test("an SDK fingerprint wins, and {{ default }} extends it", () => {
        const a = describeIssue(event({ message: "one", fingerprint: ["payments"] }));
        const b = describeIssue(event({ message: "two", fingerprint: ["payments"] }));
        assert.strictEqual(a.fingerprint, b.fingerprint);
        const c = describeIssue(event({ message: "one", fingerprint: ["{{ default }}", "eu"] }));
        const d = describeIssue(event({ message: "two", fingerprint: ["{{ default }}", "eu"] }));
        assert.notStrictEqual(c.fingerprint, d.fingerprint);
    });
});

describe("hostile events", () => {
    const quick = (name, work) => {
        const started = Date.now();
        const result = work();
        assert.ok(Date.now() - started < 1000, `${name} took ${Date.now() - started} ms`);
        return result;
    };

    test("scrubbing stays fast on text made to backtrack", () => {
        quick("scrub", () => event({ extra: { list: new Array(100).fill("?key".repeat(2048)) } }));
    });

    test("grouping stays fast on repeated default fingerprints", () => {
        const values = new Array(100).fill({ type: "E", value: "a.".repeat(4096) });
        const clean = quick("normalize", () =>
            event({ fingerprint: new Array(100).fill("{{default}}"), exception: { values } })
        );
        quick("group", () => describeIssue(clean));
        assert.ok(clean.exceptions.length <= 10);
    });

    test("frames keep only the fields and types the page expects", () => {
        const [frame] = event(
            thrown("E", "x", [
                {
                    filename: 42,
                    lineno: "7",
                    context_line: "x",
                    pre_context: 1000000000,
                    vars: 1000000000,
                    symbolicated: true,
                },
            ])
        ).exceptions[0].frames;
        assert.strictEqual(frame.filename, "42");
        assert.strictEqual(frame.lineno, undefined);
        assert.deepStrictEqual(frame.pre_context, []);
        assert.strictEqual(frame.vars, undefined);
        assert.strictEqual(frame.symbolicated, undefined);
    });

    test("secrets without a leading question mark are removed", () => {
        const clean = event({
            request: { query_string: "token=abc123", data: "password=hunter2&x=1", url: "https://x/#access_token=zz" },
        });
        assert.strictEqual(clean.request.query_string, "token=[Filtered]");
        assert.strictEqual(clean.request.data, "password=[Filtered]&x=1");
        assert.strictEqual(clean.request.url, "https://x/#access_token=[Filtered]");
    });

    test("an ordinary pair of strings is not mistaken for a secret header", () => {
        assert.deepStrictEqual(event({ fingerprint: ["token-x", "{{ default }}"] }).fingerprint, [
            "token-x",
            "{{ default }}",
        ]);
        const headers = event({ request: { headers: [["Authorization", "Bearer x"]] } }).request.headers;
        assert.deepStrictEqual(headers, [["Authorization", "[Filtered]"]]);
    });

    test("secrets written into source lines are removed", () => {
        const [frame] = event(
            thrown("E", "x", [
                {
                    context_line: '    api_key = "sk_live_abc"',
                    pre_context: ["const apiToken: string = 'abc';", 'db.connect({ password: "p w" })'],
                    post_context: ['label = "kept"'],
                },
            ])
        ).exceptions[0].frames;
        assert.strictEqual(frame.context_line, '    api_key = "[Filtered]"');
        assert.deepStrictEqual(frame.pre_context, [
            "const apiToken: string = '[Filtered]';",
            'db.connect({ password: "[Filtered]" })',
        ]);
        assert.deepStrictEqual(frame.post_context, ['label = "kept"']);
        const hostile = new Array(10).fill("token".repeat(60));
        quick("source lines", () =>
            event(thrown("E", "x", new Array(50).fill({ context_line: "token".repeat(60), pre_context: hostile })))
        );
    });

    test("an envelope with a flood of items is refused", () => {
        assert.throws(() => parseEnvelope(Buffer.from("{}\n" + "{}\n\n".repeat(1000))));
    });

    test("a Vite rebuild stays the same issue", () => {
        const at = (file) =>
            describeIssue(event(thrown("E", "x", [{ filename: `https://a.test/assets/${file}`, function: "f" }])));
        assert.strictEqual(at("index-DiwrgTda.js").fingerprint, at("index-B7xk2LqP.js").fingerprint);
    });
});
