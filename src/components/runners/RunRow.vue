<template>
    <router-link :to="`/runners/runs/${run.id}`" class="ui-run-row">
        <span class="ui-run-row__state" :class="`ui-run-row__state--${state.tone}`">
            <font-awesome-icon :icon="state.icon" aria-hidden="true" />
            <span class="ui-run-row__sr-only">{{ $t(state.label) }}</span>
        </span>
        <span class="ui-run-row__what">
            <span class="ui-run-row__repo">{{ run.repo }}</span>
            <span class="ui-run-row__job">{{ run.jobName }}</span>
        </span>
        <span class="ui-run-row__num">{{ duration }}</span>
        <span class="ui-run-row__num">{{ memory }}</span>
    </router-link>
</template>

<script>
import { runDuration, runState } from "../../util-runners";
import { formatBytes } from "../../util-servers";

export default {
    name: "RunRow",
    props: {
        run: {
            type: Object,
            required: true,
        },
    },
    computed: {
        /**
         * Icon, tone and label for the run's status.
         * @returns {{tone: string, icon: string, label: string}} Run state
         */
        state() {
            return runState(this.run);
        },

        /**
         * Run length, or a dash while it is unknown.
         * @returns {string} Formatted duration
         */
        duration() {
            return runDuration(this.run.durationSeconds);
        },

        /**
         * Peak memory, or a dash when no host data covers the run.
         * @returns {string} Formatted bytes
         */
        memory() {
            return Number.isFinite(this.run.memPeak) ? formatBytes(this.run.memPeak) : "-";
        },
    },
};
</script>

<style scoped>
.ui-run-row {
    display: grid;
    grid-template-columns: 1.25rem minmax(0, 1fr) 4.5rem 5.5rem;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
    text-decoration: none;
    transition: background-color var(--duration-fast) var(--ease-out);
}

@media (prefers-reduced-motion: reduce) {
    .ui-run-row {
        transition: none;
    }
}

.ui-run-row:hover {
    background-color: var(--surface-hover);
}

.ui-run-row:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: -2px;
}

.ui-run-row__state {
    color: var(--text-tertiary);
}

.ui-run-row__state--up {
    color: var(--color-up);
}

.ui-run-row__state--down {
    color: var(--color-down);
}

.ui-run-row__state--pending {
    color: var(--color-pending);
}

.ui-run-row__state--accent {
    color: var(--color-accent-400);
}

.ui-run-row__what {
    display: flex;
    flex-direction: column;
    min-width: 0;
}

.ui-run-row__repo {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-run-row__job {
    overflow: hidden;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-run-row__num {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    text-align: right;
    color: var(--text-secondary);
}

.ui-run-row__sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
}

@media (max-width: 640px) {
    .ui-run-row {
        grid-template-columns: 1.25rem minmax(0, 1fr) 4rem;
    }

    .ui-run-row__num:last-child {
        display: none;
    }
}
</style>
