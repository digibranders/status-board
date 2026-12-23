<template>
    <div ref="dashboardRoot" class="ui-dashboard" :class="{ 'ui-dashboard--mobile': $root.isMobile }">
        <div
            v-if="isCompactDashboard && showMonitorSidebar && monitorDrawerOpen"
            class="ui-dashboard__backdrop"
            @click="monitorDrawerOpen = false"
        />

        <div
            v-if="!$root.isMobile && showMonitorSidebar"
            v-show="!isCompactDashboard || monitorDrawerOpen"
            class="ui-dashboard__sidebar"
            :class="{ 'ui-dashboard__sidebar--drawer ui-shadow-panel': isCompactDashboard }"
            :style="sidebarStyle"
        >
            <div v-if="isCompactDashboard" class="ui-dashboard__drawer-header">
                <span class="ui-dashboard__drawer-title">{{ $t("Monitor List") }}</span>
                <AppButton
                    variant="ghost"
                    size="sm"
                    icon-only
                    :aria-label="$t('Close')"
                    @click="monitorDrawerOpen = false"
                >
                    <template #icon>
                        <font-awesome-icon icon="times" />
                    </template>
                </AppButton>
            </div>
            <AppButton variant="primary" to="/add" class="ui-dashboard__add-btn">
                <template #icon>
                    <font-awesome-icon icon="plus" />
                </template>
                {{ $t("Add New Monitor") }}
            </AppButton>
            <MonitorList :scrollbar="true" />
            <ResizeHandle
                v-if="!isCompactDashboard"
                v-model="monitorSidebarWidth"
                :default-width="monitorSidebarBounds.defaultWidth"
                :min-width="monitorSidebarBounds.minWidth"
                :max-width="monitorSidebarBounds.maxWidth"
                :get-max-width="getMaxMonitorSidebarWidth"
                variant="gutter"
                :aria-label="$t('Resize monitor sidebar')"
                :title="$t('Drag to resize (double-click to reset)')"
                @commit="saveMonitorSidebarWidth"
            />
        </div>

        <div ref="container" class="ui-dashboard__content">
            <div v-if="isCompactDashboard && showMonitorSidebar" class="ui-dashboard__drawer-bar">
                <AppButton variant="secondary" size="sm" @click="monitorDrawerOpen = true">
                    <template #icon>
                        <font-awesome-icon icon="list" />
                    </template>
                    {{ $t("Monitor List") }}
                    <span class="ui-dashboard__drawer-count">{{ Object.keys($root.monitorList).length }}</span>
                </AppButton>
            </div>
            <router-view :key="$route.meta.pageKey ?? $route.fullPath" :calculatedHeight="height" />
        </div>
    </div>
</template>

<script>
import MonitorList from "../components/MonitorList.vue";
import { readStoredSidebarWidth, writeStoredSidebarWidth } from "../util-frontend";

const MONITOR_SIDEBAR_WIDTH_STORAGE_KEY = "monitorSidebarWidth";
const DEFAULT_MONITOR_SIDEBAR_WIDTH = 256;
const MIN_MONITOR_SIDEBAR_WIDTH = 216;
const MAX_MONITOR_SIDEBAR_WIDTH = 480;
const MIN_DASHBOARD_CONTENT_WIDTH = 300;
const COMPACT_DASHBOARD_BREAKPOINT = 1024;

