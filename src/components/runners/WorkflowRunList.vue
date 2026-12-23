<template>
    <ul class="ui-wfr" :aria-label="$t('Runs list')">
        <li v-for="run in runs" :key="run.id" class="ui-wfr__row">
            <span class="ui-wfr__state" :class="`ui-wfr__state--${stateOf(run).tone}`">
                <font-awesome-icon :icon="stateOf(run).icon" aria-hidden="true" />
                <span class="ui-wfr__sr-only">{{ $t(stateOf(run).label) }}</span>
            </span>

            <div class="ui-wfr__what">
                <router-link :to="`/runners/runs/${run.id}`" class="ui-wfr__title">
                    {{ run.title || run.workflowName || run.repo }}
                </router-link>
                <span class="ui-wfr__sub">
                    <span class="ui-wfr__repo">{{ run.repo }}</span>
                    <!-- Without a title the workflow name is already the link above -->
                    <span v-if="run.title">{{ run.workflowName }}<template v-if="run.number"> #{{ run.number }}</template></span>
                    <span v-if="startedBy(run)">{{ startedBy(run) }}</span>
                </span>
            </div>

            <span class="ui-wfr__ref">
                <span v-if="run.branch" class="ui-wfr__branch" :title="run.branch">{{ run.branch }}</span>
                <span v-if="run.prNumber" class="ui-wfr__pr">#{{ run.prNumber }}</span>
            </span>

            <span class="ui-wfr__stats">
                <span class="ui-wfr__stat">
                    <span class="ui-wfr__sr-only">{{ $t("Duration") }}</span>
                    <font-awesome-icon icon="clock" class="ui-wfr__stat-icon" aria-hidden="true" />
                    {{ run.status === "completed" ? seconds(run.durationSeconds) : $t(stateOf(run).label) }}
                </span>
                <span v-if="Number.isFinite(run.memPeak)" class="ui-wfr__stat" :class="{ 'ui-wfr__stat--heavy': run.heavy }">
                    <span class="ui-wfr__sr-only">{{ $t("Peak memory") }}</span>
                    <font-awesome-icon icon="server" class="ui-wfr__stat-icon" aria-hidden="true" />
                    {{ bytes(run.memPeak) }}
                </span>
            </span>

            <span class="ui-wfr__when" :title="timeTitle(run)">
                <span>{{ timeAgo(run) }}</span>
                <span>{{ $t(jobsKey(run), { count: run.jobCount }) }}</span>
            </span>
        </li>
    </ul>
</template>

<script>
import { eventLabel, pluralKey, runDuration, runState } from "../../util-runners";
import { formatBytes } from "../../util-servers";

export default {
    name: "WorkflowRunList",
    props: {
        /** Runs of getCiWorkflowRuns */
        runs: {
            type: Array,
            required: true,
        },
    },
    methods: {
        stateOf: runState,
        seconds: runDuration,
        bytes: formatBytes,

        /**
         * @param {object} run Run from the server
         * @returns {string} en.json key for the number of jobs
         */
        jobsKey(run) {
            return pluralKey(run.jobCount, "1 job", "{count} jobs");
        },

        /**
         * @param {object} run Run from the server
         * @returns {string} What started the run and who did, as far as GitHub said
         */
        startedBy(run) {
            const event = this.$t(eventLabel(run.event));
            return event && run.actor ? this.$t("{event} by {actor}", { event, actor: run.actor }) : event;
        },

        /**
         * @param {object} run Run from the server
         * @returns {?number} Unix seconds the run started, or was queued
         */
        timeOf(run) {
            return run.startedAt ?? run.queuedAt;
        },

        /**
         * @param {object} run Run from the server
         * @returns {string} Relative time, or a dash
         */
        timeAgo(run) {
            const t = this.timeOf(run);
            return t === null ? "-" : this.$root.toDayjs(t * 1000).fromNow();
        },

        /**
         * @param {object} run Run from the server
         * @returns {string} Full time for the title attribute
         */
        timeTitle(run) {
            const t = this.timeOf(run);
            return t === null ? "" : this.$root.toDayjs(t * 1000).format("YYYY-MM-DD HH:mm:ss");
        },
    },
};
</script>

<style scoped>
.ui-wfr {
    margin: 0;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    list-style: none;
}

.ui-wfr__row {
    position: relative;
    display: grid;
    grid-template-columns: 1.25rem minmax(0, 1fr) minmax(0, 13rem) 7rem 7.5rem;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    font-size: var(--text-size-body-sm);
    transition: background-color var(--duration-fast) var(--ease-out);
}

.ui-wfr__row + .ui-wfr__row {
    border-top: 1px solid var(--border-subtle);
}

.ui-wfr__row:hover {
    background-color: var(--surface-hover);
}

@media (prefers-reduced-motion: reduce) {
    .ui-wfr__row {
        transition: none;
    }
}

.ui-wfr__state {
    align-self: start;
    font-size: var(--text-size-section);
    line-height: 1.25rem;
    color: var(--text-tertiary);
}

.ui-wfr__state--up {
    color: var(--color-up);
}

.ui-wfr__state--down {
    color: var(--color-down);
}

.ui-wfr__state--pending {
    color: var(--color-pending);
}

.ui-wfr__state--accent {
    color: var(--color-accent-400);
}

.ui-wfr__what {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
}

.ui-wfr__title {
    overflow: hidden;
    font-size: var(--text-size-body);
    font-weight: 600;
    line-height: 1.25rem;
    color: var(--text-primary);
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
}

/* One tab stop per row: the link's box grows to cover the whole row. */
.ui-wfr__title::after {
    content: "";
    position: absolute;
    inset: 0;
}

.ui-wfr__title:focus-visible {
    outline: none;
}

.ui-wfr__title:focus-visible::after {
    outline: 2px solid var(--color-accent-500);
    outline-offset: -2px;
}

.ui-wfr__sub {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-3);
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-wfr__repo {
    font-weight: 500;
    color: var(--text-primary);
}

.ui-wfr__ref {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
}

.ui-wfr__branch {
    overflow: hidden;
    padding: 0.125rem var(--space-2);
    border-radius: var(--radius-control);
    background-color: color-mix(in srgb, var(--color-accent-500) 12%, transparent);
    font-family: var(--font-mono);
    font-size: var(--text-size-caption);
    color: var(--color-accent-400);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-wfr__pr {
    flex: none;
    font-family: var(--font-mono);
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-wfr__stats,
.ui-wfr__when {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-wfr__stat {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.ui-wfr__stat--heavy {
    color: var(--color-down);
}

.ui-wfr__stat-icon {
    width: 0.75rem;
    color: var(--text-tertiary);
}

.ui-wfr__when {
    align-items: flex-end;
    text-align: right;
}

.ui-wfr__sr-only {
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

@media (max-width: 960px) {
    .ui-wfr__row {
        grid-template-columns: 1.25rem minmax(0, 1fr) auto;
    }

    .ui-wfr__ref {
        grid-row: 2;
        grid-column: 2;
    }

    .ui-wfr__stats {
        grid-row: 2;
        grid-column: 3;
        align-items: flex-end;
    }

    .ui-wfr__when {
        grid-row: 1;
        grid-column: 3;
    }
}

@media (max-width: 560px) {
    .ui-wfr__title {
        white-space: normal;
    }
}
</style>
