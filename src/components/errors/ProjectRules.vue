<template>
    <section class="ui-rules">
        <h2>{{ $t("Alert rules") }}</h2>
        <p>{{ $t("errorRulesHelp") }}</p>

        <ul v-if="rules.length > 0">
            <li v-for="rule in rules" :key="rule.id">
                <span>
                    <strong>{{ rule.name }}</strong>
                    <small>{{ summary(rule) }}</small>
                </span>
                <AppButton size="sm" variant="secondary" @click="edit(rule)">{{ $t("Edit") }}</AppButton>
                <AppButton size="sm" variant="ghost" @click="remove(rule)">{{ $t("Delete") }}</AppButton>
            </li>
        </ul>
        <div>
            <AppButton size="sm" variant="secondary" @click="edit(null)">
                <template #icon><font-awesome-icon icon="plus" /></template>
                {{ $t("Add rule") }}
            </AppButton>
        </div>

        <AppDialog v-model="open">
            <template #title>{{ form.id ? $t("Edit rule") : $t("Add rule") }}</template>
            <form id="error-rule" class="ui-rules__form" @submit.prevent="save">
                <AppInput v-model="form.name" type="text" :label="$t('Rule name')" maxlength="100" required />
                <fieldset>
                    <legend>{{ $t("When an error is") }}</legend>
                    <AppCheckbox
                        v-for="trigger in triggers"
                        :key="trigger"
                        :model-value="form.triggers.includes(trigger)"
                        @update:model-value="toggle('triggers', trigger, $event)"
                    >
                        {{ $t(`errorTrigger_${trigger}`) }}
                    </AppCheckbox>
                </fieldset>
                <fieldset>
                    <legend>{{ $t("Only these levels") }}</legend>
                    <AppCheckbox
                        v-for="level in levels"
                        :key="level"
                        :model-value="form.levels.includes(level)"
                        @update:model-value="toggle('levels', level, $event)"
                    >
                        {{ level }}
                    </AppCheckbox>
                </fieldset>
                <AppInput
                    v-model="form.environment"
                    type="text"
                    :label="$t('Only this environment')"
                    :help="$t('Leave empty for all')"
                />
                <AppInput
                    v-model="form.text"
                    type="text"
                    :label="$t('Only if it contains')"
                    :help="$t('Leave empty for all')"
                />
                <AppSelect v-model="form.action" :label="$t('Then')" :options="actionOptions" />
                <fieldset v-if="form.action === 'notify'">
                    <legend>{{ $t("Notify via") }}</legend>
                    <AppCheckbox
                        v-for="channel in $root.notificationList"
                        :key="channel.id"
                        :model-value="form.notificationIds.includes(channel.id)"
                        @update:model-value="toggle('notificationIds', channel.id, $event)"
                    >
                        {{ channel.name }}
                    </AppCheckbox>
                </fieldset>
            </form>
            <template #footer>
                <AppButton variant="primary" type="submit" form="error-rule">{{ $t("Save") }}</AppButton>
            </template>
        </AppDialog>
    </section>
</template>

<script>
import errors from "../../mixins/errors";

const EMPTY = {
    name: "",
    triggers: ["new"],
    levels: [],
    environment: "",
    text: "",
    action: "notify",
    notificationIds: [],
};

export default {
    mixins: [errors],
    props: {
        projectId: {
            type: Number,
            required: true,
        },
    },
    data() {
        return {
            rules: [],
            open: false,
            form: { ...EMPTY },
            triggers: ["new", "regressed", "escalating"],
            levels: ["fatal", "error", "warning", "info"],
        };
    },
    computed: {
        actionOptions() {
            return ["notify", "ignore"].map((value) => ({ value, label: this.$t(`errorAction_${value}`) }));
        },
    },
    mounted() {
        this.load();
    },
    methods: {
        load() {
            this.callErrors("getErrorRules", this.projectId).then((res) => (this.rules = res.rules));
        },
        edit(rule) {
            this.form = { ...EMPTY, ...rule };
            this.open = true;
        },
        toggle(field, value, on) {
            const rest = this.form[field].filter((item) => item !== value);
            this.form[field] = on ? [...rest, value] : rest;
        },
        save() {
            this.callErrors("saveErrorRule", this.projectId, this.form).then(() => {
                this.open = false;
                this.load();
            });
        },
        remove(rule) {
            this.callErrors("deleteErrorRule", this.projectId, rule.id).then(this.load);
        },
        summary(rule) {
            return this.$t("errorRuleSummary", {
                triggers: rule.triggers.map((trigger) => this.$t(`errorTrigger_${trigger}`)).join(", "),
                action: this.$t(`errorAction_${rule.action}`),
            });
        },
    },
};
</script>

<style scoped>
.ui-rules p {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-rules ul {
    display: grid;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-rules li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}

.ui-rules li span {
    display: grid;
    margin-right: auto;
}

.ui-rules li small {
    color: var(--text-secondary);
}

.ui-rules__form {
    display: grid;
    gap: var(--space-4);
}

.ui-rules__form fieldset {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    border: 0;
}

.ui-rules__form legend {
    float: none;
    margin-bottom: var(--space-2);
    font-size: var(--text-size-body-sm);
    font-weight: 500;
}
</style>
