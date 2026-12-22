import { onCallAt, onCallText, type Rota } from "./oncall";

const rota: Rota = {
    members: ["a", "b"],
    startsAt: "2026-12-01T09:00:00.000Z",
    shiftDays: 7,
    covers: [
        { accountId: "b", from: "2026-12-02T00:00:00.000Z", to: "2026-12-04T00:00:00.000Z" },
        { accountId: "c", from: "2026-12-03T00:00:00.000Z", to: "2026-12-04T00:00:00.000Z" },
    ],
};
const at = (text: string) => Date.parse(text);

describe("onCallAt()", () => {
    it("follows the turns", () => {
        expect(onCallAt(rota, at("2026-12-01T08:59:59Z"))).toBeNull();
        expect(onCallAt(rota, at("2026-12-01T09:00:00Z"))).toBe("a");
        expect(onCallAt(rota, at("2026-12-08T09:00:00Z"))).toBe("b");
        expect(onCallAt(rota, at("2026-12-15T09:00:00Z"))).toBe("a");
    });

    it("lets the cover that was added last win", () => {
        expect(onCallAt(rota, at("2026-12-02T12:00:00Z"))).toBe("b");
        expect(onCallAt(rota, at("2026-12-03T12:00:00Z"))).toBe("c");
        expect(onCallAt({ ...rota, members: [] }, at("2026-12-03T12:00:00Z"))).toBeNull();
    });
});

it("onCallText() names the person, nobody or everyone", () => {
    const people = [{ id: "a", name: "Meera" }];
    expect(onCallText({ rota, people }, at("2026-12-01T10:00:00Z"))).toBe("Meera is on call.");
    expect(onCallText({ rota, people }, at("2026-11-01T10:00:00Z"))).toBe("Nobody is on call.");
    expect(onCallText({ rota: { ...rota, members: [] }, people }, 0)).toBe("Phone alerts go to all phones at once.");
});
