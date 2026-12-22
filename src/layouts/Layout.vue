<template>
    <div class="ui-shell" :class="{ 'ui-shell--mobile': $root.isMobile }">
        <div v-if="!$root.socket.connected && !$root.socket.firstConnect" class="ui-conn-banner">
            {{ $root.connectionErrorMsg }}
            <span v-if="$root.showReverseProxyGuide">
                {{ $t("Using a Reverse Proxy?") }}
                <a href="https://github.com/digibranders/statusboard/blob/main/docs/reverse-proxy.md" target="_blank">
                    {{ $t("Check how to config it for WebSocket") }}
                </a>
            </span>
        </div>

        <!-- Desktop sidebar -->
        <aside
            v-if="!$root.isMobile && $root.loggedIn"
            class="ui-sidebar"
            :class="{ 'ui-sidebar--collapsed': sidebarCollapsed, 'ui-sidebar--resizing': sidebarResizing }"
            :style="sidebarStyle"
        >
            <div class="ui-sidebar__brand-row">
                <router-link to="/dashboard" class="ui-sidebar__brand">
                    <img class="ui-sidebar__logo" width="26" height="26" src="/icon.svg" alt="" />
                    <span class="ui-sidebar__brand-text">{{ $t("Statusboard") }}</span>
                </router-link>
                <button
                    class="ui-sidebar__collapse-btn"
                    :title="sidebarCollapsed ? $t('Expand') : $t('Collapse')"
                    @click="toggleSidebarCollapsed"
                >
                    <font-awesome-icon :icon="sidebarCollapsed ? 'chevron-right' : 'chevron-left'" />
                </button>
            </div>

            <nav class="ui-sidebar__nav">
                <button
                    type="button"
                    class="ui-sidebar__search"
                    :title="sidebarCollapsed ? $t('Search') : null"
                    @click="paletteOpen = true"
                >
                    <font-awesome-icon icon="search" />
                    <span class="ui-sidebar__link-text ui-sidebar__search-text">{{ $t("Search") }}</span>
                    <Kbd class="ui-sidebar__link-text">{{ shortcutHint }}</Kbd>
                </button>
                <router-link
                    to="/dashboard"
                    class="ui-sidebar__link"
                    active-class="ui-sidebar__link--active"
                    :title="sidebarCollapsed ? $t('Overview') : null"
                >
                    <font-awesome-icon icon="tachometer-alt" />
                    <span class="ui-sidebar__link-text">{{ $t("Overview") }}</span>
                </router-link>
                <router-link
                    to="/incidents"
                    class="ui-sidebar__link"
                    active-class="ui-sidebar__link--active"
                    :title="sidebarCollapsed ? $t('Incidents') : null"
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
                    :title="sidebarCollapsed ? $t('Projects') : null"
                >
                    <font-awesome-icon icon="folder" />
                    <span class="ui-sidebar__link-text">{{ $t("Projects") }}</span>
                </router-link>
                <router-link
                    v-if="$root.canOpen('/errors')"
                    to="/errors"
                    class="ui-sidebar__link"
                    active-class="ui-sidebar__link--active"
                    :title="sidebarCollapsed ? $t('Errors') : null"
                >
                    <font-awesome-icon icon="bug" />
                    <span class="ui-sidebar__link-text">{{ $t("Errors") }}</span>
                </router-link>
                <router-link
                    v-if="$root.canOpen('/servers')"
                    to="/servers"
                    class="ui-sidebar__link"
                    active-class="ui-sidebar__link--active"
                    :title="sidebarCollapsed ? $t('Servers') : null"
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
                    :title="sidebarCollapsed ? $t('Runners') : null"
                >
                    <font-awesome-icon icon="play" />
                    <span class="ui-sidebar__link-text">{{ $t("Runners") }}</span>
                    <span v-if="$root.ciRunning > 0" class="ui-sidebar__count ui-sidebar__link-text">{{ $root.ciRunning }}</span>
                </router-link>
                <router-link
                    v-if="$root.canOpen('/manage-status-page')"
                    to="/manage-status-page"
                    class="ui-sidebar__link"
                    active-class="ui-sidebar__link--active"
                    :title="sidebarCollapsed ? $t('Status Pages') : null"
                >
                    <font-awesome-icon icon="stream" />
                    <span class="ui-sidebar__link-text">{{ $t("Status Pages") }}</span>
                </router-link>
                <router-link
                    v-if="$root.canOpen('/reports')"
                    to="/reports"
                    class="ui-sidebar__link"
                    active-class="ui-sidebar__link--active"
                    :title="sidebarCollapsed ? $t('Reports') : null"
                >
                    <font-awesome-icon icon="file" />
                    <span class="ui-sidebar__link-text">{{ $t("Reports") }}</span>
                </router-link>
                <router-link
                    v-if="$root.canOpen('/maintenance')"
                    to="/maintenance"
                    class="ui-sidebar__link"
                    active-class="ui-sidebar__link--active"
                    :title="sidebarCollapsed ? $t('Maintenance') : null"
                >
                    <font-awesome-icon icon="wrench" />
                    <span class="ui-sidebar__link-text">{{ $t("Maintenance") }}</span>
                </router-link>
                <router-link
                    :to="$root.isAdmin ? '/settings/general' : '/settings/appearance'"
                    class="ui-sidebar__link"
                    active-class="ui-sidebar__link--active"
                    :title="sidebarCollapsed ? $t('Settings') : null"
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
                    :title="sidebarCollapsed ? $t('New Update') : null"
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

            <ResizeHandle
                v-if="!sidebarCollapsed"
                v-model="sidebarWidth"
                :default-width="sidebarBounds.defaultWidth"
                :min-width="sidebarBounds.minWidth"
                :max-width="sidebarBounds.maxWidth"
                :get-max-width="getMaxSidebarWidth"
                variant="border"
                :aria-label="$t('Resize navigation sidebar')"
                :title="$t('Drag to resize (double-click to reset)')"
                @update:resizing="sidebarResizing = $event"
                @commit="saveSidebarWidth"
            />
        </aside>

        <!-- Mobile header -->
        <header v-else-if="$root.isMobile" class="ui-mobile-header">
            <router-link to="/dashboard" class="ui-sidebar__brand">
                <img class="ui-sidebar__logo" width="24" height="24" src="/icon.svg" alt="" />
                <span>{{ $t("Statusboard") }}</span>
            </router-link>
            <!-- The bottom bar is full at phone width -->
            <router-link v-if="$root.canOpen('/runners')" to="/runners" class="ui-mobile-header__link">
                <font-awesome-icon icon="play" aria-hidden="true" />
                {{ $t("Runners") }}
                <span v-if="$root.ciRunning > 0">({{ $root.ciRunning }})</span>
            </router-link>
        </header>

        <CommandPalette v-if="$root.loggedIn" v-model="paletteOpen" />

        <main class="ui-main">
            <router-view v-if="$root.loggedIn" />
            <Login v-if="!$root.loggedIn && $root.allowLoginDialog" />
        </main>

        <!-- Mobile bottom nav -->
        <div v-if="$root.isMobile" style="width: 100%; height: calc(60px + env(safe-area-inset-bottom))" />
        <nav v-if="$root.isMobile && $root.loggedIn" class="ui-bottom-nav">
            <router-link to="/dashboard" class="ui-bottom-nav__link" active-class="ui-bottom-nav__link--active">
                <font-awesome-icon icon="tachometer-alt" />
                <span>{{ $t("Home") }}</span>
            </router-link>
            <router-link to="/list" class="ui-bottom-nav__link" active-class="ui-bottom-nav__link--active">
                <font-awesome-icon icon="list" />
                <span>{{ $t("List") }}</span>
            </router-link>
            <router-link to="/incidents" class="ui-bottom-nav__link" active-class="ui-bottom-nav__link--active">
                <font-awesome-icon icon="exclamation-triangle" />
                <span>{{ $t("Incidents") }}</span>
            </router-link>
            <router-link v-if="$root.canOpen('/projects')" to="/projects" class="ui-bottom-nav__link" active-class="ui-bottom-nav__link--active">
                <font-awesome-icon icon="folder" />
                <span>{{ $t("Projects") }}</span>
            </router-link>
            <router-link v-if="$root.canOpen('/errors')" to="/errors" class="ui-bottom-nav__link" active-class="ui-bottom-nav__link--active">
                <font-awesome-icon icon="bug" />
                <span>{{ $t("Errors") }}</span>
            </router-link>
            <router-link v-if="$root.canOpen('/servers')" to="/servers" class="ui-bottom-nav__link" active-class="ui-bottom-nav__link--active">
                <font-awesome-icon icon="server" />
                <span>{{ $t("Servers") }}</span>
            </router-link>
            <router-link v-if="$root.canOpen('/add')" to="/add" class="ui-bottom-nav__link" active-class="ui-bottom-nav__link--active">
                <font-awesome-icon icon="plus" />
                <span>{{ $t("Add") }}</span>
            </router-link>
            <router-link to="/settings" class="ui-bottom-nav__link" active-class="ui-bottom-nav__link--active">
                <font-awesome-icon icon="cog" />
                <span>{{ $t("Settings") }}</span>
            </router-link>
        </nav>

        <AppButton
            v-if="numActiveToasts >= 2"
            variant="secondary"
            size="sm"
            icon-only
            class="ui-clear-toasts"
            :aria-label="$t('Clear all notifications')"
            :title="$t('Clear all notifications')"
            @click="clearToasts"
        >
            <template #icon>
                <font-awesome-icon icon="times" />
            </template>
        </AppButton>
    </div>
