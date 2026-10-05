<template>
    <div class="ui-tile" :class="tone ? `ui-tile--${tone}` : ''">
        <span class="ui-tile__label">{{ label }}</span>
        <span class="ui-tile__value ui-tabular">
            <slot>{{ value }}</slot>
        </span>
        <span v-if="hint || $slots.hint" class="ui-tile__hint">
            <slot name="hint">{{ hint }}</slot>
        </span>
    </div>
</template>

<script>
export default {
    name: "StatTile",
    props: {
        label: {
            type: String,
            required: true,
        },
        value: {
            type: [String, Number],
            default: "",
        },
        hint: {
            type: String,
            default: "",
        },
        /** Colors the value: up | down | pending | maintenance. Leave empty for neutral. */
        tone: {
            type: String,
            default: "",
        },
    },
};
</script>

<style scoped>
.ui-tile {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
    padding: var(--space-4) 1.125rem;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
}

.ui-tile__label {
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-tile__value {
    font-size: var(--text-size-stat);
    font-weight: 600;
    line-height: 1.2;
    letter-spacing: -0.01em;
    color: var(--text-primary);
    overflow-wrap: anywhere;
}

.ui-tile__hint {
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-tile--up .ui-tile__value {
    color: var(--color-up);
}

.ui-tile--down .ui-tile__value {
    color: var(--color-down);
}

.ui-tile--pending .ui-tile__value {
    color: var(--color-pending);
}

.ui-tile--maintenance .ui-tile__value {
    color: var(--color-maintenance);
}
</style>
