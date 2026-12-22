const { test } = require("node:test");
const assert = require("node:assert");
const { canOpen } = require("../../src/util-access");

test("screens follow the role", () => {
    const may = (role, brands = null) => (path) => canOpen(path, { role, brands });
    const everything = ["/servers/new", "/settings/team", "/edit/4", "/add"];
    assert.ok(everything.every(may("admin")));

    const member = ["/add", "/edit/4", "/servers/2", "/reports", "/settings/tags", "/settings"];
    assert.ok(member.every(may("member")));
    assert.ok(!["/servers/new", "/add-status-page", "/settings/team", "/settings/general"].some(may("member")));

    assert.ok(["/dashboard/4", "/servers", "/errors/projects", "/settings/security"].every(may("viewer")));
    assert.ok(!["/add", "/add?type=server-metric&server=1", "/maintenance/edit/1", "/settings/tags"].some(may("viewer")));

    assert.ok(["/incidents/3", "/settings/mobile-app"].every(may("notify")));
    assert.ok(!["/errors", "/servers", "/reports"].some(may("notify")));

    assert.ok(["/projects", "/errors", "/errors/12", "/list"].every(may("viewer", ["Acme"])));
    assert.ok(!["/servers", "/errors/projects", "/errors/releases", "/errors/speed", "/reports", "/add"].some(may("member", ["Acme"])));
});
