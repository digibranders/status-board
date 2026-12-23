<template>
    <nav class="ui-sidebar__nav" :aria-label="$t('Main menu')">
        <button
            type="button"
            class="ui-sidebar__search"
            :title="collapsed ? $t('Search') : null"
            @click="$emit('search')"
        >
            <font-awesome-icon icon="search" />
            <span class="ui-sidebar__link-text ui-sidebar__search-text">{{ $t("Search") }}</span>
            <Kbd v-if="!$root.isMobile" class="ui-sidebar__link-text">{{ shortcutHint }}</Kbd>
        </button>
        <router-link
            to="/dashboard"
            class="ui-sidebar__link"
            active-class="ui-sidebar__link--active"
            :title="collapsed ? $t('Overview') : null"
        >
            <font-awesome-icon icon="tachometer-alt" />
            <span class="ui-sidebar__link-text">{{ $t("Overview") }}</span>
        </router-link>
        <!-- On a desktop the monitor list sits beside the overview -->
        <router-link v-if="$root.isMobile" to="/list" class="ui-sidebar__link" active-class="ui-sidebar__link--active">
            <font-awesome-icon icon="list" />
            <span class="ui-sidebar__link-text">{{ $t("Monitor List") }}</span>
        </router-link>
        <router-link
            to="/incidents"
            class="ui-sidebar__link"
            active-class="ui-sidebar__link--active"
            :title="collapsed ? $t('Incidents') : null"
        >
            <font-awesome-icon icon="exclamation-triangle" />
            <span class="ui-sidebar__link-text">{{ $t("Incidents") }}</span>
            <span v-if="$root.stats.down > 0" class="ui-sidebar__count ui-sidebar__link-text">{{ $root.stats.down }}</span>
        </router-link>
        <router-link
            v-if="$root.canOpen('/projects')"
            to="/projects"
            class="ui-sidebar__link"
            active-class="ui-sidebar__link--active"
            :title="collapsed ? $t('Projects') : null"
        >
            <font-awesome-icon icon="folder" />
            <span class="ui-sidebar__link-text">{{ $t("Projects") }}</span>
        </router-link>
        <router-link
            v-if="$root.canOpen('/errors')"
            to="/errors"
            class="ui-sidebar__link"
            active-class="ui-sidebar__link--active"
            :title="collapsed ? $t('Errors') : null"
        >
            <font-awesome-icon icon="bug" />
            <span class="ui-sidebar__link-text">{{ $t("Errors") }}</span>
        </router-link>
        <router-link
            v-if="$root.canOpen('/servers')"
            to="/servers"
            class="ui-sidebar__link"
            active-class="ui-sidebar__link--active"
            :title="collapsed ? $t('Servers') : null"
        >
            <font-awesome-icon icon="server" />
            <span class="ui-sidebar__link-text">{{ $t("Servers") }}</span>
            <span v-if="$root.serversDown > 0" class="ui-sidebar__count ui-sidebar__link-text">{{ $root.serversDown }}</span>
        </router-link>
        <router-link
            v-if="$root.canOpen('/runners')"
            to="/runners"
            class="ui-sidebar__link"
            :class="{ 'ui-sidebar__link--active': $route.path.startsWith('/runners/') }"
            active-class="ui-sidebar__link--active"
            :title="collapsed ? $t('Runners') : null"
        >
            <font-awesome-icon icon="play" />
            <span class="ui-sidebar__link-text">{{ $t("Runners") }}</span>
            <span v-if="$root.ciRunning > 0" class="ui-sidebar__count ui-sidebar__count--neutral ui-sidebar__link-text">{{ $root.ciRunning }}</span>
        </router-link>
        <router-link
            v-if="$root.canOpen('/manage-status-page')"
            to="/manage-status-page"
            class="ui-sidebar__link"
            active-class="ui-sidebar__link--active"
            :title="collapsed ? $t('Status Pages') : null"
        >
            <font-awesome-icon icon="stream" />
            <span class="ui-sidebar__link-text">{{ $t("Status Pages") }}</span>
        </router-link>
        <router-link
            v-if="$root.canOpen('/reports')"
            to="/reports"
            class="ui-sidebar__link"
            active-class="ui-sidebar__link--active"
            :title="collapsed ? $t('Reports') : null"
        >
            <font-awesome-icon icon="file" />
            <span class="ui-sidebar__link-text">{{ $t("Reports") }}</span>
        </router-link>
        <router-link
            v-if="$root.canOpen('/maintenance')"
            to="/maintenance"
            class="ui-sidebar__link"
            active-class="ui-sidebar__link--active"
            :title="collapsed ? $t('Maintenance') : null"
        >
            <font-awesome-icon icon="wrench" />
            <span class="ui-sidebar__link-text">{{ $t("Maintenance") }}</span>
        </router-link>
        <router-link
            :to="settingsTo"
            class="ui-sidebar__link"
            active-class="ui-sidebar__link--active"
            :title="collapsed ? $t('Settings') : null"
        >
            <font-awesome-icon icon="cog" />
            <span class="ui-sidebar__link-text">{{ $t("Settings") }}</span>
        </router-link>
    </nav>

    <div class="ui-sidebar__footer">
        <a
            v-if="hasNewVersion"
            target="_blank"
            href="https://github.com/digibranders/statusboard/releases"
            class="ui-sidebar__update"
            :title="collapsed ? $t('New Update') : null"
        >
            <font-awesome-icon icon="arrow-alt-circle-up" />
            <span class="ui-sidebar__link-text">{{ $t("New Update") }}</span>
        </a>

        <AppDropdownMenu align="end">
            <template #trigger>
                <button class="ui-sidebar__user">
                    <span class="ui-sidebar__avatar">{{ $root.usernameFirstChar }}</span>
                    <span class="ui-sidebar__username ui-sidebar__link-text">{{ $root.username ?? $t("signedInDispDisabled") }}</span>
                    <font-awesome-icon icon="angle-down" class="ui-sidebar__user-chevron ui-sidebar__link-text" />
                </button>
            </template>

            <AppMenuItem :icon="$root.isDark ? 'sun' : 'moon'" @select="toggleTheme">
                {{ $root.isDark ? $t("Light mode") : $t("Dark mode") }}
            </AppMenuItem>
            <AppMenuItem icon="info-circle" @select="openHelp">
                {{ $t("Help") }}
            </AppMenuItem>
            <AppMenuItem icon="sign-out-alt" danger @select="$root.logout">
                {{ $t("Logout") }}
            </AppMenuItem>
        </AppDropdownMenu>
    </div>
