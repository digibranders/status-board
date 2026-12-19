<template>
    <AppPopover v-model:open="open" align="start" @update:open="onOpenChange">
        <template #trigger>
            <button type="button" class="ui-filter-trigger" :class="{ 'ui-filter-trigger--active': filterActive }">
                <span class="ui-filter-trigger__label">
                    <slot name="status" />
                </span>
                <font-awesome-icon icon="angle-down" class="ui-filter-trigger__chevron" />
            </button>
        </template>
        <ul class="ui-filter-menu">
            <slot name="dropdown" />
        </ul>
    </AppPopover>
</template>

<script>
export default {
    props: {
        filterActive: {
            type: Boolean,
            required: true,
        },
    },
    emits: [ "openMenu" ],
    data() {
        return {
            open: false,
        };
    },
    methods: {
        onOpenChange(isOpen) {
            if (isOpen) {
                this.$emit("openMenu");
            }
        },
    },
};
</script>

<style scoped>
.ui-filter-trigger {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.4375rem 0.5625rem;
    background-color: var(--surface-base);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    color: var(--text-secondary);
    font-size: 0.8125rem;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
}

.ui-filter-trigger:hover {
    border-color: var(--border-strong);
    color: var(--text-primary);
}

.ui-filter-trigger--active {
    border-color: var(--color-accent-500);
    color: var(--color-accent-400);
    background-color: color-mix(in srgb, var(--color-accent-500) 10%, transparent);
}

.ui-filter-trigger__chevron {
    font-size: 0.625rem;
    color: var(--text-tertiary);
}

.ui-filter-menu {
    list-style: none;
    margin: 0;
    padding: 0;
    min-width: 14rem;
}

.ui-filter-menu :deep(.dropdown-item) {
    cursor: pointer;
    padding: 0.5rem 0.625rem;
    border-radius: calc(var(--radius-control) - 2px);
    font-size: 0.8125rem;
    color: var(--text-primary);
}

.ui-filter-menu :deep(.dropdown-item:hover),
.ui-filter-menu :deep(.dropdown-item:focus) {
    background-color: var(--surface-hover);
    outline: none;
}

.ui-filter-menu :deep(.dropdown-item.disabled) {
    color: var(--text-tertiary);
    cursor: default;
}

.ui-filter-menu :deep(.dropdown-divider) {
    margin: 0.375rem 0;
    border-top: 1px solid var(--border-subtle);
}
</style>
