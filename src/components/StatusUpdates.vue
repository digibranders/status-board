<template>
    <ol v-if="updates.length > 0" class="ui-updates">
        <li v-for="update in newestFirst" :key="update.id">
            <strong>{{ $t(`updateState_${update.state}`) }}</strong>
            <time>{{ $root.datetime(update.createdDate) }}</time>
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div v-html="html(update.body)" />
        </li>
    </ol>
</template>

<script>
import { marked } from "marked";
import DOMPurify from "dompurify";

export default {
    props: {
        /** Thread of an incident on a status page, oldest first */
        updates: {
            type: Array,
            default: () => [],
        },
    },
    computed: {
        newestFirst() {
            return [...this.updates].reverse();
        },
    },
    methods: {
        html(text) {
            return DOMPurify.sanitize(marked(text));
        },
    },
};
</script>

<style scoped>
.ui-updates {
    display: grid;
    gap: var(--space-3);
    margin: var(--space-4) 0 0;
    padding: 0 0 0 var(--space-4);
    border-left: 2px solid var(--border-strong);
    list-style: none;
    font-size: var(--text-size-body);
}

.ui-updates time {
    margin-left: var(--space-2);
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-updates :deep(p) {
    margin: var(--space-1) 0 0;
}
</style>
