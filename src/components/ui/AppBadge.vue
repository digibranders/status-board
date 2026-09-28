<template>
    <span class="ui-badge" :class="`ui-badge--${variant}`">
        <span v-if="dot" class="ui-badge__dot" />
        <slot />
    </span>
</template>

<script>
export default {
    name: "AppBadge",
    props: {
        variant: {
            type: String,
            default: "neutral", // neutral | up | down | pending | maintenance | accent
        },
        dot: Boolean,
    },
};
</script>

<style scoped>
.ui-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.1875rem 0.625rem;
    border-radius: var(--radius-pill);
    font-size: 0.75rem;
    font-weight: 500;
    line-height: 1.4;
}

.ui-badge__dot {
    width: 0.375rem;
    height: 0.375rem;
    border-radius: 999px;
    background-color: currentcolor;
}

.ui-badge--neutral {
    background-color: var(--surface-hover);
    color: var(--text-secondary);
}

.ui-badge--accent {
    background-color: color-mix(in srgb, var(--color-accent-500) 15%, transparent);
    color: var(--color-accent-400);
}

.ui-badge--up {
    background-color: color-mix(in srgb, var(--color-up) 15%, transparent);
    color: var(--color-up);
}

.ui-badge--down {
    background-color: color-mix(in srgb, var(--color-down) 15%, transparent);
    color: var(--color-down);
}

.ui-badge--pending {
    background-color: color-mix(in srgb, var(--color-pending) 18%, transparent);
    color: var(--color-pending);
}

.ui-badge--maintenance {
    background-color: color-mix(in srgb, var(--color-maintenance) 18%, transparent);
    color: var(--color-maintenance);
}
</style>