</template>

<script>
import Login from "../components/Login.vue";
import CommandPalette from "../components/CommandPalette.vue";
import compareVersions from "compare-versions";
import { useToast } from "vue-toastification";
import { readStoredSidebarWidth, writeStoredSidebarWidth } from "../util-frontend";
import { debounce } from "../util-runners";
const toast = useToast();

const SIDEBAR_WIDTH_STORAGE_KEY = "sidebarWidth";
const DEFAULT_SIDEBAR_WIDTH = 188;
const MIN_SIDEBAR_WIDTH = 164;
const MAX_SIDEBAR_WIDTH = 320;
const MIN_MAIN_WIDTH = 360;
const COMPACT_SIDEBAR_BREAKPOINT = 1100;

export default {
    components: {
        Login,
        CommandPalette,
    },

    data() {
        return {
            toastContainer: null,
            numActiveToasts: 0,
            toastContainerObserver: null,
            sidebarCollapsed: false,
            storedSidebarCollapsed: false,
            compactViewport: typeof window !== "undefined" ? window.innerWidth <= COMPACT_SIDEBAR_BREAKPOINT : false,
            sidebarWidth: readStoredSidebarWidth(
                SIDEBAR_WIDTH_STORAGE_KEY,
                DEFAULT_SIDEBAR_WIDTH,
                MIN_SIDEBAR_WIDTH,
                MAX_SIDEBAR_WIDTH
            ),
            sidebarResizing: false,
            paletteOpen: false,
        };
    },

    computed: {
        sidebarBounds() {
            return {
                defaultWidth: DEFAULT_SIDEBAR_WIDTH,
                minWidth: MIN_SIDEBAR_WIDTH,
                maxWidth: MAX_SIDEBAR_WIDTH,
            };
        },

        sidebarStyle() {
            if (this.sidebarCollapsed) {
                return {};
            }
            return {
                width: `${this.sidebarWidth}px`,
            };
        },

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
    },

    watch: {
        "$root.loggedIn": {
            immediate: true,
            handler(loggedIn) {
                if (loggedIn) {
                    this.loadCiRunning();
                }
            },
        },

        "$root.windowWidth"(width) {
            const isCompact = width <= COMPACT_SIDEBAR_BREAKPOINT;
            if (isCompact !== this.compactViewport) {
                this.compactViewport = isCompact;
                this.sidebarCollapsed = isCompact ? true : this.storedSidebarCollapsed;
            }
        },
    },

    mounted() {
        window.addEventListener("keydown", this.onGlobalKeydown);
        // A burst of webhook events sends one request, not one each
        this.scheduleCiRunning = debounce(this.loadCiRunning);
        this.$root.emitter.on("ciRunsChanged", this.scheduleCiRunning);

        try {
            this.storedSidebarCollapsed = localStorage.getItem("sidebarCollapsed") === "true";
        } catch (error) {
            // localStorage may be unavailable (private browsing, blocked storage); default to expanded.
        }
        this.compactViewport = this.$root.windowWidth <= COMPACT_SIDEBAR_BREAKPOINT;
        this.sidebarCollapsed = this.compactViewport ? true : this.storedSidebarCollapsed;

        this.toastContainer = document.querySelector(".bottom-right.toast-container");

        this.toastContainerObserver = new MutationObserver(() => {
            if (this.toastContainer != null) {
                this.numActiveToasts = this.toastContainer.querySelectorAll(".Vue-Toastification__toast").length;
            }
        });

        if (this.toastContainer != null) {
            this.numActiveToasts = this.toastContainer.querySelectorAll(".Vue-Toastification__toast").length;
            this.toastContainerObserver.observe(this.toastContainer, { childList: true, subtree: true });
        }
    },

    beforeUnmount() {
        window.removeEventListener("keydown", this.onGlobalKeydown);
        this.$root.emitter.off("ciRunsChanged", this.scheduleCiRunning);
        this.scheduleCiRunning.cancel();
        this.toastContainerObserver.disconnect();
    },

    methods: {
        /**
         * Keep the sidebar count of running CI jobs current. A failed read leaves the last count.
         * @returns {void}
         */
        loadCiRunning() {
            if (!this.$root.loggedIn || !this.$root.canOpen("/runners")) {
                return;
            }
            this.$root.getSocket().emit("getCiSummary", (res) => {
                if (res.ok) {
                    this.$root.ciRunning = res.running;
                }
            });
        },

        /**
         * Open the command palette with Cmd/Ctrl+K, or "/" when no text field has focus.
         * @param {KeyboardEvent} event Keydown event
         * @returns {void}
         */
        onGlobalKeydown(event) {
            if (!this.$root.loggedIn) {
                return;
            }
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
                event.preventDefault();
                this.paletteOpen = !this.paletteOpen;
                return;
            }
            const target = event.target;
            const typing = target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
            if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
                event.preventDefault();
                this.paletteOpen = true;
            }
        },

        /**
         * Toggle the desktop sidebar between expanded and icon-only, persisting the choice.
         * @returns {void}
         */
        toggleSidebarCollapsed() {
            this.sidebarCollapsed = !this.sidebarCollapsed;
            if (!this.compactViewport) {
                this.storedSidebarCollapsed = this.sidebarCollapsed;
                try {
                    localStorage.setItem("sidebarCollapsed", String(this.sidebarCollapsed));
                } catch (error) {
                    // localStorage may be unavailable; the toggle still works for this session.
                }
            }
        },

        /**
         * Switch between light and dark themes.
         * @returns {void}
         */
        toggleTheme() {
            this.$root.userTheme = this.$root.isDark ? "light" : "dark";
        },

        /**
         * Compute the maximum allowed navigation sidebar width for the current viewport.
         * @returns {number} Maximum width in pixels
         */
        getMaxSidebarWidth() {
            return Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, window.innerWidth - MIN_MAIN_WIDTH));
        },

        /**
         * Persist the navigation sidebar width in localStorage.
         * @param {number} width Width in pixels
         * @returns {void}
         */
        saveSidebarWidth(width) {
            writeStoredSidebarWidth(SIDEBAR_WIDTH_STORAGE_KEY, width);
        },

        /**
         * Clear all toast notifications.
         * @returns {void}
         */
        clearToasts() {
            toast.clear();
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
.ui-shell {
    display: flex;
    min-height: 100dvh;
}

.ui-shell--mobile {
    display: block;
}

.ui-conn-banner {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 200;
    padding: 0.5rem 1rem;
    background-color: var(--color-down);
    color: white;
    font-size: 0.8125rem;
    text-align: center;
}

.ui-conn-banner a {
    color: white;
    text-decoration: underline;
}

/* Sidebar */
.ui-sidebar {
    display: flex;
    flex-direction: column;
    width: 11.75rem;
    flex-shrink: 0;
    background-color: var(--surface-raised);
    border-right: 1px solid var(--border-subtle);
    height: 100dvh;
    position: sticky;
    top: 0;
    transition: width 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-sidebar:not(.ui-sidebar--collapsed) {
    max-width: calc(100vw - 22.5rem);
}

.ui-sidebar--resizing {
    transition: none;
}

.ui-sidebar--collapsed {
    width: 4.25rem;
}

.ui-sidebar__brand-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1.125rem 0.625rem 0.875rem 1rem;
}

.ui-sidebar--collapsed .ui-sidebar__brand-row {
    padding: 1.25rem 0.6875rem 1rem;
    flex-direction: column;
    gap: 0.75rem;
}

.ui-sidebar__brand {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    font-weight: 600;
    font-size: 0.9375rem;
    color: var(--text-primary);
    text-decoration: none;
    min-width: 0;
}

.ui-sidebar__logo {
    border-radius: 6px;
    flex-shrink: 0;
}

.ui-sidebar__brand-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-sidebar__collapse-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    flex-shrink: 0;
    border-radius: var(--radius-control);
    background-color: transparent;
    border: none;
    color: var(--text-tertiary);
    cursor: pointer;
    font-size: 0.75rem;
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1), color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-sidebar__collapse-btn:hover {
    background-color: var(--surface-hover);
    color: var(--text-primary);
}

