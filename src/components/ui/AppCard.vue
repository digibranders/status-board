<template>
    <div class="ui-card" :class="{ 'ui-card--interactive': interactive }">
        <div v-if="$slots.header" class="ui-card__header">
            <slot name="header" />
        </div>
        <div class="ui-card__body">
            <slot />
        </div>
    </div>
</template>

<script>
export default {
    name: "AppCard",
    props: {
        interactive: Boolean,
    },
};
</script>

<style scoped>
.ui-card {
    background-color: var(--surface-raised);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
}

.ui-card--interactive {
    transition: border-color 150ms cubic-bezier(0.16, 1, 0.3, 1), background-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
    cursor: pointer;
}

.ui-card--interactive:hover {
    border-color: var(--border-default);
    background-color: var(--surface-hover);
}

.ui-card__header {
    padding: 1rem 1.25rem;
    border-bottom: 1px solid var(--border-subtle);
}

.ui-card__body {
    padding: 1.25rem;
}
</style>