</template>

<script>
import compareVersions from "compare-versions";

export default {
    name: "SidebarMenu",
    props: {
        /** Icons only, for the narrow desktop sidebar */
        collapsed: {
            type: Boolean,
            default: false,
        },
    },
    emits: [ "search" ],
    computed: {
        shortcutHint() {
            return /Mac|iPhone|iPad/.test(navigator.platform) ? "\u2318K" : "Ctrl K";
        },

        hasNewVersion() {
            if (this.$root.info.latestVersion && this.$root.info.version) {
                return compareVersions(this.$root.info.latestVersion, this.$root.info.version) >= 1;
            } else {
                return false;
            }
        },

        settingsTo() {
            // The phone view has a page that lists the sections
            if (this.$root.isMobile) {
                return "/settings";
            }
            return this.$root.isAdmin ? "/settings/general" : "/settings/appearance";
        },
    },
    methods: {
        /**
         * Switch between light and dark themes.
         * @returns {void}
         */
        toggleTheme() {
            this.$root.userTheme = this.$root.isDark ? "light" : "dark";
        },

        /**
         * Open the project wiki in a new tab.
         * @returns {void}
         */
        openHelp() {
            window.open("https://github.com/digibranders/statusboard/tree/master/docs", "_blank");
        },
    },
};
</script>

