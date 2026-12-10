/*
 * A small highlighter for the source lines of a stack trace: strings, comments, numbers and common keywords. It
 * returns pieces for the template to render as text, never HTML, because the source comes from an event.
 */

const KEYWORDS = new Set(
    (
        "as async await break case catch class const continue def del elif else except export extends False false " +
        "finally for from function if import in is let new None not null or pass raise return self static super " +
        "switch this throw True true try type typeof undefined var while with yield and lambda interface"
    ).split(" ")
);

// Comments first, then quoted strings, numbers and words. Every alternative consumes its match, so it stays linear.
const TOKEN =
    /(\/\/.*$|#.*$)|("(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|`(?:\\.|[^`\\])*`?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g;

/**
 * @param {string} line Line of source
 * @returns {{text: string, kind: string}[]} Pieces that join back to the line
 */
export function highlight(line) {
    const pieces = [];
    let end = 0;
    for (const match of line.matchAll(TOKEN)) {
        const [text, comment, string, number, word] = match;
        const kind = comment ? "comment" : string ? "string" : number ? "number" : KEYWORDS.has(word) ? "keyword" : "";
        if (kind) {
            if (match.index > end) {
                pieces.push({ text: line.slice(end, match.index), kind: "" });
            }
            pieces.push({ text, kind });
            end = match.index + text.length;
        }
    }
    if (end < line.length) {
        pieces.push({ text: line.slice(end), kind: "" });
    }
    return pieces;
}
