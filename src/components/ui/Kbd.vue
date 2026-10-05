<template>
    <kbd class="ui-kbd"><slot /></kbd>
</template>

<script>
export default {
    name: "Kbd",
};
</script>

<style scoped>
.ui-kbd {
    display: inline-grid;
    place-items: center;
    min-width: 1.25rem;
    height: 1.25rem;
    padding: 0 0.3125rem;
    border: 1px solid var(--border-default);
    border-radius: 0.3125rem;
    background-color: var(--surface-hover);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    color: var(--text-secondary);
}
</style>
