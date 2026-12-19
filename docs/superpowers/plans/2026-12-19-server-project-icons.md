# Task 27: project icons from the CDN

Adds an optional icon to each server project, loaded from the owner's CDN. Extends the phase 1 plan (`2026-12-19-server-monitoring-phase-1.md`). The backend half runs after Task 18 is committed. The UI half is independent once the reply shapes below are agreed.

## Decision (owner, 2026-12-19)

- Icons are hosted on the Cloudflare R2 bucket `oyechats-cdn`, served at `https://cdn.oyechats.com`, under the folder `status-board/icons/`.
- The owner uploads icons by hand. Status Board never writes to the bucket and never fetches icon files itself. The browser loads the image directly.
- Chart colours stay. The icon is shown next to the project name and next to the colour swatch, not instead of it.

## Rules for an icon URL

An icon URL is valid only when all of these hold. The same check runs on the server when saving, and the UI repeats it for early feedback.
- At most 500 characters, parses with `new URL`.
- Scheme `https:`, no username or password, no port, no query string, no fragment.
- Host (lower case) is in the allow list. Default `cdn.oyechats.com`, overridable with the environment variable `SB_ICON_HOSTS` (comma separated).
- Path starts with the prefix `/status-board/icons/`, overridable with `SB_ICON_PATH_PREFIX`, and ends with `.png`, `.webp`, `.jpg`, `.jpeg` or `.svg`.
- An empty string or null clears the icon.

Recommended file shape (not enforced): square PNG or WebP, 128 by 128 pixels, under 50 KB, named `<project-slug>.png` where the slug is the project name lower-cased with runs of non-letters and digits turned into one hyphen.

## Backend half (Antigravity, after Task 18)

**Files:** Create `db/knex_migrations/2026-12-21-0000-server-project-icon.js`, `server/servers/icon.js`, Test `test/backend-test/test-servers-icon.js`; Modify `server/servers/projects.js`, `server/servers/metrics.js`, `server/socket-handlers/server-socket-handler.js`, `docs/superpowers/plans/servers-ui-contract-notes.md`

**Interfaces:**
- Migration adds `server_project.icon_url` (string 500, nullable).
- `iconConfig(env = process.env): {hosts: string[], pathPrefix: string, baseUrl: string}` where `baseUrl` is `https://<first host><pathPrefix>`.
- `validateIconUrl(value: unknown, config = iconConfig()): string | null` returns the normalised URL, or null for empty input, and throws `Error("Icon URL is not allowed")` for anything that breaks the rules above.
- `createProject` and `saveProject` accept `iconUrl` and store it through `validateIconUrl`. `publicProject` returns `iconUrl` (string or null).
- Reply changes (also written into the contract notes file): `getFleet` `servers[].projects[]` gets `iconUrl`; `getServerStacked` `series[]` gets `iconUrl` (null for Other and Unassigned); `getServerProjects` `projects[]` gets `iconUrl` and the reply gets `iconBaseUrl`; `getServerProjectEvents` `project` gets `iconUrl`.

- [ ] **Step 1: Failing tests** in `test-servers-icon.js`: `accepts a cdn.oyechats.com https png under the prefix`, `rejects http`, `rejects another host and a lookalike host such as cdn.oyechats.com.evil.example`, `rejects userinfo, port, query and fragment`, `rejects a path outside the prefix and path traversal such as /status-board/icons/../x.png`, `rejects other extensions such as .html and .js`, `empty string and null clear the icon`, `SB_ICON_HOSTS adds a second host`, `saveProject stores and returns iconUrl and a bad URL leaves the old value unchanged`, `another user cannot set an icon on someone else's project`, `getServerProjects returns iconBaseUrl`.
- [ ] **Step 2:** Run `TEST_BACKEND=1 node --import=tsx --test test/backend-test/test-servers-icon.js`. Expect FAIL.
- [ ] **Step 3:** Implement. Compare hosts exactly after `URL` parsing (never with `includes` or `endsWith`), and decode the path once before checking for `..`.
- [ ] **Step 4:** Rerun. Expect PASS, then `npx eslint server/servers`.
- [ ] **Step 5:** Commit `feat: project icons from the CDN`.

## UI half (UI session)

**Files:** Create `src/components/servers/ProjectIcon.vue`; Modify `ServerCard.vue`, `ProjectCard.vue`, `StackedUsageChart.vue` (legend), `src/pages/Servers.vue` (attention strip), `src/pages/ServerProject.vue` (header), `RulesEditor.vue`, `src/util-servers.js`, `src/lang/en.json`, Test `test/backend-test/test-servers-util.js`

**Interfaces:**
- `ProjectIcon` props `{url: string | null, name: string, color?: string, size?: "sm" | "md" | "lg"}`. Renders an `<img>` with `referrerpolicy="no-referrer"`, `loading="lazy"`, `decoding="async"`, empty `alt` (the name is always printed beside it), fixed square size, the design system radius. When `url` is empty or the image fails to load, it shows a letter badge: first letter of the name, in the project colour with readable text.
- `iconInitial(name): string` (first letter or digit, upper case, `?` when none), `suggestedIconUrl(baseUrl, name): string` (`baseUrl` + slug + `.png`), `projectSlug(name): string`, `looksLikeIconUrl(value): boolean` (https and an image extension, for early feedback only, never trusted).

Where it shows: before the name in fleet card project chips, in `ProjectCard` header, in the project page header, in the attention strip for project items, and in the stacked chart legend next to the colour swatch (the swatch stays). The chart.js tooltip stays text only.

Rules editor: an "Icon URL" field under the name with a short hint ("Upload the image to the CDN folder first"), a "Use suggested address" button that fills `suggestedIconUrl(iconBaseUrl, name)`, a live preview using `ProjectIcon`, and the server's error text when save fails. Empty is allowed.

- [ ] **Step 1: Failing tests** in `test-servers-util.js`: `projectSlug("Social publisher") is "social-publisher"`, `projectSlug("  Status Board! ") is "status-board"`, `suggestedIconUrl("https://cdn.oyechats.com/status-board/icons/", "Status Board") is "https://cdn.oyechats.com/status-board/icons/status-board.png"`, `iconInitial("fynix") is "F"`, `iconInitial("") is "?"`, `looksLikeIconUrl("http://x/a.png") is false`.
- [ ] **Step 2:** Run the file. Expect FAIL.
- [ ] **Step 3:** Implement helpers and the component, then wire the places above. Check both themes, a project with a working icon, one with a broken URL (shows the badge), and one with none.
- [ ] **Step 4:** Rerun the test file, eslint and stylelint on touched files. Expect clean. Run the translations test.
- [ ] **Step 5:** Commit `feat(ui): project icons`.

## Owner steps (not code)

1. In the Cloudflare dashboard, bucket `oyechats-cdn`, create the folder `status-board/icons/` and upload one image per project.
2. Paste the address into the project's rules editor, or use "Use suggested address" after naming the file by the slug.

## Review Focus for this task

- A lookalike host (`cdn.oyechats.com.evil.example`, `evil.example/cdn.oyechats.com`) must be rejected.
- An icon that 404s or is slow must never break or shift the layout: fixed size, badge fallback.
- An SVG icon is only ever loaded as an `<img>`, never inlined.
- No icon request sends the page address (`referrerpolicy="no-referrer"`).
