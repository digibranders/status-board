<template>
    <figure class="ui-code">
        <figcaption>
            <span>{{ title }}</span>
            <AppButton size="sm" variant="ghost" @click="copy">
                <template #icon><font-awesome-icon :icon="copied ? 'check' : 'copy'" /></template>
                {{ copied ? $t("Copied") : $t("Copy") }}
            </AppButton>
        </figcaption>
        <pre :class="{ 'ui-code__tall': tall }"><code>{{ code }}</code></pre>
    </figure>
</template>

<script>
import errors from "../../mixins/errors";

export default {
    mixins: [errors],
    props: {
        title: {
            type: String,
            default: "",
        },
        code: {
            type: String,
            required: true,
        },
        tall: Boolean,
    },
    data() {
        return {
            copied: false,
        };
    },
    beforeUnmount() {
        clearTimeout(this.timer);
    },
    methods: {
        copy() {
            this.copyText(this.code).then(() => {
                this.copied = true;
                this.timer = setTimeout(() => (this.copied = false), 2000);
            });
        },
    },
};
</script>

<style scoped>
.ui-code {
    margin: 0 0 var(--space-4);
    overflow: hidden;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-control);
    background-color: var(--surface-base);
}

.ui-code figcaption {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: 0.25rem 0.5rem 0.25rem 0.75rem;
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-code pre {
    margin: 0;
    padding: 0.75rem;
    overflow: auto;
    font-family: var(--font-mono);
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
}

.ui-code__tall {
    max-height: 16rem;
}
</style>
