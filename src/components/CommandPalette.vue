<template>
    <DialogRoot :open="modelValue" @update:open="onOpenChange">
        <DialogPortal>
            <DialogOverlay class="ui-cmdk__overlay" />
            <DialogContent class="ui-cmdk ui-shadow-panel" @open-auto-focus.prevent="focusInput">
                <DialogTitle class="ui-cmdk__sr">{{ $t("Search") }}</DialogTitle>
                <DialogDescription class="ui-cmdk__sr">{{ $t("commandPaletteHint") }}</DialogDescription>

                <div class="ui-cmdk__input-row">
                    <font-awesome-icon icon="search" class="ui-cmdk__input-icon" />
                    <input
                        ref="input"
                        v-model="query"
                        type="text"
                        class="ui-cmdk__input"
                        :placeholder="$t('commandPalettePlaceholder')"
                        autocomplete="off"
                        spellcheck="false"
                        role="combobox"
                        aria-expanded="true"
                        aria-controls="ui-cmdk-list"
                        :aria-activedescendant="activeId"
                        @keydown.down.prevent="move(1)"
                        @keydown.up.prevent="move(-1)"
                        @keydown.enter.prevent="runActive"
                    />
                    <Kbd>Esc</Kbd>
                </div>

                <ul v-if="results.length > 0" id="ui-cmdk-list" class="ui-cmdk__list" role="listbox">
                    <template v-for="(item, index) in results" :key="item.id">
                        <li v-if="isFirstOfGroup(index)" class="ui-cmdk__group" role="presentation">
                            {{ item.group }}
                        </li>
                        <li
                            :id="`ui-cmdk-${item.id}`"
                            class="ui-cmdk__item"
                            :class="{ 'ui-cmdk__item--active': index === activeIndex }"
                            role="option"
                            :aria-selected="index === activeIndex"
                            @mousemove="activeIndex = index"
                            @click="run(item)"
                        >
                            <span class="ui-cmdk__item-icon">
                                <StatusDot v-if="item.status !== undefined" :status="item.status" />
                                <font-awesome-icon v-else :icon="item.icon" />
                            </span>
                            <span class="ui-cmdk__item-label">{{ item.label }}</span>
                            <span v-if="item.hint" class="ui-cmdk__item-hint">{{ item.hint }}</span>
                        </li>
                    </template>
                </ul>
                <p v-else class="ui-cmdk__none">{{ $t("commandPaletteNoResults") }}</p>
            </DialogContent>
        </DialogPortal>
    </DialogRoot>
</template>

<script>
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription } from "reka-ui";

const MAX_MONITOR_RESULTS = 8;

const SETTINGS_SECTIONS = [
    [ "general", "General" ],
    [ "appearance", "Appearance" ],
    [ "notifications", "Notifications" ],
    [ "mobile-app", "Mobile app" ],
    [ "reverse-proxy", "Reverse Proxy" ],
    [ "tags", "Tags" ],
    [ "monitor-history", "Monitor History" ],
    [ "docker-hosts", "Docker Hosts" ],
    [ "remote-browsers", "Remote Browsers" ],
    [ "security", "Security" ],
    [ "team", "Team" ],
    [ "api-keys", "API Keys" ],
    [ "proxies", "Proxies" ],
    [ "about", "About" ],
];

