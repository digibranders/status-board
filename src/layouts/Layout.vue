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

            <SidebarMenu :collapsed="sidebarCollapsed" @search="paletteOpen = true" />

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
            <DialogRoot v-if="$root.loggedIn" v-model:open="menuOpen">
                <DialogTrigger class="ui-mobile-header__menu" :aria-label="$t('Open menu')">
                    <font-awesome-icon icon="bars" aria-hidden="true" />
                </DialogTrigger>
                <DialogPortal>
                    <DialogOverlay as-child>
                        <div class="ui-drawer__overlay" />
                    </DialogOverlay>
                    <DialogContent as-child :aria-describedby="undefined" @close-auto-focus="onMenuClosed">
                        <div class="ui-drawer" @click="onMenuClick">
                            <div class="ui-drawer__head">
                                <DialogTitle as-child>
                                    <span class="ui-sidebar__brand">
                                        <img class="ui-sidebar__logo" width="26" height="26" src="/icon.svg" alt="" />
                                        {{ $t("Statusboard") }}
                                    </span>
                                </DialogTitle>
                                <DialogClose class="ui-mobile-header__menu" :aria-label="$t('Close')">
                                    <font-awesome-icon icon="times" aria-hidden="true" />
                                </DialogClose>
                            </div>
                            <SidebarMenu @search="openSearchFromMenu" />
                        </div>
                    </DialogContent>
                </DialogPortal>
            </DialogRoot>
            <router-link to="/dashboard" class="ui-sidebar__brand">
                <img class="ui-sidebar__logo" width="24" height="24" src="/icon.svg" alt="" />
                <span>{{ $t("Statusboard") }}</span>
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
            <router-link to="/incidents" class="ui-bottom-nav__link" active-class="ui-bottom-nav__link--active">
                <font-awesome-icon icon="exclamation-triangle" />
                <span>{{ $t("Incidents") }}</span>
            </router-link>
            <router-link v-if="$root.canOpen('/errors')" to="/errors" class="ui-bottom-nav__link" active-class="ui-bottom-nav__link--active">
                <font-awesome-icon icon="bug" />
                <span>{{ $t("Errors") }}</span>
            </router-link>
            <router-link v-if="$root.canOpen('/servers')" to="/servers" class="ui-bottom-nav__link" active-class="ui-bottom-nav__link--active">
                <font-awesome-icon icon="server" />
                <span>{{ $t("Servers") }}</span>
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
import SidebarMenu from "../components/SidebarMenu.vue";
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle, DialogTrigger } from "reka-ui";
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
        SidebarMenu,
        DialogClose,
        DialogContent,
        DialogOverlay,
        DialogPortal,
        DialogRoot,
        DialogTitle,
        DialogTrigger,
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
            menuOpen: false,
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

        "$root.isMobile"() {
            this.menuOpen = false;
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
         * Close the phone menu once a link in it was followed, also when it leads to the page already open.
         * @param {MouseEvent} event Click in the menu
         * @returns {void}
         */
        onMenuClick(event) {
            if (event.target.closest("a")) {
                this.menuOpen = false;
            }
        },

        /**
         * Swap the phone menu for the search.
         * @returns {void}
         */
        openSearchFromMenu() {
            this.menuOpen = false;
            this.paletteOpen = true;
        },

        /**
         * The closing menu hands focus back to its button, unless the search has it now.
         * @param {Event} event Focus event of the dialog
         * @returns {void}
         */
        onMenuClosed(event) {
            if (this.paletteOpen) {
                event.preventDefault();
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

.ui-sidebar--collapsed .ui-sidebar__brand-text {
    display: none;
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

.ui-mobile-header:has(.ui-mobile-header__menu) {
    justify-content: flex-start;
    gap: 0.5rem;
}

.ui-mobile-header__menu {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.75rem;
    height: 2.75rem;

    /* A full 44px target without a taller header */
    margin: -0.75rem 0 -0.75rem -0.75rem;
    border: none;
    border-radius: var(--radius-control);
    background: transparent;
    font-size: 1.125rem;
    color: var(--text-secondary);
    cursor: pointer;
}

.ui-mobile-header__menu:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: -2px;
}

/* Phone menu */
.ui-drawer__overlay {
    position: fixed;
    inset: 0;
    z-index: 70;
    background-color: rgba(0, 0, 0, 0.55);
}

.ui-drawer {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 71;
    display: flex;
    flex-direction: column;
    width: min(18rem, 85vw);
    padding-top: env(safe-area-inset-top);
    padding-bottom: env(safe-area-inset-bottom);
    padding-left: env(safe-area-inset-left);
    border-right: 1px solid var(--border-subtle);
    background-color: var(--surface-raised);
    outline: none;
}

.ui-drawer__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1.125rem 1rem 0.875rem;
}

.ui-drawer__head .ui-mobile-header__menu {
    margin: -0.75rem -0.75rem -0.75rem 0;
}

@media (prefers-reduced-motion: no-preference) {
    .ui-drawer {
        animation: ui-drawer-in 200ms var(--ease-out);
    }

    .ui-drawer__overlay {
        animation: ui-drawer-fade 200ms var(--ease-out);
    }
}

@keyframes ui-drawer-in {
    from {
        transform: translateX(-100%);
    }
}

@keyframes ui-drawer-fade {
    from {
        opacity: 0;
    }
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
    /* Above the page, below dialogs, menus and the phone menu (70 and up) */
    z-index: 50;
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
