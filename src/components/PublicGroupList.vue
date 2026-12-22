<template>
    <!-- Group List -->
    <Draggable v-model="$root.publicGroupList" :disabled="!editMode" item-key="id" :animation="100">
        <template #item="group">
            <div class="ui-pgl__group" data-testid="group">
                <!-- Group Title -->
                <h2 class="ui-pgl__group-title">
                    <font-awesome-icon
                        v-if="editMode && showGroupDrag"
                        icon="arrows-alt-v"
                        class="ui-pgl__action ui-pgl__action--drag"
                    />
                    <font-awesome-icon
                        v-if="editMode"
                        icon="times"
                        class="ui-pgl__action ui-pgl__action--remove"
                        @click="removeGroup(group.index)"
                    />
                    <span class="ui-pgl__collapse-toggle" @click="toggleGroup(group.element)">
                        <font-awesome-icon
                            icon="chevron-down"
                            class="ui-pgl__chevron"
                            :class="{ 'ui-pgl__chevron--collapsed': isGroupCollapsed(group.element) }"
                        />
                    </span>
                    <Editable
                        v-model="group.element.name"
                        :contenteditable="editMode"
                        tag="span"
                        :class="{ 'ui-pgl__collapse-toggle': !editMode }"
                        data-testid="group-name"
                        @click="!editMode && toggleGroup(group.element)"
                    />
                </h2>

                <transition name="slide-fade-up">
                    <AppCard v-if="!isGroupCollapsed(group.element)" class="ui-pgl__monitor-list">
                        <div v-if="group.element.monitorList.length === 0" class="ui-pgl__empty">
                            {{ $t("No Monitors") }}
                        </div>

                        <!-- Monitor List -->
                        <!-- animation is not working, no idea why -->
                        <Draggable
                            v-model="group.element.monitorList"
                            group="same-group"
                            :disabled="!editMode"
                            :animation="100"
                            item-key="id"
                        >
                            <template #item="monitor">
                                <div class="ui-pgl__item" data-testid="monitor">
                                    <div class="ui-pgl__row">
                                        <div class="ui-pgl__info-col">
                                            <div class="ui-pgl__info">
                                                <font-awesome-icon
                                                    v-if="editMode"
                                                    icon="arrows-alt-v"
                                                    class="ui-pgl__action ui-pgl__action--drag"
                                                />
                                                <font-awesome-icon
                                                    v-if="editMode"
                                                    icon="times"
                                                    class="ui-pgl__action ui-pgl__action--remove"
                                                    @click="removeMonitor(group.index, monitor.index)"
                                                />

                                                <font-awesome-icon
                                                    v-if="editMode"
                                                    icon="cog"
                                                    class="ui-pgl__action ui-pgl__action--settings"
                                                    data-testid="monitor-settings"
                                                    @click="$refs.monitorSettingDialog.show(group, monitor)"
                                                />
                                                <Status
                                                    v-if="showOnlyLastHeartbeat"
                                                    :status="statusOfLastHeartbeat(monitor.element.id)"
                                                />
                                                <Uptime v-else :monitor="monitor.element" type="24" :pill="true" />
                                                <a
                                                    v-if="showLink(monitor)"
                                                    :href="monitor.element.url"
                                                    class="ui-pgl__item-name"
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    data-testid="monitor-name"
                                                >
                                                    {{ monitor.element.name }}
                                                </a>
                                                <p v-else class="ui-pgl__item-name" data-testid="monitor-name">
                                                    {{ monitor.element.name }}
                                                </p>
                                            </div>
                                            <div class="ui-pgl__extra-info">
                                                <div
                                                    v-if="
                                                        showCertificateExpiry && monitor.element.certExpiryDaysRemaining
                                                    "
                                                >
                                                    <Tag
                                                        :item="{
                                                            name: $t('Cert Exp.'),
                                                            value: formattedCertExpiryMessage(monitor),
                                                            color: certExpiryColor(monitor),
                                                        }"
                                                        :size="'sm'"
                                                    />
                                                </div>
                                                <div v-if="showTags">
                                                    <Tag
                                                        v-for="tag in monitor.element.tags"
                                                        :key="tag"
                                                        :item="tag"
                                                        :size="'sm'"
                                                        data-testid="monitor-tag"
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                        <div :key="$root.userHeartbeatBar" class="ui-pgl__hb-col">
                                            <DailyBars
                                                v-if="!editMode && daily?.[monitor.element.id]"
                                                :days="daily[monitor.element.id]"
                                            />
                                            <HeartbeatBar v-else size="mid" :monitor-id="monitor.element.id" />
                                        </div>
                                    </div>
                                </div>
                            </template>
                        </Draggable>
                    </AppCard>
                </transition>
            </div>
        </template>
    </Draggable>
    <MonitorSettingDialog ref="monitorSettingDialog" />
