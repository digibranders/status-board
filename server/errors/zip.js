const zlib = require("node:zlib");
const { promisify } = require("node:util");

const inflateRaw = promisify(zlib.inflateRaw);

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const MAX_TOTAL_BYTES = 300 * 1024 * 1024;

/**
 * Read a zip archive held in memory. Sentry artifact bundles put an 8 byte "SYSB" header in front of the zip, which
 * is why every offset is shifted by what precedes the archive.
 * shortcut: no ZIP64, add it if a bundle ever passes 4 GB or 65535 files.
 * @param {Buffer} buffer Archive
 * @returns {Promise<Map<string, Buffer>>} File contents by name
 * @throws {Error} When it is not a readable zip or unpacks to more than the limit
 */
async function readZip(buffer) {
    let end = buffer.length - 22;
    while (end >= 0 && buffer.readUInt32LE(end) !== END_OF_DIRECTORY) {
        end--;
    }
    if (end < 0) {
        throw new Error("Not a zip archive");
    }
    const count = buffer.readUInt16LE(end + 10);
    const directorySize = buffer.readUInt32LE(end + 12);
    const directoryOffset = buffer.readUInt32LE(end + 16);
    const shift = end - directorySize - directoryOffset;

    const files = new Map();
    let entry = shift + directoryOffset;
    let total = 0;

    for (let i = 0; i < count; i++) {
        if (buffer.readUInt32LE(entry) !== DIRECTORY_ENTRY) {
            throw new Error("Damaged zip archive");
        }
        const method = buffer.readUInt16LE(entry + 10);
        const packedSize = buffer.readUInt32LE(entry + 20);
        const nameLength = buffer.readUInt16LE(entry + 28);
        const extraLength = buffer.readUInt16LE(entry + 30);
        const commentLength = buffer.readUInt16LE(entry + 32);
        const local = shift + buffer.readUInt32LE(entry + 42);
        const name = buffer.toString("utf8", entry + 46, entry + 46 + nameLength);

        const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
        const packed = buffer.subarray(start, start + packedSize);
        let content;
        if (method === 0) {
            content = packed;
        } else if (method === 8) {
            content = await inflateRaw(packed, { maxOutputLength: MAX_TOTAL_BYTES - total || 1 });
        } else {
            throw new Error(`Unsupported zip compression ${method}`);
        }
        total += content.length;
        if (total > MAX_TOTAL_BYTES) {
            throw new Error("Zip archive is too large");
        }
        files.set(name, content);
        entry += 46 + nameLength + extraLength + commentLength;
    }
    return files;
}

module.exports = {
    readZip,
};
