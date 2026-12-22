import { parseAccess, permissionsOf } from "./access";

const can = (role: string, brands: string[] | null = null) =>
    Object.entries(permissionsOf({ role, brands }))
        .filter(([, allowed]) => allowed)
        .map(([name]) => name);

describe("permissionsOf()", () => {
    it("follows the roles of the server", () => {
        expect(can("admin")).toEqual(["isAdmin", "canEdit", "canRespond", "seesErrors", "seesAll"]);
        expect(can("member")).toEqual(["canEdit", "canRespond", "seesErrors", "seesAll"]);
        expect(can("viewer")).toEqual(["seesErrors", "seesAll"]);
        expect(can("notify")).toEqual(["canRespond"]);
    });

    it("lets someone limited to brands follow and respond, not edit", () => {
        expect(can("member", ["kestrel"])).toEqual(["canRespond", "seesErrors"]);
        expect(can("member", [])).toEqual(["canRespond", "seesErrors"]);
    });

    it("hides editing but keeps acknowledging until the server has answered", () => {
        expect(permissionsOf(null)).toMatchObject({ isAdmin: false, canEdit: false, canRespond: true });
    });
});

describe("parseAccess()", () => {
    it("reads the role and brands, and takes an older server's silence as the owner", () => {
        expect(parseAccess({ role: "member", brands: ["kestrel"] })).toEqual({ role: "member", brands: ["kestrel"] });
        expect(parseAccess({ role: "viewer", brands: null })).toEqual({ role: "viewer", brands: null });
        expect(parseAccess(undefined)).toEqual({ role: "admin", brands: null });
    });
});
