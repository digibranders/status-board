<template>
    <span class="ui-platform" :class="`ui-platform--${platform.family}`" :title="platform.name">
        {{ platform.short }}
    </span>
</template>

<script>
import { platformOf } from "../../util-error-platforms";

export default {
    props: {
        id: {
            type: String,
            default: "",
        },
    },
    computed: {
        platform() {
            return platformOf(this.id);
        },
    },
};
</script>

<style scoped>
.ui-platform {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    background-color: var(--surface-overlay);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    font-weight: 600;
    color: var(--text-primary);
}

.ui-platform--browser {
    border-color: color-mix(in srgb, var(--color-accent-400) 50%, transparent);
}

.ui-platform--server {
    border-color: color-mix(in srgb, var(--color-up) 50%, transparent);
}

.ui-platform--mobile {
    border-color: color-mix(in srgb, var(--color-pending) 50%, transparent);
}
</style>
