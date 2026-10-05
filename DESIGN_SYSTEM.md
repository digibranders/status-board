# Status Board UI redesign — component reference

This is the reference for converting remaining Vue files from Bootstrap 5 to
the new custom design system. Read this fully before editing any file.

## Golden rules

1. **Never change script logic.** Do not rename data properties, computed
   properties, methods, props, emits, or v-model targets. Only change
   `<template>` markup (swap elements/classes) and `<style>` blocks.
2. **Preserve every v-if/v-for/v-model/event binding exactly** — just move
   them onto the new component.
3. All new `ui/` components are **globally registered** (see
   `src/components/ui/index.js`) — no import needed, just use `<AppButton>`
   etc. directly in any `.vue` file.
4. Do not touch `server/` (backend) at all.
5. Do not remove the `import "bootstrap"` line from `src/main.js` — other
   not-yet-converted files still depend on it. That happens in a final
   cleanup step once everything is converted.
6. After editing a file, there is no build/test step required from you —
   just make sure the template is syntactically valid Vue and every
   component prop you pass matches its API below. A separate verification
   pass will check rendering.

## Design tokens (CSS variables, already defined in `src/assets/ui/theme.css`)

Use these in `<style scoped>` blocks — never hardcode hex colors or old
`$variables` from `vars.scss`.

- Surfaces: `var(--surface-base)`, `var(--surface-raised)`, `var(--surface-overlay)`, `var(--surface-hover)`
- Borders: `var(--border-subtle)`, `var(--border-default)`, `var(--border-strong)`
- Text: `var(--text-primary)`, `var(--text-secondary)`, `var(--text-tertiary)`
- Accent (single accent color, buttons/links/focus rings): `var(--color-accent-400)` through `-700`
- Status (functional only — up/down/pending/maintenance semantics, not decorative): `var(--color-up)`, `var(--color-down)`, `var(--color-pending)`, `var(--color-maintenance)`
- Radius: `var(--radius-panel)` (cards/dialogs), `var(--radius-control)` (inputs/buttons), `var(--radius-pill)` (badges)
- Font: `var(--font-sans)` (Geist), `var(--font-mono)` (Geist Mono)
- Shared shadow class for popovers/dialogs only: `.ui-shadow-panel`

