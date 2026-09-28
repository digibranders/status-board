<template>
    <div class="ui-dashboard" :class="{ 'ui-dashboard--mobile': $root.isMobile }">
        <div v-if="!$root.isMobile && showMonitorSidebar" class="ui-dashboard__sidebar">
            <router-link to="/add" class="ui-dashboard__add-link">
                <AppButton variant="primary">
                    <template #icon>
                        <font-awesome-icon icon="plus" />
                    </template>
                    {{ $t("Add New Monitor") }}
                </AppButton>
            </router-link>
            <MonitorList :scrollbar="true" />
        </div>

        <div ref="container" class="ui-dashboard__content">
            <router-view :key="$route.fullPath" :calculatedHeight="height" />
        </div>
    </div>
</template>

<script>
import MonitorList from "../components/MonitorList.vue";

export default {
    components: {
        MonitorList,
    },
    data() {
        return {
            height: 0,
        };
    },
    computed: {
        // The monitor list sidebar only makes sense on monitor-focused pages
        // (dashboard home, monitor detail/edit, add/clone). Settings,
        // status page management, and maintenance are unrelated to any
        // single monitor, so the sidebar is hidden there to give those
        // pages their full width instead of showing irrelevant context.
        showMonitorSidebar() {
            const path = this.$route.path;
            return (
                path === "/dashboard" ||
                path.startsWith("/dashboard/") ||
                path === "/add" ||
                path.startsWith("/clone/") ||
                path === "/list"
            );
        },
    },
    mounted() {
        this.height = this.$refs.container.offsetHeight;
    },
};
</script>

<style scoped>
.ui-dashboard {
    display: flex;
    gap: 1.5rem;
    align-items: flex-start;
}

.ui-dashboard--mobile {
    display: block;
}

.ui-dashboard__sidebar {
    width: 21rem;
    flex-shrink: 0;
    position: sticky;
    top: 1.75rem;
}

.ui-dashboard__add-link {
    display: block;
    margin-bottom: 0.875rem;
}

.ui-dashboard__add-link :deep(.ui-btn) {
    width: 100%;
}

.ui-dashboard__content {
    flex: 1;
    min-width: 0;
}
</style>