<style scoped>
.ui-sidebar--collapsed .ui-sidebar__link-text {
    display: none;
}

.ui-sidebar--collapsed .ui-sidebar__link,
.ui-sidebar--collapsed .ui-sidebar__update,
.ui-sidebar--collapsed .ui-sidebar__user {
    justify-content: center;
}

.ui-sidebar__nav {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    padding: 0.5rem 0.625rem;
}

.ui-sidebar__link {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem 0.75rem;
    border-radius: var(--radius-control);
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--text-secondary);
    text-decoration: none;
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1), color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-sidebar__search {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 0.375rem;
    padding: 0.4375rem 0.625rem 0.4375rem 0.75rem;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    background-color: var(--surface-base);
    font-size: 0.875rem;
    color: var(--text-tertiary);
    cursor: pointer;
    transition: border-color var(--duration-fast) var(--ease-out), color var(--duration-fast) var(--ease-out);
}

.ui-sidebar__search:hover {
    border-color: var(--border-strong);
    color: var(--text-primary);
}

.ui-sidebar__search svg {
    width: 0.9375rem;
}

.ui-sidebar__count {
    margin-left: auto;
    min-width: 1.25rem;
    padding: 0 0.375rem;
    border-radius: var(--radius-pill);
    background-color: color-mix(in srgb, var(--color-down) 18%, transparent);
    font-size: var(--text-size-caption);
    font-weight: 600;
    line-height: 1.25rem;
    text-align: center;
    color: var(--color-down);
}

/* Jobs running now are activity, not a fault */
.ui-sidebar__count--neutral {
    background-color: color-mix(in srgb, var(--text-secondary) 14%, transparent);
    color: var(--text-secondary);
}

.ui-sidebar__search-text {
    flex: 1;
    text-align: left;
}

.ui-sidebar--collapsed .ui-sidebar__search {
    justify-content: center;
    padding: 0.5rem;
}

.ui-sidebar__link svg {
    width: 0.9375rem;
    color: var(--text-tertiary);
}

.ui-sidebar__link:hover {
    background-color: var(--surface-hover);
    color: var(--text-primary);
}

.ui-sidebar__link--active {
    background-color: color-mix(in srgb, var(--color-accent-500) 14%, transparent);
    color: var(--color-accent-400);
}

.ui-sidebar__link--active svg {
    color: var(--color-accent-400);
}

.ui-sidebar__footer {
    margin-top: auto;
    padding: 0.625rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    border-top: 1px solid var(--border-subtle);
}

.ui-sidebar__update {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.75rem;
    border-radius: var(--radius-control);
    background-color: color-mix(in srgb, var(--color-accent-500) 14%, transparent);
    color: var(--color-accent-400);
    font-size: 0.8125rem;
    font-weight: 500;
    text-decoration: none;
}

.ui-sidebar__user {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    width: 100%;
    padding: 0.5rem;
    border-radius: var(--radius-control);
    background: transparent;
    border: none;
    cursor: pointer;
    text-align: left;
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-sidebar__user:hover {
    background-color: var(--surface-hover);
}

.ui-sidebar__avatar {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    border-radius: 999px;
    background-color: var(--color-accent-500);
    color: white;
    font-size: 0.75rem;
    font-weight: 600;
    flex-shrink: 0;
}

.ui-sidebar__username {
    flex: 1;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-sidebar__user-chevron {
    font-size: 0.6875rem;
    color: var(--text-tertiary);
}

/* In the phone menu: finger-sized rows, and the links scroll while the account stays in reach */
.ui-drawer .ui-sidebar__nav {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
}

.ui-drawer .ui-sidebar__link,
.ui-drawer .ui-sidebar__search,
.ui-drawer .ui-sidebar__user {
    flex-shrink: 0;
    min-height: 2.75rem;
}

.ui-sidebar__link:focus-visible,
.ui-sidebar__search:focus-visible,
.ui-sidebar__user:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: -2px;
}
</style>