</template>

<script>
import MonitorSettingDialog from "./MonitorSettingDialog.vue";
import Draggable from "vuedraggable";
import DailyBars from "./DailyBars.vue";
import HeartbeatBar from "./HeartbeatBar.vue";
import Uptime from "./Uptime.vue";
import Tag from "./Tag.vue";
import Status from "./Status.vue";

export default {
    components: {
        MonitorSettingDialog,
        Draggable,
        DailyBars,
        HeartbeatBar,
        Uptime,
        Tag,
        Status,
    },
    props: {
        /** Are we in edit mode? */
        editMode: {
            type: Boolean,
            required: true,
        },
        /** Should tags be shown? */
        showTags: {
            type: Boolean,
        },
        /** Should expiry be shown? */
        showCertificateExpiry: {
            type: Boolean,
        },
        /** Uptime per day keyed by monitor id. Null shows the recent checks instead. */
        daily: {
            type: Object,
            default: null,
        },
        /** Should only the last heartbeat be shown? */
        showOnlyLastHeartbeat: {
            type: Boolean,
        },
    },
    data() {
        return {};
    },
    computed: {
        showGroupDrag() {
            return this.$root.publicGroupList.length >= 2;
        },
    },
    methods: {
        /**
         * Toggle collapsed state for a group
         * @param {object} group Group to toggle
         * @returns {void}
         */
        toggleGroup(group) {
            if (!this.$router) {
                return;
            }

            const groupId = this.getGroupIdentifier(group);
            const collapsed = this.getCollapsedList();
            const index = collapsed.indexOf(groupId);

            if (index >= 0) {
                collapsed.splice(index, 1);
            } else {
                collapsed.push(groupId);
            }

            const query = { ...this.$route.query };
            if (collapsed.length > 0) {
                query.collapse = collapsed;
            } else {
                delete query.collapse;
            }

            this.$router.push({ query }).catch(() => {});
        },

        /**
         * Check if a group is collapsed
         * @param {object} group Group to check
         * @returns {boolean} Whether the group is collapsed
         */
        isGroupCollapsed(group) {
            return this.getCollapsedList().includes(this.getGroupIdentifier(group));
        },

        /**
         * Get list of collapsed group identifiers from the query param.
         * Vue Router normalises repeated params (?collapse=1&collapse=2) into an array.
         * @returns {string[]} Collapsed group identifiers
         */
        getCollapsedList() {
            const raw = this.$route.query.collapse;
            if (!raw) {
                return [];
            }
            // Normalise to array: a single query param is a string, repeated params are already an array
            return [].concat(raw);
        },

        /**
         * Remove the specified group
         * @param {number} index Index of group to remove
         * @returns {void}
         */
        removeGroup(index) {
            this.$root.publicGroupList.splice(index, 1);
        },

        /**
         * Remove a monitor from a group
         * @param {number} groupIndex Index of group to remove monitor from
         * @param {number} index Index of monitor to remove
         * @returns {void}
         */
        removeMonitor(groupIndex, index) {
            this.$root.publicGroupList[groupIndex].monitorList.splice(index, 1);
        },

        /**
         * Should a link to the monitor be shown?
         * Attempts to guess if a link should be shown based upon if
         * sendUrl is set and if the URL is default or not.
         * @param {object} monitor Monitor to check
         * @param {boolean} ignoreSendUrl Should the presence of the sendUrl
         * property be ignored. This will only work in edit mode.
         * @returns {boolean} Should the link be shown
         */
        showLink(monitor, ignoreSendUrl = false) {
            // We must check if there are any elements in monitorList to
            // prevent undefined errors if it hasn't been loaded yet
            if (this.$parent.editMode && ignoreSendUrl && Object.keys(this.$root.monitorList).length) {
                return (
                    this.$root.monitorList[monitor.element.id].type === "http" ||
                    this.$root.monitorList[monitor.element.id].type === "keyword" ||
                    this.$root.monitorList[monitor.element.id].type === "json-query"
                );
            }
            return monitor.element.sendUrl && monitor.element.url && monitor.element.url !== "https://";
        },

        /**
         * Returns formatted certificate expiry or Bad cert message
         * @param {object} monitor Monitor to show expiry for
         * @returns {string} Certificate expiry message
         */
        formattedCertExpiryMessage(monitor) {
            if (monitor?.element?.validCert && monitor?.element?.certExpiryDaysRemaining) {
                return this.$t("days", monitor.element.certExpiryDaysRemaining);
            } else if (monitor?.element?.validCert === false) {
                return this.$t("noOrBadCertificate");
            } else {
                return this.$t("unknownDays");
            }
        },

        /**
         * Returns the status of the last heartbeat
         * @param {number} monitorId Id of the monitor to get status for
         * @returns {number} Status of the last heartbeat
         */
        statusOfLastHeartbeat(monitorId) {
            let heartbeats = this.$root.heartbeatList[monitorId] ?? [];
            let lastHeartbeat = heartbeats[heartbeats.length - 1];
            return lastHeartbeat?.status;
        },

        /**
         * Returns certificate expiry color based on days remaining
         * @param {object} monitor Monitor to show expiry for
         * @returns {string} Color for certificate expiry
         */
        certExpiryColor(monitor) {
            if (monitor?.element?.validCert && monitor.element.certExpiryDaysRemaining > 7) {
                return "var(--color-up)";
            }
            return "var(--color-down)";
        },

        /**
         * Get unique identifier for a group
         * @param {object} group object
         * @returns {string} group identifier
         */
        getGroupIdentifier(group) {
            if (group.id !== undefined && group.id !== null) {
                return group.id.toString();
            }
            return `group${this.$root.publicGroupList.indexOf(group)}`;
        },
    },
};
</script>

