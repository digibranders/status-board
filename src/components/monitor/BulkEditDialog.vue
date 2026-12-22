<template>
    <AppDialog v-model="open" size="sm">
        <template #title>{{ $t("bulkEditTitle", { count: ids.length }) }}</template>
        <form id="bulk-edit-form" class="ui-bulk" @submit.prevent="save">
            <p class="ui-bulk__help">{{ $t("bulkEditHelp") }}</p>
            <AppInput v-model="interval" type="number" min="20" step="1" :label="$t('bulkEditInterval')" />
            <AppSelect v-model="severity" :label="$t('bulkEditSeverity')" :options="severities" />
            <AppSelect v-model="group" :label="$t('Group')" :options="groups" />
            <AppCheckbox v-model="setChannels">{{ $t("bulkEditChannels") }}</AppCheckbox>
            <fieldset v-if="setChannels" class="ui-bulk__channels">
                <legend class="ui-bulk__legend">{{ $t("Notifications") }}</legend>
                <AppCheckbox
                    v-for="channel in $root.notificationList"
                    :key="channel.id"
                    :model-value="channels.includes(channel.name)"
                    @update:model-value="toggle(channel.name, $event)"
                >
                    {{ channel.name }}
                </AppCheckbox>
            </fieldset>
            <p v-if="error" class="ui-bulk__error" role="alert">{{ error }}</p>
        </form>
        <template #footer>
            <AppButton type="submit" form="bulk-edit-form" variant="primary" :loading="saving" :disabled="!hasChanges">
                {{ $t("Save") }}
            </AppButton>
        </template>
    </AppDialog>
</template>

<script>
const KEEP = "keep";
const NONE = "none";

export default {
    emits: ["saved"],
    data() {
        return {
            open: false,
            ids: [],
            interval: "",
            severity: KEEP,
            group: KEEP,
            setChannels: false,
            channels: [],
            saving: false,
            error: "",
        };
    },
    computed: {
        severities() {
            return [
                { value: KEEP, label: this.$t("bulkEditKeep") },
                { value: "critical", label: this.$t("severityCritical") },
                { value: "normal", label: this.$t("severityNormal") },
                { value: "low", label: this.$t("severityLow") },
            ];
        },
        groups() {
            const names = Object.values(this.$root.monitorList)
                .filter((monitor) => monitor.type === "group")
                .map((monitor) => ({ value: `name:${monitor.name}`, label: monitor.name }));
            return [
                { value: KEEP, label: this.$t("bulkEditKeep") },
                { value: NONE, label: this.$t("bulkEditNoGroup") },
                ...names,
            ];
        },
        changes() {
            return {
                ...(this.interval ? { interval: Number(this.interval) } : {}),
                ...(this.severity === KEEP ? {} : { severity: this.severity }),
                ...(this.group === KEEP ? {} : { group: this.group === NONE ? null : this.group.slice(5) }),
                ...(this.setChannels ? { channels: this.channels } : {}),
            };
        },
        hasChanges() {
            return Object.keys(this.changes).length > 0;
        },
    },
    methods: {
        /**
         * @param {number[]} ids Monitors to change
         * @returns {void}
         */
        show(ids) {
            Object.assign(this.$data, this.$options.data(), { ids, open: true });
        },
        toggle(name, on) {
            this.channels = on ? [...this.channels, name] : this.channels.filter((other) => other !== name);
        },
        save() {
            this.saving = true;
            this.error = "";
            this.$root.getSocket().emit("bulkEditMonitors", this.ids, this.changes, (res) => {
                this.saving = false;
                if (!res.ok) {
                    this.error = res.msg;
                    return;
                }
                this.open = false;
                this.$root.toastSuccess(this.$t("bulkEditSaved", { count: res.count }));
                this.$emit("saved");
            });
        },
    },
};
</script>

<style scoped>
.ui-bulk {
    display: grid;
    gap: var(--space-4);
}

.ui-bulk__help,
.ui-bulk__error {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
}

.ui-bulk__error {
    color: var(--text-primary);
}

.ui-bulk__channels {
    display: grid;
    gap: var(--space-2);
}

.ui-bulk__legend {
    margin: 0;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}
</style>
