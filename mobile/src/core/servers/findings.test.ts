import { findingFix, findingTitle } from "./findings";

describe("findingTitle()", () => {
    it("words sign-in alerts and open ports", () => {
        expect(findingTitle({ kind: "guessed", subject: "root", data: { user: "root", ip: "203.0.113.9", failures: 14 } })).toBe(
            "Possible break-in: root signed in from 203.0.113.9 after 14 failed tries"
        );
        expect(findingTitle({ kind: "password", subject: "deploy", data: {} })).toBe("deploy signed in over SSH with a password");
        expect(findingTitle({ kind: "port", subject: "5432", data: { service: "PostgreSQL" } })).toBe("PostgreSQL is open to the internet on port 5432");
        expect(findingTitle({ kind: "port", subject: "9000", data: {} })).toBe("Port 9000 is open to the internet");
    });

    it("still shows a kind it does not know", () => {
        expect(findingTitle({ kind: "newer", subject: "disk", data: {} })).toBe("disk");
        expect(findingFix("newer")).toBe("");
    });
});
