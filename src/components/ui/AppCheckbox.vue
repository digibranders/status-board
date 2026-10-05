<template>
    <label class="ui-checkbox-row" v-bind="rootAttrs">
        <CheckboxRoot
            v-bind="controlAttrs"
            class="ui-checkbox"
            :model-value="modelValue"
            :disabled="disabled"
            @update:model-value="$emit('update:modelValue', $event)"
        >
            <CheckboxIndicator class="ui-checkbox__indicator">
                <font-awesome-icon icon="check" />
            </CheckboxIndicator>
        </CheckboxRoot>
        <span v-if="$slots.default" class="ui-checkbox__label"><slot /></span>
    </label>
</template>

<script>
import forwardAttrs from "./forward-attrs";
import { CheckboxRoot, CheckboxIndicator } from "reka-ui";

export default {
    name: "AppCheckbox",
    components: { CheckboxRoot, CheckboxIndicator },
    mixins: [ forwardAttrs ],
    props: {
        modelValue: Boolean,
        disabled: Boolean,
    },
    emits: [ "update:modelValue" ],
};
</script>

<style scoped>
.ui-checkbox-row {
    display: inline-flex;
    align-items: center;
    gap: 0.625rem;
    cursor: pointer;
}

.ui-checkbox {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.125rem;
    height: 1.125rem;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-strong);
    border-radius: 0.3125rem;
    flex-shrink: 0;
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1), border-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-checkbox[data-state="checked"] {
    background-color: var(--color-accent-500);
    border-color: var(--color-accent-500);
}

.ui-checkbox[data-disabled] {
    opacity: 0.5;
    cursor: not-allowed;
}

.ui-checkbox__indicator {
    display: flex;
    color: white;
    font-size: 0.625rem;
}

.ui-checkbox__label {
    font-size: 0.875rem;
    color: var(--text-primary);
}
</style>
