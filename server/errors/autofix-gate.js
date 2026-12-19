// Network and upstream failures: the app is fine, something it talks to is not
const INFRA = /ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|\b50[234]\b|Failed to fetch|NetworkError|Load failed/i;
// Browser noise that no code change in the app can remove
const CLIENT_NOISE = /ChunkLoadError|Loading (CSS )?chunk|ResizeObserver loop|Script error\.?$/i;
// Code that is not ours: dependencies, browser extensions and eval'd code
const THIRD_PARTY_PATH = /node_modules|chrome-extension:|moz-extension:|safari-(web-)?extension:|<anonymous>/;
const FIXABLE_LEVELS = ["error", "fatal"];

/**
 * @param {object} frame Normalised stack frame
 * @returns {boolean} True when the frame is the app's own code
 */
function isAppFrame(frame) {
    return frame.in_app !== false && !THIRD_PARTY_PATH.test(`${frame.abs_path ?? ""} ${frame.filename ?? ""}`);
}

/**
 * Decide whether an error looks like a bug in the app's own code. Rules run in order and the first match wins.
 * @param {object} event Normalised event from `normalizeEvent`
 * @returns {{verdict: "fix"|"skip", category: "code_bug"|"infra"|"client_noise"|"third_party"|"low_level", reason: string}} Verdict
 */
function classifyForAutofix(event) {
    const skip = (category, reason) => ({ verdict: "skip", category, reason });
    const exceptions = event.exceptions ?? [];

    if (!FIXABLE_LEVELS.includes(event.level)) {
        return skip("low_level", `level is ${event.level}`);
    }

    const last = exceptions[exceptions.length - 1];
    const text = last ? `${last.type ?? ""}: ${last.value ?? ""}` : (event.message ?? "");
    if (INFRA.test(text)) {
        return skip("infra", "network or upstream failure");
    }
    if (CLIENT_NOISE.test(text)) {
        return skip("client_noise", "browser noise");
    }

    if (!exceptions.some((entry) => (entry.frames ?? []).some(isAppFrame))) {
        return skip("third_party", "no stack frame in the app's own code");
    }
    return { verdict: "fix", category: "code_bug", reason: "error thrown from the app's own code" };
}

module.exports = { classifyForAutofix };
