# Brand-first Projects Implementation Plan

> For agentic workers: use superpowers:executing-plans. Steps use checkboxes.

**Goal:** Replace the flat 84-card Projects page with one row per brand, and a brand page that shows every service of that brand (monitors, errors, server use, status pages) in one table.

**Architecture:** A pure layer `src/util-brands.js` groups the unified items from `buildAllProjects` into brands. Assignments and aliases live in one setting (`projectBrands`) behind two socket events. Both pages share one data loader mixin.

**Tech Stack:** Vue 3 options API, existing `ui/` components and tokens, socket.io, node:test.

**Spec:** the approved mockup in this session (brand rows worst first, plus an Ungrouped row; brand page with tabs Overview, Monitors, Errors, Servers, Status pages and a per-service table).

## Global Constraints

- Follow `DESIGN_SYSTEM.md`: `ui/` components, tokens from `src/assets/ui/theme.css`, BEM `.ui-<component>__<part>`.
- No em-dashes or en-dashes in UI copy or code comments. All visible strings go through `$t` with keys in `src/lang/en.json`.
- No migration: assignments are stored as JSON in `setting`.
- Brands are derived by name prefix, domain label, alias or explicit assignment, never by guesswork that cannot be undone from the UI.

## Review Focus

- Two unrelated items sharing a common first word ("System", "Main") must not become a brand by accident: a derived brand needs 2 or more items.
- A brand where every item is unknown or paused must not show as healthy.
- An assignment pointing at an item that no longer exists must be ignored, not crash.
- An empty or malformed `projectBrands` setting must load as empty config.
- A monitor URL that is an IP address or has no dot must not produce a domain token.

### Task 1: Grouping util
**Files:** Create `src/util-brands.js`, `test/backend-test/test-brands-util.js`; modify `src/util-projects.js` (export `STATUS_RANK`, add `url` to uptime items).
**Produces:** `buildBrands(items, config) -> {brands, ungrouped}`, `buildServices(brand) -> rows`, `emptyBrandConfig()`, `normalizeBrandConfig(raw)`, `brandSlug(name)`.
- [ ] Write the failing tests, see them fail, implement, see them pass, commit.

### Task 2: Save assignments
**Files:** Create `server/socket-handlers/project-brands-socket-handler.js`, `test/backend-test/test-project-brands.js`; modify `server/server.js`.
**Produces:** socket `getProjectBrands(cb) -> {ok, config}` and `setProjectBrands(config, cb) -> {ok}`, login required, config validated by `normalizeBrandConfig`.
- [ ] Test the validator and handler, implement, commit.

### Task 3: Shared loader
**Files:** Create `src/mixins/projects-source.js`; modify `src/pages/AllProjects.vue` to use it.
- [ ] Move fleet, error project, brand config loading and live reload into the mixin; the page keeps behaving the same.

### Task 4: Brands list page
**Files:** Rewrite the template of `src/pages/AllProjects.vue`; add keys to `src/lang/en.json`.
- [ ] One row per brand worst first, Ungrouped last, search and status filter, empty and loading states.

### Task 5: Brand page
**Files:** Create `src/pages/BrandDetail.vue`; modify `src/router.js` (`/projects/brand/:brandId`).
- [ ] Header with roll-up, tabs, service table, move-to-brand action for each item.

### Task 6: Verify
- [ ] eslint and stylelint on touched files, targeted tests, one `npm run build`, look at both pages in the browser, commit by path, merge into `development`, remove the worktree.
