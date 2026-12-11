import { checksumMatches, parseSha256File, toHex } from "./checksum";

/** SHA-256 of the text "abc", the standard test vector. */
const DIGEST = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

describe("parseSha256File()", () => {
    it("reads a bare digest", () => {
        expect(parseSha256File(DIGEST)).toBe(DIGEST);
    });

    it("reads the digest from a line written by sha256sum, which adds the file name", () => {
        expect(parseSha256File(`${DIGEST}  status-board-1.4.0.apk\n`)).toBe(DIGEST);
    });

    it("lowercases an upper case digest", () => {
        expect(parseSha256File(DIGEST.toUpperCase())).toBe(DIGEST);
    });

    it("returns null for text that is not a digest", () => {
        expect(parseSha256File("<html>Not found</html>")).toBeNull();
        expect(parseSha256File("")).toBeNull();
        expect(parseSha256File(DIGEST.slice(0, 40))).toBeNull();
    });
});

describe("checksumMatches()", () => {
    it("is true for the same digest in any letter case", () => {
        expect(checksumMatches(DIGEST, DIGEST.toUpperCase())).toBe(true);
    });

    it("is false for a different digest", () => {
        expect(checksumMatches(DIGEST, "0".repeat(64))).toBe(false);
    });
});

describe("toHex()", () => {
    it("writes each byte as two lower case digits", () => {
        expect(toHex(new Uint8Array([0, 15, 255]))).toBe("000fff");
    });
});
