<template>
    <div>
        <div
            class="ui-mitem"
            :style="depthMargin"
            :class="{ 'ui-mitem--drag-over': dragOverCount > 0 }"
            @dragstart="onDragStart"
            @dragenter.prevent="onDragEnter"
            @dragleave.prevent="onDragLeave"
            @dragover.prevent
            @drop.prevent="onDrop"
        >
            <!-- Checkbox -->
            <div v-if="isSelectMode" class="ui-mitem__select">
                <AppCheckbox
                    :model-value="isSelected(monitor.id)"
                    :aria-label="$t('Check/Uncheck')"
                    @click.stop
                    @update:model-value="toggleSelection"
                />
            </div>

            <router-link
                :to="monitorURL(monitor.id)"
                class="ui-mitem__link"
                :class="{
                    'ui-mitem__link--active': isActiveMonitor,
                    'ui-mitem__link--disabled': !monitor.active,
                    'ui-mitem__link--select-mode': isSelectMode,
                }"
            >
                <div class="ui-mitem__row">
                    <div class="ui-mitem__main">
                        <span
                            class="ui-mitem__dot"
                            :class="`ui-mitem__dot--${statusVariant}`"
                            :title="statusText"
                        ></span>
                        <span v-if="hasChildren" class="ui-mitem__collapse" @click.prevent="changeCollapsed">
                            <font-awesome-icon
                                icon="chevron-down"
                                class="ui-mitem__collapse-icon"
                                :class="{ 'ui-mitem__collapse-icon--collapsed': isCollapsed }"
                            />
                        </span>
                        <div class="ui-mitem__name-wrap">
                            <div class="ui-mitem__name">
                                {{ monitor.name }}
                            </div>
                            <div v-if="monitor.tags.length > 0" class="ui-mitem__tags">
                                <Tag
                                    v-for="tag in monitor.tags"
                                    :key="tag"
                                    :item="tag"
                                    :size="'sm'"
                                    :title="tag.name"
                                />
                            </div>
                        </div>
                    </div>
                    <Uptime :monitor="monitor" type="24" :pill="true" class="ui-mitem__uptime" />
                </div>
            </router-link>
        </div>

        <transition name="slide-fade-up">
            <div v-if="!isCollapsed" class="ui-mitem__children">
                <MonitorListItem
                    v-for="(item, index) in sortedChildMonitorList"
                    :key="index"
                    :monitor="item"
                    :isSelectMode="isSelectMode"
                    :isSelected="isSelected"
                    :select="select"
                    :deselect="deselect"
                    :depth="depth + 1"
                    :filter-func="filterFunc"
                    :sort-func="sortFunc"
                />
            </div>
        </transition>
    </div>
</template>

<script>
import Tag from "../components/Tag.vue";
import Uptime from "../components/Uptime.vue";
import { getMonitorRelativeURL } from "../util.ts";

