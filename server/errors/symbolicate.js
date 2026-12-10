const fs = require("node:fs/promises");
const path = require("node:path");
const { AnyMap, originalPositionFor, sourceContentFor } = require("@jridgewell/trace-mapping");
const { log } = require("../../src/util");
const { artifactDir } = require("./paths");
const { scrubCode } = require("./normalize");
const { DEBUG_ID, markUsed } = require("./artifacts");

const CONTEXT_LINES = 5;
// Parsed maps take several times their file size in memory, and the server may be small
const CACHE_BYTES = 24 * 1024 * 1024;
// Reading a map blocks the process, and an event can name any number of them
const MAX_MAPS_PER_EVENT = 8;

const cache = new Map();
let cachedBytes = 0;

/**
 * @param {number} projectId Project
 * @param {string} debugId Debug ID of the minified file
 * @returns {Promise<?object>} Parsed source map, or null when none was uploaded
 */
async function loadMap(projectId, debugId) {
    const key = `${projectId}/${debugId}`;
    if (cache.has(key)) {
        const entry = cache.get(key);
        cache.delete(key);
        cache.set(key, entry);
        return entry.map;
    }
    let map;
    let bytes;
    try {
        const text = await fs.readFile(path.join(artifactDir(projectId), `${debugId}.map`), "utf8");
        bytes = text.length;
        map = new AnyMap(text);
    } catch (e) {
        if (e.code !== "ENOENT") {
            log.warn("errors", `Cannot read source map ${key}: ${e.message}`);
        }
        return null;
    }
    await markUsed(projectId, debugId);
    cache.set(key, { map, bytes });
    cachedBytes += bytes;
    // The newest map stays even when it alone is over the budget
    for (const [oldest, entry] of cache) {
        if (cachedBytes <= CACHE_BYTES || cache.size === 1) {
            break;
        }
        cache.delete(oldest);
        cachedBytes -= entry.bytes;
    }
    return map;
}

/**
 * @param {string} source Source path as the map names it
 * @returns {string} Path without bundler prefixes
 */
function cleanSource(source) {
    return source.replace(/^[a-z-]+:\/\/(\/|_N_E\/)?/i, "").replace(/^(\.\.?\/)+/, "");
}

/**
 * Translate minified frames back to the source, using the maps uploaded for the files the event names.
 * Frames without a map are left as they are.
 * @param {number} projectId Project
 * @param {object} event Normalised event, changed in place
 * @returns {Promise<void>}
 */
async function symbolicate(projectId, event) {
    const debugIds = new Map(
        event.debugImages
            .filter((image) => image.type === "sourcemap" && DEBUG_ID.test(String(image.debug_id).toLowerCase()))
            .map((image) => [image.code_file, String(image.debug_id).toLowerCase()])
    );
    if (debugIds.size === 0) {
        return;
    }

    // Splitting a large source file once per frame would stall the process
    const sources = new Map();
    const used = new Set();

    for (const exception of event.exceptions) {
        // Frames run from the outermost caller to the throwing function
        let callerName = null;
        for (const frame of exception.frames) {
            const debugId = debugIds.get(frame.abs_path) ?? debugIds.get(frame.filename);
            const allowed = debugId && (used.has(debugId) || used.size < MAX_MAPS_PER_EVENT);
            if (allowed) {
                used.add(debugId);
            }
            const map = allowed ? await loadMap(projectId, debugId) : null;
            if (!map || !(frame.lineno >= 1)) {
                callerName = null;
                continue;
            }
            const found = originalPositionFor(map, { line: frame.lineno, column: Math.max((frame.colno ?? 1) - 1, 0) });
            if (!found.source) {
                callerName = null;
                continue;
            }
            const key = `${debugId}:${found.source}`;
            if (!sources.has(key)) {
                sources.set(key, sourceContentFor(map, found.source)?.split("\n") ?? []);
            }
            const lines = sources.get(key);
            const index = found.line - 1;

            // A map names the identifier at a position. At a call site that is the function being called, so the
            // name of this frame's function is the one found at its caller.
            const calledName = found.name;
            Object.assign(frame, {
                filename: cleanSource(found.source),
                lineno: found.line,
                colno: found.column + 1,
                function: callerName ?? frame.function,
                in_app: !found.source.includes("node_modules"),
                pre_context: lines.slice(Math.max(index - CONTEXT_LINES, 0), index).map(scrubCode),
                context_line: lines[index] === undefined ? undefined : scrubCode(lines[index]),
                post_context: lines.slice(index + 1, index + 1 + CONTEXT_LINES).map(scrubCode),
                symbolicated: true,
            });
            callerName = calledName;
        }
    }
}

module.exports = {
    symbolicate,
};
