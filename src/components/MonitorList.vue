<template>
    <div class="ui-mlist">
        <div class="ui-mlist__header">
            <!-- Line 1: Checkbox + Status + Tags + Search Bar -->
            <div class="ui-mlist__filter-row">
                <div v-if="$root.canEdit" class="ui-mlist__select-all">
                    <AppCheckbox
                        v-if="!selectMode"
                        :model-value="selectMode"
                        :aria-label="$t('selectAllMonitorsAria')"
                        @update:model-value="(v) => { selectMode = v; selectAll = v; }"
                    />
                    <AppCheckbox
                        v-else
                        v-model="selectAll"
                        :aria-label="selectAll ? $t('deselectAllMonitorsAria') : $t('selectAllMonitorsAria')"
                    />
                </div>

                <div class="ui-mlist__search">
                    <font-awesome-icon icon="search" class="ui-mlist__search-icon" />
                    <button
                        v-if="searchText != ''"
                        type="button"
                        class="ui-mlist__clear-search"
                        :aria-label="$t('Clear')"
                        @click="clearSearchText"
                    >
                        <font-awesome-icon icon="times" />
                    </button>
                    <form @submit.prevent>
                        <input
                            v-model="searchText"
                            class="ui-mlist__search-input"
                            :placeholder="$t('Search...')"
                            :aria-label="$t('Search monitored sites')"
                            autocomplete="off"
                        />
                    </form>
                </div>

                <MonitorListFilter
                    :filterState="filterState"
                    :allCollapsed="allGroupsCollapsed"
                    :hasGroups="groupMonitors.length >= 2"
                    @update-filter="updateFilter"
                    @toggle-collapse-all="toggleCollapseAll"
                />
            </div>

            <!-- Line 2: Cancel + Actions (shown while selection mode is active, even with nothing selected yet) -->
            <div v-if="selectMode" class="ui-mlist__selection-row">
                <AppButton variant="secondary" size="sm" @click="cancelSelectMode">
                    {{ $t("Cancel") }}
                </AppButton>

                <AppDropdownMenu align="start">
                    <template #trigger>
                        <span>
                            <AppButton variant="secondary" size="sm" :disabled="bulkActionInProgress || selectedMonitorCount === 0">
                                {{ $t("Actions") }}
                                <template #icon>
                                    <font-awesome-icon icon="chevron-down" />
                                </template>
                            </AppButton>
                        </span>
                    </template>
                    <AppMenuItem icon="pause" @select="pauseDialog">
                        {{ $t("Pause") }}
                    </AppMenuItem>
                    <AppMenuItem icon="play" @select="resumeSelected">
                        {{ $t("Resume") }}
                    </AppMenuItem>
                    <AppMenuItem icon="edit" @select="$refs.bulkEdit.show(Object.keys(selectedMonitors).map(Number))">
                        {{ $t("Edit") }}
                    </AppMenuItem>
                    <AppMenuItem icon="trash" danger @select="$refs.confirmDelete.show()">
                        {{ $t("Delete") }}
                    </AppMenuItem>
                </AppDropdownMenu>

                <span class="ui-mlist__selected-count">
                    {{ $t("selectedMonitorCountMsg", selectedMonitorCount) }}
                </span>
            </div>
        </div>
        <div
            ref="monitorList"
            class="ui-mlist__items"
            :class="{ scrollbar: scrollbar }"
            data-testid="monitor-list"
        >
            <div v-if="!$root.monitorListLoaded" class="ui-mlist__skeleton" aria-busy="true">
                <Skeleton v-for="n in 6" :key="n" height="2.25rem" />
            </div>

            <div v-else-if="Object.keys($root.monitorList).length === 0" class="ui-mlist__empty">
                {{ $t("No Monitors, please") }}
                <router-link to="/add">{{ $t("add one") }}</router-link>
            </div>

            <div v-else-if="sortedMonitorList.length === 0" class="ui-mlist__empty ui-mlist__empty--filtered">
                <p class="ui-mlist__empty-text">{{ $t("noMonitorsMatchFilters") }}</p>
                <AppButton variant="secondary" size="sm" @click="resetAllFilters">
                    {{ $t("Clear filters") }}
                </AppButton>
            </div>

            <template v-else>
                <MonitorListItem
                    v-for="item in sortedMonitorList"
                    :key="`${item.id}-${collapseKey}`"
                    :monitor="item"
                    :isSelectMode="selectMode"
                    :isSelected="isSelected"
                    :select="select"
                    :deselect="deselect"
                    :filter-func="filterFunc"
                    :sort-func="sortFunc"
                />
            </template>
        </div>
    </div>

    <BulkEditDialog ref="bulkEdit" @saved="cancelSelectMode" />

    <Confirm ref="confirmPause" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="pauseSelected">
        {{ $t("pauseMonitorMsg") }}
    </Confirm>

    <Confirm ref="confirmDelete" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="deleteSelected">
        {{ $t("deleteMonitorsMsg") }}
    </Confirm>
