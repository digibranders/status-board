<template>
    <div class="ui-escalation">
        <section>
            <h3 class="ui-escalation__title">{{ $t("Alert rules") }}</h3>
            <p class="ui-escalation__help">{{ $t("alertRulesHelp") }}</p>
            <AppCard v-if="settingsPage.settingsLoaded">
                <AppInput
                    v-model="settings.alertGroupWait"
                    type="number"
                    min="0"
                    max="300"
                    step="1"
                    placeholder="30"
                    :label="$t('alertGroupWait')"
                    :help="$t('alertGroupWaitHelp')"
                />
                <AppSwitch v-model="settings.alertConfirmation" class="ui-escalation__switch">
                    {{ $t("alertConfirmation") }}
                </AppSwitch>
                <p class="ui-escalation__help">{{ $t("alertConfirmationHelp") }}</p>
                <AppButton variant="primary" @click="settingsPage.saveSettings()">{{ $t("Save") }}</AppButton>
            </AppCard>
        </section>

        <OnCall />

        <section>
            <div class="ui-escalation__head">
                <h3 class="ui-escalation__title">{{ $t("Escalation policies") }}</h3>
                <AppButton v-if="$root.notificationList.length > 0" size="sm" @click="edit(null)">
                    <template #icon><font-awesome-icon icon="plus" /></template>
                    {{ $t("Add policy") }}
                </AppButton>
            </div>
            <p class="ui-escalation__help">{{ $t("escalationHelp") }}</p>
            <Skeleton v-if="policies === null" height="5rem" />
            <EmptyState
                v-else-if="policies.length === 0"
                icon="bell"
                :title="$t('No escalation policies')"
                :description="$root.notificationList.length > 0 ? $t('escalationEmpty') : $t('escalationNeedsChannel')"
            />
            <AppCard v-for="policy in policies" v-else :key="policy.id" class="ui-escalation__policy">
                <div class="ui-escalation__head">
                    <strong>{{ policy.name }}</strong>
                    <span class="ui-escalation__buttons">
                        <AppButton size="sm" variant="secondary" @click="edit(policy)">{{ $t("Edit") }}</AppButton>
                        <AppButton size="sm" variant="danger" @click="askRemove(policy)">{{ $t("Delete") }}</AppButton>
                    </span>
                </div>
                <ol>
                    <li v-for="(step, index) in policy.steps" :key="index">
                        {{ step.afterMinutes === 0 ? $t("Right away") : $t("afterMinutes", { minutes: step.afterMinutes }) }}:
                        {{ channelNames(step.notificationIds) }}
                    </li>
                </ol>
                <p class="ui-escalation__help">
                    {{ $t("escalationUsedBy", { count: policy.monitors }) }}
                    <template v-if="policy.repeatMinutes">{{ $t("escalationRepeats", { minutes: policy.repeatMinutes }) }}</template>
                    <template v-if="policy.quietFrom">
                        {{ $t("escalationQuiet", { from: policy.quietFrom, to: policy.quietTo }) }}
                    </template>
                </p>
            </AppCard>
        </section>

        <AppDialog v-model="open" size="lg">
            <template #title>{{ draft.id ? $t("Edit policy") : $t("Add policy") }}</template>
            <form id="escalation-form" class="ui-escalation__form" @submit.prevent="save">
                <AppInput v-model="draft.name" :label="$t('Name')" required maxlength="100" />
                <fieldset v-for="(step, index) in draft.steps" :key="index" class="ui-escalation__step">
                    <legend>{{ $t("escalationStep", { number: index + 1 }) }}</legend>
                    <AppInput
                        v-model="step.afterMinutes"
                        type="number"
                        min="0"
                        max="1440"
                        step="1"
                        required
                        :label="$t('escalationAfter')"
                    />
                    <AppCheckbox
                        v-for="channel in $root.notificationList"
                        :key="channel.id"
                        :model-value="step.notificationIds.includes(channel.id)"
                        @update:model-value="toggle(step, channel.id, $event)"
                    >
                        {{ channel.name }}
                    </AppCheckbox>
                    <AppButton
                        v-if="draft.steps.length > 1"
                        size="sm"
                        variant="secondary"
                        @click="draft.steps.splice(index, 1)"
                    >
                        {{ $t("Remove step") }}
                    </AppButton>
                </fieldset>
                <AppButton v-if="draft.steps.length < 10" size="sm" variant="secondary" @click="addStep">
                    {{ $t("Add step") }}
                </AppButton>
                <AppInput
                    v-model="draft.repeatMinutes"
                    type="number"
                    min="0"
                    max="1440"
                    step="1"
                    :label="$t('escalationRepeat')"
                    :help="$t('escalationRepeatHelp')"
                />
                <div class="ui-escalation__quiet">
                    <AppInput v-model="draft.quietFrom" type="time" :label="$t('Quiet from')" />
                    <AppInput v-model="draft.quietTo" type="time" :label="$t('Quiet until')" />
                </div>
                <p class="ui-escalation__help">{{ $t("escalationQuietHelp") }}</p>
                <p v-if="error" class="ui-escalation__error" role="alert">{{ error }}</p>
            </form>
            <template #footer>
                <AppButton variant="secondary" @click="open = false">{{ $t("Cancel") }}</AppButton>
                <AppButton type="submit" form="escalation-form" :loading="saving">{{ $t("Save") }}</AppButton>
            </template>
        </AppDialog>

        <Confirm ref="confirmRemove" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="remove">
            {{ $t("deleteEscalationMsg", { count: removing?.monitors ?? 0 }) }}
        </Confirm>
    </div>
