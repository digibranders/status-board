<template>
    <div class="ui-pfields">
        <AppInput v-model="fields.name" type="text" :label="$t('Project name')" :help="$t('errorSlugHelp')" required />
        <AppInput
            v-model="fields.githubRepo"
            type="text"
            :label="$t('errorGithubRepo')"
            placeholder="owner/repo"
            :help="$t('errorGithubRepoHelp')"
        />
        <AppSelect v-model="fields.monitorId" :label="$t('Linked monitor')" :options="monitorOptions" />

        <fieldset>
            <legend>{{ $t("Alert me") }}</legend>
            <label class="ui-pfields__choice">
                <input v-model="fields.alertMode" type="radio" value="new" />
                <span>
                    <strong>{{ $t("errorAlertNew") }}</strong>
                    <small>{{ $t("errorAlertNewHelp") }}</small>
                </span>
            </label>
            <label class="ui-pfields__choice">
                <input v-model="fields.alertMode" type="radio" value="off" />
                <span>
                    <strong>{{ $t("errorAlertOff") }}</strong>
                    <small>{{ $t("errorAlertOffHelp") }}</small>
                </span>
            </label>
        </fieldset>

        <fieldset v-if="fields.alertMode === 'new'">
            <legend>{{ $t("Notify via") }}</legend>
            <AppCheckbox
                v-for="channel in $root.notificationList"
                :key="channel.id"
                :model-value="fields.notificationIds.includes(channel.id)"
                @update:model-value="toggleChannel(channel.id, $event)"
            >
                {{ channel.name }}
            </AppCheckbox>
            <p v-if="fields.notificationIds.length === 0" class="ui-pfields__none" role="alert">
                {{ $t("errorNothingSent") }}
            </p>
            <div>
                <AppButton size="sm" variant="secondary" type="button" @click="$refs.channel.show()">
                    <template #icon><font-awesome-icon icon="plus" /></template>
                    {{ $t("Add a channel") }}
                </AppButton>
            </div>
        </fieldset>

        <NotificationDialog ref="channel" @added="addChannel" />
    </div>
</template>

<script>
import NotificationDialog from "../NotificationDialog.vue";

export default {
    components: { NotificationDialog },
    props: {
        /** name, githubRepo, monitorId, alertMode and notificationIds, edited in place */
        form: {
            type: Object,
            required: true,
        },
    },
    computed: {
        /** @returns {object} The form itself: the parent owns the object and these inputs fill it in */
        fields() {
            return this.form;
        },
        monitorOptions() {
            return [
                { value: 0, label: this.$t("None") },
                ...Object.values(this.$root.monitorList).map((monitor) => ({
                    value: monitor.id,
                    label: monitor.pathName,
                })),
            ];
        },
    },
    methods: {
        toggleChannel(id, on) {
            this.fields.notificationIds = on
                ? [...this.fields.notificationIds, id]
                : this.fields.notificationIds.filter((existing) => existing !== id);
        },
        addChannel(id) {
            if (!this.fields.notificationIds.includes(id)) {
                this.fields.notificationIds.push(id);
            }
        },
    },
};
</script>

<style scoped>
.ui-pfields {
    display: grid;
    gap: var(--space-5);
}

.ui-pfields fieldset {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: 0;
}

.ui-pfields legend {
    float: none;
    margin-bottom: var(--space-2);
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-primary);
}

.ui-pfields__choice {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    padding: 0.75rem;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    cursor: pointer;
}

.ui-pfields__choice input[type="radio"] {
    width: 1rem;
    height: 1rem;
    margin-top: 0.2rem;
    flex-shrink: 0;
    accent-color: var(--color-accent-500);
    cursor: pointer;
}

.ui-pfields__choice:has(input:checked) {
    border-color: var(--color-accent-500);
    background-color: color-mix(in srgb, var(--color-accent-500) 10%, transparent);
}

.ui-pfields__choice span {
    display: grid;
}

.ui-pfields__choice small {
    color: var(--text-secondary);
}

.ui-pfields__none {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--color-pending);
}
</style>