<style scoped>
.ui-pgl__group {
    margin-bottom: 3rem;
}

.ui-pgl__group-title {
    display: flex;
    align-items: center;
}

.ui-pgl__group-title span {
    display: inline-block;
    min-width: 15px;
}

.ui-pgl__monitor-list {
    position: relative;
    margin-top: 1rem;
    min-height: 46px;
}

.ui-pgl__empty {
    position: absolute;
    width: 100%;
    top: 20px;
    left: 0;
    text-align: center;
    color: var(--text-tertiary);
}

.ui-pgl__item {
    padding: 13px 15px 10px;
}

.ui-pgl__item:not(:last-child) {
    border-bottom: 1px solid var(--border-subtle);
}

.ui-pgl__row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
}

.ui-pgl__info-col {
    flex: 1 1 60%;
    min-width: 0;
}

.ui-pgl__hb-col {
    flex: 1 1 40%;
    min-width: 0;
}

.ui-pgl__info {
    display: flex;
    align-items: center;
}

.ui-pgl__extra-info {
    display: flex;
    margin-bottom: 0.5rem;
}

.ui-pgl__extra-info > div > div:first-child {
    margin-left: 0 !important;
}

.ui-pgl__item-name {
    padding-left: 5px;
    padding-right: 5px;
    margin: 0;
    display: inline-block;
    color: var(--text-primary);
    text-decoration: none;
}

.ui-pgl__action {
    font-size: 0.875rem;
    margin-right: 0.75rem;
    cursor: pointer;
}

.ui-pgl__action--drag {
    color: var(--text-tertiary);
    cursor: grab;
}

.ui-pgl__action--remove {
    color: var(--color-down);
}

.ui-pgl__action--settings {
    margin-left: 0;
    color: var(--color-accent-400);
}

.ui-pgl__collapse-toggle {
    cursor: pointer;
    padding: 2px;
}

.ui-pgl__chevron {
    font-size: 0.8em;
    color: var(--text-tertiary);
    margin-right: 0.5rem;
    transition: transform 0.2s ease-in;
}

.ui-pgl__chevron--collapsed {
    transform: rotate(-90deg);
}

@media (max-width: 1200px) {
    .ui-pgl__info-col {
        flex-basis: 75%;
    }

    .ui-pgl__hb-col {
        flex-basis: 25%;
    }
}
</style>