</template>

<script>
import BulkEditDialog from "./monitor/BulkEditDialog.vue";
import Confirm from "../components/Confirm.vue";
import MonitorListItem from "../components/MonitorListItem.vue";
import MonitorListFilter from "./MonitorListFilter.vue";
import { getMonitorRelativeURL } from "../util.ts";

export default {
    components: {
        BulkEditDialog,
        Confirm,
        MonitorListItem,
        MonitorListFilter,
    },
    props: {
        /** Should the scrollbar be shown */
        scrollbar: {
            type: Boolean,
        },
    },
    data() {
        return {
            searchText: "",
            selectMode: false,
            selectAll: false,
            disableSelectAllWatcher: false,
            selectedMonitors: {},
            windowTop: 0,
            bulkActionInProgress: false,
            filterState: {
                status: null,
                active: null,
                tags: null,
            },
            collapseKey: 0,
        };
    },
    computed: {
        /**
         * Returns a sorted list of monitors based on the applied filters and search text.
         * @returns {Array} The sorted list of monitors.
         */
        sortedMonitorList() {
            let result = Object.values(this.$root.monitorList);

            result = result.filter((monitor) => {
                // The root list does not show children
                if (monitor.parent !== null) {
                    return false;
                }
                return true;
            });

            result = result.filter(this.filterFunc);

            result.sort(this.sortFunc);

            return result;
        },

        isDarkTheme() {
            return document.body.classList.contains("dark");
        },

        selectedMonitorCount() {
            return Object.keys(this.selectedMonitors).length;
        },

        /**
         * Determines if any filters are active.
         * @returns {boolean} True if any filter is active, false otherwise.
         */
        filtersActive() {
            return (
                this.filterState.status != null ||
                this.filterState.active != null ||
                this.filterState.tags != null ||
                this.searchText !== ""
            );
        },

        /**
         * Gets all group monitors that have children at any nesting level
         * @returns {Array} Array of group monitors with children
         */
        groupMonitors() {
            const monitors = Object.values(this.$root.monitorList);
            return monitors.filter((m) => m.type === "group" && monitors.some((child) => child.parent === m.id));
        },

        /**
         * Determines if all groups are collapsed.
         * Note: collapseKey is included to force re-computation when toggleCollapseAll()
         * updates localStorage, since Vue cannot detect localStorage changes.
         * @returns {boolean} True if all groups are collapsed
         */
        allGroupsCollapsed() {
            // collapseKey forces this computed to re-evaluate after localStorage updates
            if (this.collapseKey < 0 || this.groupMonitors.length === 0) {
                return true;
            }

            const storage = window.localStorage.getItem("monitorCollapsed");
            if (storage === null) {
                return true; // Default is collapsed
            }

            const storageObject = JSON.parse(storage);
            return this.groupMonitors.every((group) => storageObject[`monitor_${group.id}`] !== false);
        },
    },
    watch: {
        searchText() {
            for (let monitor of this.sortedMonitorList) {
                if (!this.selectedMonitors[monitor.id]) {
                    if (this.selectAll) {
                        this.disableSelectAllWatcher = true;
                        this.selectAll = false;
                    }
                    break;
                }
            }
        },
        selectAll() {
            if (!this.disableSelectAllWatcher) {
                this.selectedMonitors = {};

                if (this.selectAll) {
                    this.sortedMonitorList.forEach((item) => {
                        this.selectedMonitors[item.id] = true;
                    });
                } else {
                    // Exit select mode when unchecking "select all"
                    this.selectMode = false;
                }
            } else {
                this.disableSelectAllWatcher = false;
            }
        },
        selectMode() {
            if (!this.selectMode) {
                this.selectAll = false;
                this.selectedMonitors = {};
            }
        },
    },
    mounted() {
        window.addEventListener("scroll", this.onScroll);
    },
    beforeUnmount() {
        window.removeEventListener("scroll", this.onScroll);
    },
    methods: {
        /**
         * Handle user scroll
         * @returns {void}
         */
        onScroll() {
            if (window.top.scrollY <= 133) {
                this.windowTop = window.top.scrollY;
            } else {
                this.windowTop = 133;
            }
        },
        /**
         * Get URL of monitor
         * @param {number} id ID of monitor
         * @returns {string} Relative URL of monitor
         */
        monitorURL(id) {
            return getMonitorRelativeURL(id);
        },
        /**
         * Clear the search bar
         * @returns {void}
         */
        clearSearchText() {
            this.searchText = "";
        },
        /**
         * Clear both search text and all active monitor list filters.
         * @returns {void}
         */
        resetAllFilters() {
            this.searchText = "";
            this.filterState = {
                status: null,
                active: null,
                tags: null,
            };
        },
        /**
         * Update the MonitorList Filter
         * @param {object} newFilter Object with new filter
         * @returns {void}
         */
        updateFilter(newFilter) {
            this.filterState = newFilter;
        },
        /**
         * Toggle collapse state for all group monitors
         * If collapsing all groups while viewing a nested group, navigate to its root parent
         * @returns {void}
         */
        toggleCollapseAll() {
            const shouldCollapse = !this.allGroupsCollapsed;

            let storageObject = {};
            const storage = window.localStorage.getItem("monitorCollapsed");
            if (storage !== null) {
                storageObject = JSON.parse(storage);
            }

            this.groupMonitors.forEach((group) => {
                storageObject[`monitor_${group.id}`] = shouldCollapse;
            });

            window.localStorage.setItem("monitorCollapsed", JSON.stringify(storageObject));

            // If collapsing all and currently viewing a nested group, navigate to root parent
            if (shouldCollapse) {
                const currentMonitorId = parseInt(this.$route.params.id);
                const currentMonitor = this.$root.monitorList[currentMonitorId];

                if (currentMonitor && currentMonitor.parent !== null) {
                    // Find the root parent by traversing up the hierarchy
                    let rootParentId = currentMonitor.parent;
                    let rootParent = this.$root.monitorList[rootParentId];

                    while (rootParent && rootParent.parent !== null) {
                        rootParentId = rootParent.parent;
                        rootParent = this.$root.monitorList[rootParentId];
                    }

                    // Navigate to the root parent, then increment collapseKey to force re-render
                    this.$router.push(getMonitorRelativeURL(rootParentId)).finally(() => {
                        this.collapseKey++;
                    });
                    return;
                }
            }

            this.collapseKey++;
        },
        /**
         * Deselect a monitor
         * @param {number} id ID of monitor
         * @returns {void}
         */
        deselect(id) {
            delete this.selectedMonitors[id];
        },
        /**
         * Select a monitor
         * @param {number} id ID of monitor
         * @returns {void}
         */
        select(id) {
            this.selectedMonitors[id] = true;
        },
        /**
         * Determine if monitor is selected
         * @param {number} id ID of monitor
         * @returns {bool} Is the monitor selected?
         */
        isSelected(id) {
            return id in this.selectedMonitors;
        },
        /**
         * Disable select mode and reset selection
         * @returns {void}
         */
        cancelSelectMode() {
            this.selectMode = false;
            this.selectedMonitors = {};
        },
        /**
         * Show dialog to confirm pause
         * @returns {void}
         */
        pauseDialog() {
            this.$refs.confirmPause.show();
        },
        /**
         * Pause each selected monitor
         * @returns {void}
         */
        pauseSelected() {
            if (this.bulkActionInProgress) {
                return;
            }

            const activeMonitors = Object.keys(this.selectedMonitors).filter((id) => this.$root.monitorList[id].active);

            if (activeMonitors.length === 0) {
                this.$root.toastError(this.$t("noMonitorsPausedMsg"));
                return;
            }

            this.bulkActionInProgress = true;
            activeMonitors.forEach((id) => this.$root.getSocket().emit("pauseMonitor", id, () => {}));
            this.$root.toastSuccess(this.$t("pausedMonitorsMsg", activeMonitors.length));
            this.bulkActionInProgress = false;
            this.cancelSelectMode();
        },
        /**
         * Resume each selected monitor
         * @returns {void}
         */
        resumeSelected() {
            if (this.bulkActionInProgress) {
                return;
            }

            const inactiveMonitors = Object.keys(this.selectedMonitors).filter(
                (id) => !this.$root.monitorList[id].active
            );

            if (inactiveMonitors.length === 0) {
                this.$root.toastError(this.$t("noMonitorsResumedMsg"));
                return;
            }

            this.bulkActionInProgress = true;
            inactiveMonitors.forEach((id) => this.$root.getSocket().emit("resumeMonitor", id, () => {}));
            this.$root.toastSuccess(this.$t("resumedMonitorsMsg", inactiveMonitors.length));
            this.bulkActionInProgress = false;
            this.cancelSelectMode();
        },
        /**
         * Delete each selected monitor
         * @returns {Promise<void>}
         */
        async deleteSelected() {
            if (this.bulkActionInProgress) {
                return;
            }

            const monitorIds = Object.keys(this.selectedMonitors);

            this.bulkActionInProgress = true;
            let successCount = 0;
            let errorCount = 0;

            for (const id of monitorIds) {
                try {
                    await new Promise((resolve, reject) => {
                        this.$root.getSocket().emit("deleteMonitor", id, false, (res) => {
                            if (res.ok) {
                                successCount++;
                                resolve();
                            } else {
                                errorCount++;
                                reject();
                            }
                        });
                    });
                } catch (error) {
                    // Error already counted
                }
            }

            this.bulkActionInProgress = false;

            if (successCount > 0) {
                this.$root.toastSuccess(this.$t("deletedMonitorsMsg", successCount));
            }
            if (errorCount > 0) {
                this.$root.toastError(this.$t("bulkDeleteErrorMsg", errorCount));
            }

            this.cancelSelectMode();
        },
        /**
         * Whether a monitor should be displayed based on the filters
         * @param {object} monitor Monitor to check
         * @returns {boolean} Should the monitor be displayed
         */
        filterFunc(monitor) {
            // Group monitors bypass filter if at least 1 of children matched
            if (monitor.type === "group") {
                const children = Object.values(this.$root.monitorList).filter((m) => m.parent === monitor.id);
                if (children.some((child, index, children) => this.filterFunc(child))) {
                    return true;
                }
            }

            // filter by search text
            // finds monitor name, tag name or tag value
            let searchTextMatch = true;
            if (this.searchText !== "") {
                const loweredSearchText = this.searchText.toLowerCase();
                searchTextMatch =
                    monitor.name.toLowerCase().includes(loweredSearchText) ||
                    monitor.tags.find(
                        (tag) =>
                            tag.name.toLowerCase().includes(loweredSearchText) ||
                            tag.value?.toLowerCase().includes(loweredSearchText)
                    );
            }

            // filter by status
            let statusMatch = true;
            if (this.filterState.status != null && this.filterState.status.length > 0) {
                if (monitor.id in this.$root.lastHeartbeatList && this.$root.lastHeartbeatList[monitor.id]) {
                    monitor.status = this.$root.lastHeartbeatList[monitor.id].status;
                }
                statusMatch = this.filterState.status.includes(monitor.status);
            }

            // filter by active
            let activeMatch = true;
            if (this.filterState.active != null && this.filterState.active.length > 0) {
                activeMatch = this.filterState.active.includes(monitor.active);
            }

            // filter by tags
            let tagsMatch = true;
            if (this.filterState.tags != null && this.filterState.tags.length > 0) {
                tagsMatch =
                    monitor.tags
                        .map((tag) => tag.tag_id) // convert to array of tag IDs
                        .filter((monitorTagId) => this.filterState.tags.includes(monitorTagId)).length > 0; // perform Array Intersaction between filter and monitor's tags
            }

            return searchTextMatch && statusMatch && activeMatch && tagsMatch;
        },
        /**
         * Function used in Array.sort to order monitors in a list.
         * @param {*} m1 monitor 1
         * @param {*} m2 monitor 2
         * @returns {number} -1, 0 or 1
         */
        sortFunc(m1, m2) {
            if (m1.active !== m2.active) {
                if (m1.active === false) {
                    return 1;
                }

                if (m2.active === false) {
                    return -1;
                }
            }

            if (m1.weight !== m2.weight) {
                if (m1.weight > m2.weight) {
                    return -1;
                }

                if (m1.weight < m2.weight) {
                    return 1;
                }
            }

            return m1.name.localeCompare(m2.name);
        },
    },
};
</script>