export default {
    components: {
        MonitorList,
    },
    data() {
        return {
            height: 0,
            monitorDrawerOpen: false,
            monitorSidebarWidth: readStoredSidebarWidth(
                MONITOR_SIDEBAR_WIDTH_STORAGE_KEY,
                DEFAULT_MONITOR_SIDEBAR_WIDTH,
                MIN_MONITOR_SIDEBAR_WIDTH,
                MAX_MONITOR_SIDEBAR_WIDTH
            ),
        };
    },
    computed: {
        isCompactDashboard() {
            return !this.$root.isMobile && this.$root.windowWidth <= COMPACT_DASHBOARD_BREAKPOINT;
        },
        sidebarStyle() {
            if (this.isCompactDashboard) {
                return {};
            }
            return {
                width: `${this.monitorSidebarWidth}px`,
            };
        },
        monitorSidebarBounds() {
            return {
                defaultWidth: DEFAULT_MONITOR_SIDEBAR_WIDTH,
                minWidth: MIN_MONITOR_SIDEBAR_WIDTH,
                maxWidth: MAX_MONITOR_SIDEBAR_WIDTH,
            };
        },
        // The monitor list sidebar only makes sense on monitor-focused pages
        // (dashboard home and monitor detail). The add, clone and edit forms use the full width. Settings,
        // status page management, and maintenance are unrelated to any
        // single monitor, so the sidebar is hidden there to give those
        // pages their full width instead of showing irrelevant context.
        showMonitorSidebar() {
            const path = this.$route.path;
            return path === "/dashboard" || path.startsWith("/dashboard/") || path === "/list";
        },
    },
    watch: {
        "$route.fullPath"() {
            this.monitorDrawerOpen = false;
        },
        isCompactDashboard(compact) {
            if (!compact) {
                this.monitorDrawerOpen = false;
            }
        },
    },
    mounted() {
        this.height = this.$refs.container.offsetHeight;
        window.addEventListener("keydown", this.onDrawerKeydown);
    },
    beforeUnmount() {
        window.removeEventListener("keydown", this.onDrawerKeydown);
    },
    methods: {
        /**
         * Close the tablet monitor drawer when pressing Escape.
         * @param {KeyboardEvent} event Keydown event
         * @returns {void}
         */
        onDrawerKeydown(event) {
            if (event.key === "Escape" && this.monitorDrawerOpen) {
                this.monitorDrawerOpen = false;
            }
        },

        /**
         * Compute the maximum allowed monitor sidebar width for the current container.
         * @returns {number} Maximum width in pixels
         */
        getMaxMonitorSidebarWidth() {
            const containerWidth = this.$refs.dashboardRoot?.clientWidth || window.innerWidth;
            return Math.max(
                MIN_MONITOR_SIDEBAR_WIDTH,
                Math.min(MAX_MONITOR_SIDEBAR_WIDTH, containerWidth - MIN_DASHBOARD_CONTENT_WIDTH)
            );
        },

        /**
         * Persist the monitor sidebar width in localStorage.
         * @param {number} width Width in pixels
         * @returns {void}
         */
        saveMonitorSidebarWidth(width) {
            writeStoredSidebarWidth(MONITOR_SIDEBAR_WIDTH_STORAGE_KEY, width);
        },
    },
};
</script>

<style scoped>
.ui-dashboard {
    display: flex;
    gap: 1.25rem;
    align-items: flex-start;
}

.ui-dashboard--mobile {
    display: block;
}

.ui-dashboard__sidebar {
    width: 16rem;
    max-width: calc(100% - 18.75rem);
    flex-shrink: 0;
    position: sticky;
    top: 1.5rem;
}

.ui-dashboard__backdrop {
    position: fixed;
    inset: 0;
    z-index: 55;
    background-color: rgba(0, 0, 0, 0.5);
}

.ui-dashboard__sidebar--drawer {
    position: fixed;
    top: 0;
    bottom: 0;
    inset-inline-start: 0;
    z-index: 60;
    width: 19rem;
    max-width: calc(100vw - 3rem);
    padding: 1rem;
    background-color: var(--surface-base);
    border-inline-end: 1px solid var(--border-subtle);
    display: flex;
    flex-direction: column;
}

.ui-dashboard__sidebar--drawer :deep(.ui-mlist) {
    flex: 1;
    min-height: 0;
    max-height: none;
    position: static;
}

.ui-dashboard__drawer-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.75rem;
}

.ui-dashboard__drawer-title {
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-dashboard__drawer-bar {
    margin-bottom: 0.875rem;
}

.ui-dashboard__drawer-count {
    margin-left: 0.25rem;
    padding: 0 0.375rem;
    border-radius: var(--radius-pill);
    background-color: var(--surface-hover);
    color: var(--text-secondary);
    font-size: var(--text-size-caption);
    font-variant-numeric: tabular-nums;
}

.ui-dashboard__add-btn {
    width: 100%;
    margin-bottom: 0.875rem;
}

.ui-dashboard__content {
    flex: 1;
    min-width: 0;
}
</style>
