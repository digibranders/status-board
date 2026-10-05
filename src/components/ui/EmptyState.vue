<template>
    <div class="ui-empty">
        <span v-if="icon" class="ui-empty__icon" aria-hidden="true">
            <font-awesome-icon :icon="icon" />
        </span>
        <h2 class="ui-empty__title">{{ title }}</h2>
        <p v-if="description" class="ui-empty__text">{{ description }}</p>
        <div v-if="$slots.default" class="ui-empty__actions">
            <slot />
        </div>
    </div>
</template>

<script>
export default {
    name: "EmptyState",
    props: {
        icon: {
            type: String,
            default: "",
        },
        title: {
            type: String,
            required: true,
        },
        description: {
            type: String,
            default: "",
        },
    },
};
</script>

<style scoped>
.ui-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    padding: 3rem var(--space-4);
    text-align: center;
}

.ui-empty__icon {
    display: grid;
    place-items: center;
    width: 2.75rem;
    height: 2.75rem;
    margin-bottom: var(--space-2);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-panel);
    background-color: var(--surface-hover);
    color: var(--text-secondary);
    font-size: 1.125rem;
}

.ui-empty__title {
    margin: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-empty__text {
    max-width: 26rem;
    margin: 0;
    font-size: var(--text-size-body);
    line-height: 1.5;
    color: var(--text-secondary);
}

.ui-empty__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2);
    margin-top: var(--space-3);
}
</style>