.ui-sidebar--collapsed .ui-sidebar__link-text,
.ui-sidebar--collapsed .ui-sidebar__brand-text {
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

/* Mobile header */
.ui-mobile-header {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.875rem 1rem;
    border-bottom: 1px solid var(--border-subtle);
    background-color: var(--surface-raised);
}

.ui-mobile-header:has(.ui-mobile-header__link) {
    justify-content: space-between;
}

.ui-mobile-header__link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;

    /* A full 44px target without a taller header */
    margin: -0.75rem -0.5rem;
    padding: 0.75rem 0.5rem;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
    text-decoration: none;
}

.ui-mobile-header__link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: -2px;
}

.ui-mobile-header__link.router-link-active {
    color: var(--color-accent-400);
}

/* Main */
.ui-main {
    flex: 1;
    min-width: 0;
    padding: 1.5rem;
}

.ui-shell--mobile .ui-main {
    padding: 1.25rem 1rem;
}

/* Mobile bottom nav */
.ui-bottom-nav {
    z-index: 1000;
    position: fixed;
    bottom: 0;
    left: 0;
    width: 100%;
    height: calc(60px + env(safe-area-inset-bottom));
    display: flex;
    background-color: var(--surface-raised);
    border-top: 1px solid var(--border-subtle);
    padding-bottom: env(safe-area-inset-bottom);
}

.ui-bottom-nav__link {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    font-size: 0.6875rem;
    color: var(--text-tertiary);
    text-decoration: none;
}

.ui-bottom-nav__link svg {
    font-size: 1.0625rem;
}

.ui-bottom-nav__link--active {
    color: var(--color-accent-400);
}

.ui-clear-toasts {
    position: fixed;
    right: 1.25rem;
    bottom: 2rem;
    z-index: 100;
}
</style>