</template>

<script>
import Confirm from "../Confirm.vue";
import OnCall from "./OnCall.vue";

export default {
    components: { Confirm, OnCall },
    inject: ["settingsPage"],
    data() {
        return {
            policies: null,
            open: false,
            saving: false,
            error: "",
            removing: null,
            draft: { steps: [] },
        };
    },
    computed: {
        settings() {
            return this.settingsPage.settings;
        },
    },
    mounted() {
        this.load();
    },
    methods: {
        load() {
            this.$root.getSocket().emit("getEscalationPolicies", (res) => {
                this.policies = res.ok ? res.policies : [];
                if (!res.ok) {
                    this.$root.toastError(res.msg);
                }
            });
        },
        channelNames(ids) {
            const names = this.$root.notificationList.filter((item) => ids.includes(item.id)).map((item) => item.name);
            return names.join(", ") || this.$t("escalationChannelGone");
        },
        edit(policy) {
            this.error = "";
            this.draft = policy
                ? JSON.parse(JSON.stringify(policy))
                : {
                      name: "",
                      steps: [{ afterMinutes: 0, notificationIds: [] }],
                      repeatMinutes: 0,
                      quietFrom: "",
                      quietTo: "",
                  };
            this.open = true;
        },
        addStep() {
            const last = Number(this.draft.steps.at(-1).afterMinutes) || 0;
            this.draft.steps.push({ afterMinutes: last + 5, notificationIds: [] });
        },
        toggle(step, id, on) {
            step.notificationIds = on ? [...step.notificationIds, id] : step.notificationIds.filter((item) => item !== id);
        },
        save() {
            this.saving = true;
            this.$root.getSocket().emit("saveEscalationPolicy", this.draft, (res) => {
                this.saving = false;
                if (res.ok) {
                    this.open = false;
                    this.load();
                } else {
                    this.error = res.msg;
                }
            });
        },
        askRemove(policy) {
            this.removing = policy;
            this.$refs.confirmRemove.show();
        },
        remove() {
            this.$root.getSocket().emit("deleteEscalationPolicy", this.removing.id, (res) => {
                if (!res.ok) {
                    this.$root.toastError(res.msg);
                }
                this.load();
            });
        },
    },
};
</script>

<style scoped>
.ui-escalation {
    display: grid;
    gap: var(--space-6);
}

.ui-escalation__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-escalation__buttons {
    display: flex;
    gap: var(--space-2);
}

.ui-escalation__title {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-escalation__help {
    max-width: 65ch;
    margin: var(--space-1) 0 var(--space-3);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-escalation__switch {
    margin-top: var(--space-4);
}

.ui-escalation__policy {
    margin-bottom: var(--space-3);
}

.ui-escalation__policy ol {
    margin: var(--space-3) 0;
    padding-left: 1.25rem;
    font-size: var(--text-size-body-sm);
}

.ui-escalation__form,
.ui-escalation__step {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
}

.ui-escalation__form > :deep(.ui-field) {
    width: 100%;
}

.ui-escalation__step {
    width: 100%;
    margin: 0;
    padding: var(--space-3);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-control);
}

.ui-escalation__step legend {
    float: none;
    width: auto;
    margin: 0;
    padding: 0 var(--space-2);
    font-size: var(--text-size-body-sm);
    font-weight: 500;
}

.ui-escalation__quiet {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
    width: 100%;
}

.ui-escalation__error {
    margin: 0;
    color: var(--color-down);
}
</style>
