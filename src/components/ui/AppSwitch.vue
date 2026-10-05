<template>
    <label class="ui-switch-row" v-bind="rootAttrs">
        <SwitchRoot
            v-bind="controlAttrs"
            class="ui-switch"
            :model-value="modelValue"
            :disabled="disabled"
            @update:model-value="$emit('update:modelValue', $event)"
        >
            <SwitchThumb class="ui-switch__thumb" />
        </SwitchRoot>
        <span v-if="$slots.default" class="ui-switch__label"><slot /></span>
    </label>
</template>

<script>
import forwardAttrs from "./forward-attrs";
import { SwitchRoot, SwitchThumb } from "reka-ui";

export default {
    name: "AppSwitch",
    components: { SwitchRoot, SwitchThumb },
    mixins: [ forwardAttrs ],
    props: {
        modelValue: Boolean,
        disabled: Boolean,
    },
    emits: [ "update:modelValue" ],
};
</script>

<style scoped>
.ui-switch-row {
    display: inline-flex;
    align-items: center;
    gap: 0.625rem;
    cursor: pointer;
}

.ui-switch {
    position: relative;
    width: 2.25rem;
    height: 1.25rem;
    background-color: var(--border-strong);
    border-radius: var(--radius-pill);
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
    flex-shrink: 0;
}

.ui-switch[data-state="checked"] {
    background-color: var(--color-accent-500);
}

.ui-switch[data-disabled] {
    opacity: 0.5;
    cursor: not-allowed;
}

.ui-switch__thumb {
    display: block;
    width: 1rem;
    height: 1rem;
    margin: 0.125rem;
    background-color: white;
    border-radius: 999px;
    transition: transform 150ms cubic-bezier(0.16, 1, 0.3, 1);
    transform: translateX(0);
}

.ui-switch__thumb[data-state="checked"] {
    transform: translateX(1rem);
}

.ui-switch__label {
    font-size: 0.875rem;
    color: var(--text-primary);
}
</style>
