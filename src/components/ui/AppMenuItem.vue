<template>
    <DropdownMenuItem class="ui-menu-item" :class="{ 'ui-menu-item--danger': danger }" :disabled="disabled" @select="$emit('select', $event)">
        <font-awesome-icon v-if="icon" :icon="icon" class="ui-menu-item__icon" />
        <span class="ui-menu-item__label"><slot /></span>
    </DropdownMenuItem>
</template>

<script>
import { DropdownMenuItem } from "reka-ui";

export default {
    name: "AppMenuItem",
    components: { DropdownMenuItem },
    props: {
        icon: String,
        danger: Boolean,
        disabled: Boolean,
    },
    emits: [ "select" ],
};
</script>

<style>
.ui-menu-item {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    padding: 0.5rem 0.625rem;
    font-size: 0.875rem;
    color: var(--text-primary);
    border-radius: calc(var(--radius-control) - 2px);
    cursor: pointer;
    outline: none;
}

.ui-menu-item[data-highlighted] {
    background-color: var(--surface-hover);
}

.ui-menu-item[data-disabled] {
    opacity: 0.4;
    cursor: not-allowed;
}

.ui-menu-item--danger {
    color: var(--color-down);
}

.ui-menu-item__icon {
    width: 0.875rem;
    color: var(--text-tertiary);
}

.ui-menu-item--danger .ui-menu-item__icon {
    color: var(--color-down);
}
</style>