<style scoped>
.ui-mlist {
    height: auto;
    max-height: calc(100vh - 8.5rem);
    position: sticky;
    top: 0.625rem;
    display: flex;
    flex-direction: column;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    overflow: hidden;
}

.ui-mlist__header {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.625rem;
    border-bottom: 1px solid var(--border-subtle);
    flex-shrink: 0;
}

.ui-mlist__filter-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
    width: 100%;
}

.ui-mlist__select-all {
    flex-shrink: 0;
}

.ui-mlist__search {
    position: relative;
    display: flex;
    align-items: center;
    flex: 1 1 5.25rem;
    min-width: 5.25rem;
}

.ui-mlist__search form {
    width: 100%;
}

.ui-mlist__search-icon {
    position: absolute;
    left: 0.5625rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
    pointer-events: none;
}

.ui-mlist__search-input {
    width: 100%;
    background-color: var(--surface-base);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    color: var(--text-primary);
    font-size: 0.8125rem;
    padding: 0.4375rem 1.625rem;
}

.ui-mlist__search-input:focus {
    outline: none;
    border-color: var(--color-accent-500);
}

.ui-mlist__clear-search {
    position: absolute;
    right: 0.375rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    padding: 0;
    background: none;
    border: 0;
    border-radius: var(--radius-control);
    color: var(--text-tertiary);
    cursor: pointer;
    font-size: 0.75rem;
    z-index: 1;
}

.ui-mlist__clear-search:hover {
    color: var(--text-primary);
}

.ui-mlist__clear-search:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 1px;
}

.ui-mlist__selection-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
}

.ui-mlist__selected-count {
    margin-left: auto;
    white-space: nowrap;
    font-size: 0.8125rem;
    color: var(--text-secondary);
}

.ui-mlist__items {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0.5rem;
}

.ui-mlist__skeleton {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.25rem;
}

.ui-mlist__empty {
    text-align: center;
    padding: 0.75rem 0.5rem;
    font-size: 0.875rem;
    color: var(--text-secondary);
}

.ui-mlist__empty--filtered {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.625rem;
    padding: 1.25rem 0.5rem;
}

.ui-mlist__empty-text {
    margin: 0;
    color: var(--text-secondary);
}

.ui-mlist__empty :deep(a) {
    color: var(--color-accent-400);
    font-weight: 500;
    text-decoration: none;
}

.ui-mlist__empty :deep(a:hover) {
    text-decoration: underline;
}

@media (max-width: 770px) {
    .ui-mlist {
        height: auto;
        max-height: none;
        position: static;
    }
}
</style>
