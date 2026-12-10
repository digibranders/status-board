const zlib = require("node:zlib");
const { promisify } = require("node:util");

const DECOMPRESSORS = {
    gzip: promisify(zlib.gunzip),
    deflate: promisify(zlib.inflate),
    br: promisify(zlib.brotliDecompress),
    zstd: zlib.zstdDecompress ? promisify(zlib.zstdDecompress) : null,
};

// A real envelope holds a handful of items
const MAX_ITEMS = 100;

/**
 * Undo the transfer compression an SDK applied.
 * @param {Buffer} body Raw request body
 * @param {string} encoding Content-Encoding header, empty for none
 * @param {number} maxBytes Refuse to inflate beyond this size
 * @returns {Promise<Buffer>} Decoded body
 * @throws {Error} For an unknown encoding, corrupt data or an oversized result
 */
async function decodeBody(body, encoding, maxBytes) {
    const name = (encoding || "identity").trim().toLowerCase();
    if (name === "identity") {
        if (body.length > maxBytes) {
            throw new Error("Body is too large");
        }
        return body;
    }
    const decompress = DECOMPRESSORS[name];
    if (!decompress) {
        throw new Error(`Unsupported content encoding ${name}`);
    }
    return decompress(body, { maxOutputLength: maxBytes });
}

/**
 * Split a Sentry envelope: one JSON header line, then items, each a JSON header line followed by its payload.
 * @see https://develop.sentry.dev/sdk/foundations/envelopes/
 * @param {Buffer} body Decoded envelope
 * @returns {{header: object, items: {header: object, payload: Buffer}[]}} Parsed envelope
 * @throws {Error} When a header line is not JSON or there are too many items
 */
function parseEnvelope(body) {
    let offset = 0;
    const readLine = () => {
        const end = body.indexOf(0x0a, offset);
        const stop = end === -1 ? body.length : end;
        const line = body.subarray(offset, stop);
        offset = stop + 1;
        return line;
    };

    const header = JSON.parse(readLine().toString("utf8"));
    const items = [];

    while (offset < body.length) {
        const headerLine = readLine();
        if (headerLine.length === 0) {
            continue;
        }
        const itemHeader = JSON.parse(headerLine.toString("utf8"));
        let payload;
        if (Number.isInteger(itemHeader.length) && itemHeader.length >= 0) {
            payload = body.subarray(offset, offset + itemHeader.length);
            offset += itemHeader.length + 1;
        } else {
            payload = readLine();
        }
        items.push({ header: itemHeader, payload });
        if (items.length > MAX_ITEMS) {
            throw new Error("Too many items");
        }
    }

    return { header, items };
}

module.exports = {
    decodeBody,
    parseEnvelope,
};
