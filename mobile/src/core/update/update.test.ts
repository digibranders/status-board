import { parseUpdateInfo, shouldShowPopup, updateAvailable, updateRowText, type UpdateInfo } from "./update";

const info: UpdateInfo = {
    version: "1.4.0",
    apkUrl: "https://example.test/status-board-1.4.0.apk",
    sha256Url: "https://example.test/status-board-1.4.0.apk.sha256",
    releaseUrl: "https://example.test/releases/app-v1.4.0",
    notes: "Faster alerts",
};

describe("parseUpdateInfo()", () => {
    it("reads a release from the server reply and drops the ok flag", () => {
        expect(parseUpdateInfo({ ok: true, ...info })).toEqual(info);
    });

    it("returns null when the server has no release", () => {
        expect(parseUpdateInfo({ ok: true, version: null })).toBeNull();
    });

    it("returns null when a download address is missing", () => {
        const { apkUrl: _apkUrl, ...withoutApk } = info;
        expect(parseUpdateInfo(withoutApk)).toBeNull();
    });

    it("returns null when the version is not plain numbers", () => {
        expect(parseUpdateInfo({ ...info, version: "latest" })).toBeNull();
    });

    it("returns null for a reply that is not an object", () => {
        expect(parseUpdateInfo("not json")).toBeNull();
        expect(parseUpdateInfo(null)).toBeNull();
    });

    it("treats missing notes as empty text", () => {
        const { notes: _notes, ...withoutNotes } = info;
        expect(parseUpdateInfo(withoutNotes)?.notes).toBe("");
    });
});

describe("updateAvailable()", () => {
    it("returns the release when it is newer than the installed version", () => {
        expect(updateAvailable("1.3.0", info)).toBe(info);
    });

    it("returns null when the installed version is the same or newer", () => {
        expect(updateAvailable("1.4.0", info)).toBeNull();
        expect(updateAvailable("1.5.0", info)).toBeNull();
    });

    it("returns null when there is no release", () => {
        expect(updateAvailable("1.3.0", null)).toBeNull();
    });
});

describe("shouldShowPopup()", () => {
    it("shows when an update is available and nothing was dismissed", () => {
        expect(shouldShowPopup({ installed: "1.3.0", info, dismissedVersion: null })).toBe(true);
    });

    it("stays quiet for the version the user chose Later on", () => {
        expect(shouldShowPopup({ installed: "1.3.0", info, dismissedVersion: "1.4.0" })).toBe(false);
    });

    it("shows again for a newer version than the one dismissed", () => {
        expect(shouldShowPopup({ installed: "1.3.0", info, dismissedVersion: "1.3.5" })).toBe(true);
    });

    it("is false when the phone is up to date", () => {
        expect(shouldShowPopup({ installed: "1.4.0", info, dismissedVersion: null })).toBe(false);
    });
});

describe("updateRowText()", () => {
    it("says it is checking while a check runs", () => {
        expect(updateRowText({ checking: true, failed: false, info: null, installed: "1.3.0" })).toBe("Checking");
    });

    it("says the phone is up to date when there is no newer release", () => {
        expect(updateRowText({ checking: false, failed: false, info: null, installed: "1.3.0" })).toBe("Up to date");
    });

    it("names the version that can be installed", () => {
        expect(updateRowText({ checking: false, failed: false, info, installed: "1.3.0" })).toBe("Version 1.4.0 available");
    });

    it("says the check failed rather than claiming up to date", () => {
        expect(updateRowText({ checking: false, failed: true, info: null, installed: "1.3.0" })).toBe("Could not check");
    });
});