export default {
    name: "CommandPalette",
    components: { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription },
    props: {
        modelValue: Boolean,
    },
    emits: [ "update:modelValue" ],
    data() {
        return {
            query: "",
            activeIndex: 0,
        };
    },
    computed: {
        /**
         * Every command the palette can run, before filtering.
         * @returns {Array<object>} Items with id, group, label, hint, icon and a `to` route or `action`
         */
        allItems() {
            const items = [
                { id: "go-overview",
                    group: this.$t("Go to"),
                    label: this.$t("Overview"),
                    icon: "tachometer-alt",
                    to: "/dashboard" },
                { id: "go-incidents",
                    group: this.$t("Go to"),
                    label: this.$t("Incidents"),
                    icon: "exclamation-triangle",
                    to: "/incidents" },
                { id: "go-projects",
                    group: this.$t("Go to"),
                    label: this.$t("Projects"),
                    icon: "folder",
                    to: "/projects" },
                { id: "go-errors",
                    group: this.$t("Go to"),
                    label: this.$t("Errors"),
                    icon: "bug",
                    to: "/errors" },
                { id: "go-servers",
                    group: this.$t("Go to"),
                    label: this.$t("Servers"),
                    icon: "server",
                    to: "/servers" },
                { id: "go-runners",
                    group: this.$t("Go to"),
                    label: this.$t("Runners"),
                    icon: "play",
                    to: "/runners" },
                { id: "go-status-pages",
                    group: this.$t("Go to"),
                    label: this.$t("Status Pages"),
                    icon: "stream",
                    to: "/manage-status-page" },
                { id: "go-maintenance",
                    group: this.$t("Go to"),
                    label: this.$t("Maintenance"),
                    icon: "wrench",
                    to: "/maintenance" },
                { id: "add-monitor",
                    group: this.$t("Create"),
                    label: this.$t("Add New Monitor"),
                    icon: "plus",
                    to: "/add" },
                { id: "add-status-page",
                    group: this.$t("Create"),
                    label: this.$t("New Status Page"),
                    icon: "plus",
                    to: "/add-status-page" },
                { id: "add-maintenance",
                    group: this.$t("Create"),
                    label: this.$t("Schedule Maintenance"),
                    icon: "plus",
                    to: "/add-maintenance" },
            ];

            for (const [ slug, label ] of SETTINGS_SECTIONS) {
                items.push({
                    id: `settings-${slug}`,
                    group: this.$t("Settings"),
                    label: this.$t(label),
                    hint: this.$t("Settings"),
                    icon: "cog",
                    to: `/settings/${slug}`,
                });
            }

            items.push({
                id: "toggle-theme",
                group: this.$t("Settings"),
                label: this.$t("Toggle theme"),
                hint: this.$root.isDark ? this.$t("Light") : this.$t("Dark"),
                icon: this.$root.isDark ? "sun" : "moon",
                action: "toggleTheme",
            });

            return items.filter(({ to }) => !to || this.$root.canOpen(to));
        },

        monitorItems() {
            return Object.values(this.$root.monitorList).map((monitor) => ({
                id: `monitor-${monitor.id}`,
                group: this.$t("Monitor List"),
                label: monitor.name,
                hint: monitor.url || monitor.hostname || "",
                status: this.$root.lastHeartbeatList[monitor.id]?.status ?? -1,
                to: `/dashboard/${monitor.id}`,
            }));
        },

        results() {
            const needle = this.query.trim().toLowerCase();
            const matches = (item) => !needle || `${item.label} ${item.hint || ""}`.toLowerCase().includes(needle);

            // Monitors come first when the user is typing, since that is the most common search.
            const monitors = this.monitorItems.filter(matches).slice(0, MAX_MONITOR_RESULTS);
            const commands = this.allItems.filter(matches);
            return needle ? [ ...monitors, ...commands ] : [ ...commands.slice(0, 6), ...monitors ];
        },

        activeId() {
            const item = this.results[this.activeIndex];
            return item ? `ui-cmdk-${item.id}` : undefined;
        },
    },
    watch: {
        query() {
            this.activeIndex = 0;
        },
        modelValue(open) {
            if (open) {
                this.query = "";
                this.activeIndex = 0;
            }
        },
    },
    methods: {
        onOpenChange(open) {
            this.$emit("update:modelValue", open);
        },

        focusInput() {
            this.$nextTick(() => this.$refs.input?.focus());
        },

        /**
         * Whether the item at `index` starts a new group heading.
         * @param {number} index Position in the result list
         * @returns {boolean} True when the previous item belongs to a different group
         */
        isFirstOfGroup(index) {
            return index === 0 || this.results[index - 1].group !== this.results[index].group;
        },

        /**
         * Move the highlighted result, wrapping at both ends.
         * @param {number} step 1 for down, -1 for up
         * @returns {void}
         */
        move(step) {
            const count = this.results.length;
            if (count === 0) {
                return;
            }
            this.activeIndex = (this.activeIndex + step + count) % count;
            this.$nextTick(() => {
                document.getElementById(this.activeId)?.scrollIntoView({ block: "nearest" });
            });
        },

        runActive() {
            const item = this.results[this.activeIndex];
            if (item) {
                this.run(item);
            }
        },

        /**
         * Navigate to the chosen item and close the palette.
         * @param {object} item Result item
         * @returns {void}
         */
        run(item) {
            this.$emit("update:modelValue", false);
            if (item.action === "toggleTheme") {
                this.$root.userTheme = this.$root.isDark ? "light" : "dark";
                return;
            }
            this.$router.push(item.to);
        },
    },
};
</script>

<style scoped>
.ui-cmdk__overlay {
    position: fixed;
    inset: 0;
    z-index: 70;
    background-color: rgba(0, 0, 0, 0.55);
    animation: ui-fade-in 120ms var(--ease-out);
}

.ui-cmdk {
    position: fixed;
    top: 14vh;
    left: 50%;
    z-index: 71;
    width: calc(100vw - 2rem);
    max-width: 36rem;
    transform: translateX(-50%);
    overflow: hidden;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-panel);
    background-color: var(--surface-overlay);
}

.ui-cmdk__sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}

.ui-cmdk__input-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    border-bottom: 1px solid var(--border-subtle);
}

.ui-cmdk__input-icon {
    color: var(--text-tertiary);
}

.ui-cmdk__input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    font-family: var(--font-sans);
    font-size: var(--text-size-section);
    color: var(--text-primary);
}

.ui-cmdk__input::placeholder {
    color: var(--text-tertiary);
}

.ui-cmdk__input:focus {
    outline: none;
}

.ui-cmdk__list {
    max-height: 22rem;
    margin: 0;
    padding: 0.375rem;
    overflow-y: auto;
    list-style: none;
}

.ui-cmdk__group {
    padding: 0.625rem 0.625rem 0.25rem;
    font-size: var(--text-size-caption);
    font-weight: 500;
    color: var(--text-tertiary);
}

.ui-cmdk__item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem 0.625rem;
    border-radius: var(--radius-control);
    font-size: var(--text-size-body);
    color: var(--text-primary);
    cursor: pointer;
}

.ui-cmdk__item--active {
    background-color: var(--surface-hover);
}

.ui-cmdk__item-icon {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 1.25rem;
    color: var(--text-secondary);
}

.ui-cmdk__item-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-cmdk__item-hint {
    min-width: 0;
    margin-left: auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--text-size-body-sm);
    color: var(--text-tertiary);
}

.ui-cmdk__none {
    margin: 0;
    padding: 1.5rem 1rem;
    text-align: center;
    font-size: var(--text-size-body);
    color: var(--text-secondary);
}
</style>
