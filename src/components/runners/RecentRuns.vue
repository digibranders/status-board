<template>
    <section class="ui-recent" :aria-labelledby="headingId">
        <div class="ui-recent__head">
            <h2 :id="headingId" class="ui-recent__title">{{ $t("Recent runs") }}</h2>
            <router-link :to="allTo" class="ui-recent__all">
                {{ allLabel }}
                <font-awesome-icon icon="chevron-right" aria-hidden="true" />
            </router-link>
        </div>
        <p v-if="runs.length === 0" class="ui-recent__none">{{ $t("No runs yet") }}</p>
        <RunRow v-for="run in runs" :key="run.id" :run="run" />
    </section>
</template>

<script>
import { useId } from "vue";
import RunRow from "./RunRow.vue";

export default {
    name: "RecentRuns",
    components: { RunRow },
    props: {
        /** PublicRun list, newest first */
        runs: {
            type: Array,
            required: true,
        },
        /** Where "all runs" goes: a route location for the Runs page with its filter */
        allTo: {
            type: Object,
            required: true,
        },
        allLabel: {
            type: String,
            required: true,
        },
    },
    setup() {
        return { headingId: useId() };
    },
};
</script>

<style scoped>
.ui-recent {
    overflow: hidden;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-recent > :last-child {
    border-bottom: 0;
}

.ui-recent__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-recent__title {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-recent__all {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--color-accent-400);
    text-decoration: none;
}

.ui-recent__all:hover {
    text-decoration: underline;
}

.ui-recent__all:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-recent__none {
    margin: 0;
    padding: var(--space-3);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}
</style>