export default {
    name: "MonitorListItem",
    components: {
        Uptime,
        Tag,
    },
    props: {
        /** Monitor this represents */
        monitor: {
            type: Object,
            default: null,
        },
        /** If the user is in select mode */
        isSelectMode: {
            type: Boolean,
            default: false,
        },
        /** How many ancestors are above this monitor */
        depth: {
            type: Number,
            default: 0,
        },
        /** Callback to determine if monitor is selected */
        isSelected: {
            type: Function,
            default: () => {},
        },
        /** Callback fired when monitor is selected */
        select: {
            type: Function,
            default: () => {},
        },
        /** Callback fired when monitor is deselected */
        deselect: {
            type: Function,
            default: () => {},
        },
        /** Function to filter child monitors */
        filterFunc: {
            type: Function,
            default: () => {},
        },
        /** Function to sort child monitors */
        sortFunc: {
            type: Function,
            default: () => {},
        },
    },
    data() {
        return {
            isCollapsed: true,
            dragOverCount: 0,
        };
    },
    computed: {
        sortedChildMonitorList() {
            let result = Object.values(this.$root.monitorList);

            // Get children
            result = result.filter((childMonitor) => childMonitor.parent === this.monitor.id);

            // Run filter on children
            result = result.filter(this.filterFunc);

            result.sort(this.sortFunc);

            return result;
        },
        hasChildren() {
            return this.sortedChildMonitorList.length > 0;
        },
        isActiveMonitor() {
            return Number(this.$route.params.id) === this.monitor.id;
        },
        depthMargin() {
            return {
                marginLeft: `${20 * this.depth}px`,
            };
        },
        status() {
            if (this.monitor.id in this.$root.lastHeartbeatList && this.$root.lastHeartbeatList[this.monitor.id]) {
                return this.$root.lastHeartbeatList[this.monitor.id].status;
            }
            return -1;
        },
        statusVariant() {
            switch (this.status) {
                case 0: return "down";
                case 1: return "up";
                case 2: return "pending";
                case 3: return "maintenance";
                default: return "neutral";
            }
        },
        statusText() {
            switch (this.status) {
                case 0: return this.$t("Down");
                case 1: return this.$t("Up");
                case 2: return this.$t("Pending");
                case 3: return this.$t("statusMaintenance");
                default: return this.$t("Unknown");
            }
        },
    },
    beforeMount() {
        // Always unfold if monitor is accessed directly
        if (this.monitor.childrenIDs.includes(parseInt(this.$route.params.id))) {
            this.isCollapsed = false;
            return;
        }

        // Set collapsed value based on local storage
        let storage = window.localStorage.getItem("monitorCollapsed");
        if (storage === null) {
            return;
        }

        let storageObject = JSON.parse(storage);
        if (storageObject[`monitor_${this.monitor.id}`] == null) {
            return;
        }

        this.isCollapsed = storageObject[`monitor_${this.monitor.id}`];
    },
    methods: {
        /**
         * Changes the collapsed value of the current monitor and saves
         * it to local storage
         * @returns {void}
         */
        changeCollapsed() {
            this.isCollapsed = !this.isCollapsed;

            // Save collapsed value into local storage
            let storage = window.localStorage.getItem("monitorCollapsed");
            let storageObject = {};
            if (storage !== null) {
                storageObject = JSON.parse(storage);
            }
            storageObject[`monitor_${this.monitor.id}`] = this.isCollapsed;

            window.localStorage.setItem("monitorCollapsed", JSON.stringify(storageObject));
        },
        /**
         * Initializes the drag operation if the monitor is draggable.
         * @param {DragEvent} event - The dragstart event triggered by the browser.
         * @returns {void} This method does not return anything.
         */
        onDragStart(event) {
            try {
                event.dataTransfer.setData("text/monitor-id", String(this.monitor.id));
                event.dataTransfer.effectAllowed = "move";
            } catch (e) {
                // ignore
            }
        },

        onDragEnter(event) {
            if (this.monitor.type !== "group") {
                return;
            }

            this.dragOverCount++;
        },

        onDragLeave(event) {
            if (this.monitor.type !== "group") {
                return;
            }

            this.dragOverCount = Math.max(0, this.dragOverCount - 1);
        },

        async onDrop(event) {
            this.dragOverCount = 0;

            // Only groups accept drops
            if (this.monitor.type !== "group") {
                return;
            }

            const draggedId = event.dataTransfer.getData("text/monitor-id");
            if (!draggedId) {
                return;
            }

            const draggedMonitorId = parseInt(draggedId);
            if (isNaN(draggedMonitorId) || draggedMonitorId === this.monitor.id) {
                return;
            }

            const draggedMonitor = this.$root.monitorList[draggedMonitorId];
            if (!draggedMonitor) {
                return;
            }

            // Save original parent so we can revert locally if server returns error
            const originalParent = draggedMonitor.parent;

            // Prepare a full monitor object (clone) and set new parent
            const monitorToSave = JSON.parse(JSON.stringify(draggedMonitor));
            monitorToSave.parent = this.monitor.id;

            // Optimistically update local state so UI updates immediately
            this.$root.monitorList[draggedMonitorId].parent = this.monitor.id;

            // Send updated monitor state via socket
            try {
                this.$root.getSocket().emit("editMonitor", monitorToSave, (res) => {
                    if (!res || !res.ok) {
                        // Revert local change on error
                        if (this.$root.monitorList[draggedMonitorId]) {
                            this.$root.monitorList[draggedMonitorId].parent = originalParent;
                        }
                        if (res && res.msg) {
                            this.$root.toastError(res.msg);
                        }
                    } else {
                        this.$root.toastRes(res);
                    }
                });
            } catch (e) {
                // revert on exception
                if (this.$root.monitorList[draggedMonitorId]) {
                    this.$root.monitorList[draggedMonitorId].parent = originalParent;
                }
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
         * Toggle selection of monitor
         * @returns {void}
         */
        toggleSelection() {
            if (this.isSelected(this.monitor.id)) {
                this.deselect(this.monitor.id);
            } else {
                this.select(this.monitor.id);
            }
        },
    },
};
</script>

<style scoped>
.ui-mitem {
    cursor: grab;
    position: relative;
    border-radius: var(--radius-control);
    border: 1px solid transparent;
}

.ui-mitem--drag-over {
    border: 2px dashed var(--color-accent-500);
    background-color: color-mix(in srgb, var(--color-accent-500) 8%, transparent);
}

.ui-mitem__select {
    position: absolute;
    top: 0.9375rem;
    left: 0.5rem;
    z-index: 5;
}

.ui-mitem__link {
    display: block;
    text-decoration: none;
    padding: 0.625rem 0.75rem;
    border-radius: var(--radius-control);
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-mitem__link:hover {
    background-color: var(--surface-hover);
}

.ui-mitem__link--active {
    background-color: color-mix(in srgb, var(--color-accent-500) 14%, transparent);
}

.ui-mitem__link--active:hover {
    background-color: color-mix(in srgb, var(--color-accent-500) 18%, transparent);
}

.ui-mitem__link--active .ui-mitem__name {
    color: var(--color-accent-400);
    font-weight: 600;
}

.ui-mitem__link--disabled {
    opacity: 0.4;
}

.ui-mitem__link--select-mode {
    padding-left: 2.375rem;
}

.ui-mitem__row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.ui-mitem__main {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    flex: 1 1 100%;
}

.ui-mitem__collapse {
    display: flex;
    color: var(--text-tertiary);
    cursor: pointer;
    flex-shrink: 0;
}

.ui-mitem__collapse-icon {
    font-size: 0.6875rem;
    transition: transform 200ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-mitem__collapse-icon--collapsed {
    transform: rotate(-90deg);
}

.ui-mitem__name-wrap {
    min-width: 0;
    flex: 1;
}

.ui-mitem__name {
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-mitem__tags {
    margin-top: 0.25rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
}

.ui-mitem__uptime {
    flex-shrink: 0;
}

.ui-mitem__dot {
    flex-shrink: 0;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 999px;
}

.ui-mitem__dot--up {
    background-color: var(--color-up);
}

.ui-mitem__dot--down {
    background-color: var(--color-down);
}

.ui-mitem__dot--pending {
    background-color: var(--color-pending);
}

.ui-mitem__dot--maintenance {
    background-color: var(--color-maintenance);
}

.ui-mitem__dot--neutral {
    background-color: var(--text-tertiary);
}

.ui-mitem__children {
    margin-left: 0.5rem;
    border-left: 1px solid var(--border-subtle);
    padding-left: 0.5rem;
}
</style>
