/** Screens for admins only. The server refuses their events for everyone else, this keeps the links out of sight. */
const ADMIN = [
    /^\/servers\/new/,
    /^\/runners\/new/,
    /^\/add-status-page/,
    /^\/errors\/projects\/new/,
    /^\/errors\/projects\/\d+\/(settings|setup)/,
];
const EDIT = [/^\/(add|add-websites|edit|clone|add-maintenance)(\/|$)/, /^\/maintenance\/(edit|clone)\//];
const FOLLOW = /^\/(dashboard|list|incidents)(\/|$)/;
const PERSONAL_SETTINGS = ["appearance", "security", "mobile-app", "about"];

/**
 * Whether a screen is of any use to someone. Keep it in step with server/team/gate.js, which is what protects the data.
 * @param {string} path Address inside the app
 * @param {{role: string, brands: ?string[]}} access Who is signed in
 * @returns {boolean} True when they can use it
 */
export function canOpen(path, { role, brands }) {
    if (role === "admin") {
        return true;
    }
    // Links may carry a query, and the rules below are about the screen
    path = path.split(/[?#]/)[0];
    const setting = /^\/settings\/([\w-]+)/.exec(path);
    if (setting) {
        return PERSONAL_SETTINGS.includes(setting[1]) || (setting[1] === "tags" && role === "member" && !brands);
    }
    if (ADMIN.some((pattern) => pattern.test(path))) {
        return false;
    }
    if (EDIT.some((pattern) => pattern.test(path))) {
        return role === "member" && !brands;
    }
    if (FOLLOW.test(path) || path === "/settings") {
        return true;
    }
    if (role === "notify") {
        return false;
    }
    return !brands || /^\/(projects|errors)(\/(?!projects|releases|speed)|$)/.test(path);
}
