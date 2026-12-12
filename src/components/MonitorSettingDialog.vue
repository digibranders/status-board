<template>
    <AppDialog v-model="isOpen" size="sm">
        <template #title>
            {{ $t("Monitor Setting", [monitor.name]) }}
        </template>

        <div class="ui-monitor-setting__body">
            <div class="ui-monitor-setting__field">
                <AppCheckbox
                    v-model="monitor.isClickAble"
                    data-testid="show-clickable-link"
                    @click="toggleLink(monitor.group_index, monitor.monitor_index)"
                >
                    {{ $t("Show Clickable Link") }}
                </AppCheckbox>
                <div class="ui-monitor-setting__help">
                    {{ $t("Show Clickable Link Description") }}
                </div>
            </div>

            <!-- Custom URL -->
            <div v-if="monitor.isClickAble" class="ui-monitor-setting__field">
                <AppInput
                    :model-value="monitor.url"
                    type="url"
                    :label="$t('Custom URL')"
                    data-testid="custom-url-input"
                    @update:model-value="(value) => changeUrl(monitor.group_index, monitor.monitor_index, value)"
                />

                <div class="ui-monitor-setting__help">
                    {{ $t("customUrlDescription") }}
                </div>
            </div>

            <AppButton variant="primary" @click="$refs.badgeLinkGeneratorDialog.show(monitor.id, monitor.name)">
                <template #icon>
                    <font-awesome-icon icon="certificate" />
                </template>
                {{ $t("Open Badge Link Generator") }}
            </AppButton>
        </div>

        <template #footer>
            <AppButton variant="secondary" data-testid="monitor-settings-close" @click="isOpen = false">
                {{ $t("Close") }}
            </AppButton>
        </template>
    </AppDialog>
    <BadgeLinkGeneratorDialog ref="badgeLinkGeneratorDialog" />
</template>

<script lang="ts">
import BadgeLinkGeneratorDialog from "./BadgeLinkGeneratorDialog.vue";

export default {
    components: {
        BadgeLinkGeneratorDialog,
    },
    props: {},
    emits: [],
    data() {
        return {
            isOpen: false,
            monitor: {
                id: null,
                name: null,
            },
        };
    },

    computed: {},

    methods: {
        /**
         * Setting monitor
         * @param {object} group Data of monitor
         * @param {object} monitor Data of monitor
         * @returns {void}
         */
        show(group, monitor) {
            this.monitor = {
                id: monitor.element.id,
                name: monitor.element.name,
                monitor_index: monitor.index,
                group_index: group.index,
                isClickAble: this.showLink(monitor),
                url: monitor.element.url,
            };

            this.isOpen = true;
        },

        /**
         * Toggle the value of sendUrl
         * @param {number} groupIndex Index of group monitor is member of
         * @param {number} index Index of monitor within group
         * @returns {void}
         */
        toggleLink(groupIndex, index) {
            this.$root.publicGroupList[groupIndex].monitorList[index].sendUrl =
                !this.$root.publicGroupList[groupIndex].monitorList[index].sendUrl;
        },

        /**
         * Should a link to the monitor be shown?
         * Attempts to guess if a link should be shown based upon if
         * sendUrl is set and if the URL is default or not.
         * @param {object} monitor Monitor to check
         * @param {boolean} ignoreSendUrl Should the presence of the sendUrl
         * property be ignored. This will only work in edit mode.
         * @returns {boolean} Should the link be shown?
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
            return (
                monitor.element.sendUrl && monitor.element.url && monitor.element.url !== "https://" && !this.editMode
            );
        },

        /**
         * Toggle the value of sendUrl
         * @param {number} groupIndex Index of group monitor is member of
         * @param {number} index Index of monitor within group
         * @param {string} value The new value of the url
         * @returns {void}
         */
        changeUrl(groupIndex, index, value) {
            this.$root.publicGroupList[groupIndex].monitorList[index].url = value;
        },
    },
};
</script>

<style scoped>
.ui-monitor-setting__body {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.ui-monitor-setting__field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
}

.ui-monitor-setting__help {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
