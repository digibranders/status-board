<template>
    <span class="ui-skeleton" :style="{ width, height }" aria-hidden="true" />
</template>

<script>
export default {
    name: "Skeleton",
    props: {
        width: {
            type: String,
            default: "100%",
        },
        height: {
            type: String,
            default: "0.875rem",
        },
    },
};
</script>

<style scoped>
.ui-skeleton {
    display: block;
    border-radius: 0.375rem;
    background-color: var(--surface-hover);
}

@media (prefers-reduced-motion: no-preference) {
    .ui-skeleton {
        background-image: linear-gradient(
            90deg,
            transparent 0%,
            color-mix(in srgb, var(--text-primary) 6%, transparent) 50%,
            transparent 100%
        );
        background-size: 200% 100%;
        animation: ui-skeleton-shimmer 1.4s linear infinite;
    }
}

@keyframes ui-skeleton-shimmer {
    from {
        background-position: 200% 0;
    }

    to {
        background-position: -200% 0;
    }
}
</style>
