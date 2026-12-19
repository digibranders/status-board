<template>
    <div ref="dashboardRoot" class="ui-dashboard" :class="{ 'ui-dashboard--mobile': $root.isMobile }">
        <div
            v-if="!$root.isMobile && showMonitorSidebar"
            class="ui-dashboard__sidebar"
            :style="{ width: `${monitorSidebarWidth}px` }"
        >
            <AppButton variant="primary" to="/add" class="ui-dashboard__add-btn">
                <template #icon>
                    <font-awesome-icon icon="plus" />
                </template>
                {{ $t("Add New Monitor") }}
            </AppButton>
            <MonitorList :scrollbar="true" />
            <ResizeHandle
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
            <router-view :key="$route.fullPath" :calculatedHeight="height" />
        </div>
    </div>
</template>

<script>
import MonitorList from "../components/MonitorList.vue";
import { readStoredSidebarWidth, writeStoredSidebarWidth } from "../util-frontend";

const MONITOR_SIDEBAR_WIDTH_STORAGE_KEY = "monitorSidebarWidth";
const DEFAULT_MONITOR_SIDEBAR_WIDTH = 272;
const MIN_MONITOR_SIDEBAR_WIDTH = 216;
const MAX_MONITOR_SIDEBAR_WIDTH = 480;
const MIN_DASHBOARD_CONTENT_WIDTH = 300;

export default {
    components: {
        MonitorList,
    },
    data() {
        return {
            height: 0,
            monitorSidebarWidth: readStoredSidebarWidth(
                MONITOR_SIDEBAR_WIDTH_STORAGE_KEY,
                DEFAULT_MONITOR_SIDEBAR_WIDTH,
                MIN_MONITOR_SIDEBAR_WIDTH,
                MAX_MONITOR_SIDEBAR_WIDTH
            ),
        };
    },
    computed: {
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
    mounted() {
        this.height = this.$refs.container.offsetHeight;
    },
    methods: {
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
    width: 17rem;
    max-width: calc(100% - 18.75rem);
    flex-shrink: 0;
    position: sticky;
    top: 1.5rem;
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
