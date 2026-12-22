<template>
    <fieldset class="ui-steps">
        <legend class="ui-steps__legend">{{ $t("browserSteps") }}</legend>
        <p class="ui-steps__help">{{ $t("browserStepsHelp") }}</p>
        <ol v-if="steps.length > 0" class="ui-steps__list">
            <li v-for="(step, index) in steps" :key="index" class="ui-steps__item">
                <AppSelect
                    :model-value="step.action"
                    :label="$t('browserStepAction')"
                    :options="actions"
                    @update:model-value="change(index, { action: $event, target: '', value: '' })"
                />
                <AppInput
                    :model-value="step.target"
                    :type="step.action === 'open' ? 'url' : 'text'"
                    :label="$t(`browserStepTarget_${step.action}`)"
                    required
                    @update:model-value="change(index, { target: $event })"
                />
                <AppInput
                    v-if="step.action === 'fill'"
                    :model-value="step.value"
                    type="password"
                    autocomplete="off"
                    :label="$t('browserStepValue')"
                    @update:model-value="change(index, { value: $event })"
                />
                <div class="ui-steps__buttons">
                    <AppButton
                        variant="ghost"
                        icon-only
                        :disabled="index === 0"
                        :aria-label="$t('browserStepUp', { number: index + 1 })"
                        @click="moveUp(index)"
                    >
                        <template #icon><font-awesome-icon icon="chevron-up" /></template>
                    </AppButton>
                    <AppButton
                        variant="ghost"
                        icon-only
                        :aria-label="$t('browserStepRemove', { number: index + 1 })"
                        @click="$emit('update:modelValue', steps.filter((_, i) => i !== index))"
                    >
                        <template #icon><font-awesome-icon icon="trash" /></template>
                    </AppButton>
                </div>
            </li>
        </ol>
        <AppButton variant="secondary" :disabled="steps.length >= 30" @click="add">
            {{ $t("browserStepAdd") }}
        </AppButton>
    </fieldset>
</template>

<script>
export default {
    props: {
        /** Steps, see server/monitors/options.js */
        modelValue: { type: Array, default: () => [] },
    },
    emits: ["update:modelValue"],
    computed: {
        steps() {
            return this.modelValue;
        },
        actions() {
            return ["open", "fill", "click", "expect"].map((value) => ({
                value,
                label: this.$t(`browserStep_${value}`),
            }));
        },
    },
    methods: {
        add() {
            this.$emit("update:modelValue", [...this.steps, { action: "click", target: "", value: "" }]);
        },
        change(index, fields) {
            this.$emit(
                "update:modelValue",
                this.steps.map((step, i) => (i === index ? { ...step, ...fields } : step))
            );
        },
        moveUp(index) {
            const steps = [...this.steps];
            [steps[index - 1], steps[index]] = [steps[index], steps[index - 1]];
            this.$emit("update:modelValue", steps);
        },
    },
};
</script>

<style scoped>
.ui-steps {
    margin-block: var(--space-4);
    min-width: 0;
}

.ui-steps__legend {
    margin: 0;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-steps__help {
    margin: 0 0 var(--space-3);
    max-width: 65ch;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-steps__list {
    display: grid;
    gap: var(--space-4);
    margin: 0 0 var(--space-4);
    padding-left: var(--space-5);
}

.ui-steps__item::marker {
    font-size: 0.8125rem;
    color: var(--text-secondary);
}

.ui-steps__item {
    display: list-item;
    padding-left: var(--space-2);
}

.ui-steps__item > * {
    margin-bottom: var(--space-2);
}

.ui-steps__buttons {
    display: flex;
    gap: var(--space-1);
}
</style>