Class naming convention for new scoped styles: BEM-ish, prefixed `.ui-<component>__<part>`,
e.g. `.ui-notif__field`, `.ui-settings__row`. Keep it scoped to the file (don't
touch other files' classes).

## Component API cheat sheet

### AppButton
Replaces `<button class="btn btn-*">` / `<a class="btn btn-*">`.
```vue
<AppButton variant="primary|secondary|ghost|danger" size="sm|md|lg" :disabled="..." :loading="...">
    <template #icon><font-awesome-icon icon="..." /></template>
    Label
</AppButton>
```
If wrapping a `<router-link>`, put `<AppButton>` *inside* the router-link (router-link stays the clickable/navigable element, AppButton is just presentation) — see `Details.vue` for the pattern.

### AppInput
Replaces `<input class="form-control">` with a text/number/url/password input.
```vue
<AppInput v-model="value" label="Label text" type="text|number|url|password" placeholder="..." :required="..." help="optional helper text" error="optional error text" />
```
Has `#prefix` / `#suffix` slots for icons/units inside the field.

### AppSelect
Replaces native `<select><option>`. **Do not use native `<select>` anywhere.**
```vue
<AppSelect v-model="value" label="optional label" placeholder="Select..." :options="options" />
```
`options` accepts: flat array of strings, flat array of `{ value, label }`, or grouped array of `{ group: 'Label', options: [...] }` (see `Details.vue` push-examples selector for a real grouped example, and `EditMonitor.vue`'s monitor type selector will need the same pattern since it uses `<optgroup>`).

### AppCombobox
Replaces `vue-multiselect` (`<Multiselect>`). Set `multiple` for tag-style multi-select (returns/accepts an array), omit for single searchable select.
```vue
<AppCombobox v-model="value" :options="options" placeholder="..." multiple />
```

### AppSwitch
Replaces Bootstrap `.form-check.form-switch` toggle inputs.
```vue
<AppSwitch v-model="boolValue">Label text</AppSwitch>
```

### AppCheckbox
Replaces `.form-check-input` type="checkbox".
```vue
<AppCheckbox v-model="boolValue">Label text</AppCheckbox>
```

### AppBadge
Replaces `.badge.bg-*` / status pills.
```vue
<AppBadge variant="neutral|accent|up|down|pending|maintenance" :dot="false">Label</AppBadge>
```

### AppCard
Replaces `.shadow-box` / `.card` panels. Has optional `#header` slot.
```vue
<AppCard>content</AppCard>
```

### AppDialog
Replaces Bootstrap `.modal`. `v-model` controls open state (boolean).
```vue
<AppDialog v-model="isOpen" size="sm|md|lg">
    <template #title>Dialog title</template>
    <template #description>optional description</template>
    body content
    <template #footer><AppButton ...>Cancel</AppButton><AppButton ...>Confirm</AppButton></template>
</AppDialog>
```
Note: `Confirm.vue` (used everywhere via `this.$refs.x.show()`) has **already been converted** to use AppDialog internally — its external API (`show()` method, `yes`/`no` events, `btnStyle`/`yesText`/`noText`/`title` props) is unchanged, so existing `<Confirm ref="..." @yes="...">` usages need NO changes at all. Leave them as-is.

### AppDropdownMenu + AppMenuItem
Replaces Bootstrap `data-bs-toggle="dropdown"` menus.
```vue
<AppDropdownMenu align="start|end">
    <template #trigger><span><AppButton variant="secondary">Actions</AppButton></span></template>
    <AppMenuItem icon="pause" @select="doThing">Label</AppMenuItem>
    <AppMenuItem icon="trash" danger @select="doThing">Delete</AppMenuItem>
</AppDropdownMenu>
```
Important: wrap the trigger's inner content in a plain `<span>` if it's a component like AppButton (Reka UI's `asChild` needs a single element/component that forwards attrs properly — a plain `<span>` wrapper avoids ref-forwarding issues with AppButton).

### AppPopover
Generic popover for custom trigger/content (used for filter dropdowns etc).
```vue
<AppPopover align="start" v-model:open="isOpen">
    <template #trigger><button>...</button></template>
    content
</AppPopover>
```

### AppTooltip
```vue
<AppTooltip text="tooltip text" side="top|bottom|left|right">
    <template #trigger><span>hover me</span></template>
</AppTooltip>
```

### AppTabs
```vue
<AppTabs v-model="activeTab" :tabs="[{ value: 'general', label: 'General', icon: 'cog' }]">
    <TabsContent value="general">panel content</TabsContent>
</AppTabs>
```
(`TabsContent` is from `reka-ui` — import it directly: `import { TabsContent } from "reka-ui";`)

## Conversion checklist per file

1. Read the whole file first.
2. Replace every `<select>` → `<AppSelect>`.
3. Replace every `<Multiselect>` (vue-multiselect) → `<AppCombobox>`.
4. Replace every `<input type="checkbox" class="form-check-input">` → `<AppCheckbox>` (or `<AppSwitch>` if it's visually a toggle switch in the original, check for `.form-switch` class).
5. Replace every `<input class="form-control">` (text/number/url/password) → `<AppInput>`.
6. Replace every `.btn.btn-*` → `<AppButton variant="...">` (map: `btn-primary`→primary, `btn-normal`/`btn-outline-normal`/`btn-secondary`→secondary, `btn-danger`/`text-danger`→danger, plain link-style→ghost).
7. Replace `.shadow-box` / `.card` wrapper divs → `<AppCard>`.
8. Replace Bootstrap dropdowns (`data-bs-toggle="dropdown"`) → `<AppDropdownMenu>` + `<AppMenuItem>`.
9. Replace Bootstrap modals (`.modal`, `new Modal(...)`) → `<AppDialog>` with a `v-model` boolean (add a new `data()` boolean if the file doesn't already have a dialog-open flag; check first if it already uses a `Confirm` component ref pattern, which needs no changes per above).
10. Rewrite the `<style>` block: drop the `@import "../assets/vars.scss"`, remove `.dark &` selector blocks (no longer needed — CSS variables handle theming automatically), replace hardcoded colors/`$variables` with the token variables above, keep class names but prefix new BEM classes as needed for structural changes.
11. Leave everything else (icons via `<font-awesome-icon>`, `<router-link>`, custom non-Bootstrap components like `<Tag>`, `<Status>`, `<Datetime>`, `<HeartbeatBar>`, i18n `$t()` calls, all script logic) untouched.

## Reference implementations (already converted, read these for real examples)

- `src/layouts/Layout.vue` — sidebar nav, AppDropdownMenu usage
- `src/pages/Dashboard.vue` — simple page layout
- `src/components/MonitorList.vue` — AppCheckbox, AppDropdownMenu, search input pattern
- `src/components/MonitorListItem.vue` — list row styling
- `src/components/MonitorListFilterDropdown.vue` — AppPopover-based custom dropdown
- `src/pages/Details.vue` — AppCard, AppBadge, AppSelect with groups, AppDialog via Confirm, table styling, stats grid
- `src/components/Confirm.vue` — AppDialog wrapper with preserved external API

## Page-level components (added in the 2026 UI refresh)

Also globally registered. Prefer these over hand-built headers, tiles and empty states.

### PageHeader
Title row for every page. Slots: `breadcrumb`, `leading` (usually a `StatusDot`), default (title), `meta` (state line), `actions`.
```vue
<PageHeader :title="$t('Status Pages')" :subtitle="$t('statusPagesSubtitle')">
    <template #actions><AppButton variant="primary">New</AppButton></template>
</PageHeader>
```

### StatTile
One metric. Props: `label`, `value`, `hint`, `tone` (`up|down|pending|maintenance`). The default slot replaces `value` for rich content (for example `<Uptime>`).

### StatusDot
Semantic state dot. Use `:status="0|1|2|3"` (heartbeat status) or `state="up|down|pending|maintenance|paused|unknown"`. Only for real state, never decoration.

### EmptyState
Icon, title, one sentence, and actions in the default slot. Every list needs one.

### Skeleton
Loading placeholder: `<Skeleton height="2.5rem" />`. Respects `prefers-reduced-motion`.

### SegmentedControl
Small radio group: `v-model`, `:options="[{ value, label }]"`.

### FormSection
Form layout used by the monitor form: title and help on the left, a card of fields on the right. `collapsible` plus `v-model:open` hides the fields with `v-show`, so values and validation keep working.

### Kbd
Keyboard hint.

### Other conventions
- Type, spacing and motion tokens live in `theme.css` (`--text-size-*`, `--space-*`, `--ease-out`, `--duration-fast`).
- Text colours are tuned to pass WCAG AA in both themes. Do not lighten `--text-tertiary` or the light-theme status colours.
- Route transitions are opacity only (`slide-fade`).
- Relative times use `$root.toDayjs(time).from(now)` with the full time in a `title` attribute.
- `Cmd/Ctrl+K` (or `/`) opens the command palette. Add new destinations in `CommandPalette.vue`.
