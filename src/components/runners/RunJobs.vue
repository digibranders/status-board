<template>
    <nav class="ui-run-jobs" :aria-label="$t('Jobs')">
        <h2 class="ui-run-jobs__title">{{ $t("Jobs") }}</h2>
        <ul class="ui-run-jobs__list">
            <li v-for="(job, i) in jobs" :key="job.id ?? `${job.jobName}-${i}`">
                <component :is="linkOf(job).is" v-bind="linkOf(job).props" class="ui-run-jobs__job" :class="{ 'ui-run-jobs__job--current': job.id === currentId }">
                    <span class="ui-run-jobs__state" :class="`ui-run-jobs__state--${stateOf(job).tone}`">
                        <font-awesome-icon :icon="stateOf(job).icon" aria-hidden="true" />
                        <span class="ui-run-jobs__sr-only">{{ $t(stateOf(job).label) }}</span>
                    </span>
                    <span class="ui-run-jobs__name">{{ job.jobName }}</span>
                    <span class="ui-run-jobs__time">{{ timeOf(job) }}</span>
                    <font-awesome-icon
                        v-if="linkOf(job).is === 'a'"
                        icon="external-link-alt"
                        class="ui-run-jobs__out"
                        :title="$t('Ran on another machine, opens on GitHub')"
                    />
                </component>
            </li>
        </ul>
        <p class="ui-run-jobs__machine">
            {{ $t("Ran on") }}
            <router-link :to="`/runners/machines/${serverId}`" class="ui-run-jobs__machine-link">{{ serverName }}</router-link>
        </p>
    </nav>
</template>

<script>
import { runDuration, stepState } from "../../util-runners";

export default {
    name: "RunJobs",
    props: {
        /** Jobs of the run: id (null when it ran elsewhere), jobName, status, conclusion, startedAt, completedAt, htmlUrl */
        jobs: {
            type: Array,
            required: true,
        },
        currentId: {
            type: Number,
            required: true,
        },
        serverId: {
            type: Number,
            required: true,
        },
        serverName: {
            type: String,
            required: true,
        },
    },
    methods: {
        stateOf: stepState,

        /**
         * A job on our runner opens here, one that ran elsewhere on GitHub, and a skipped one has nothing to open.
         * @param {object} job Job
         * @returns {object} `is`, the element, and `props`, its attributes
         */
        linkOf(job) {
            if (job.id !== null) {
                return {
                    is: "router-link",
                    props: { to: `/runners/runs/${job.id}`, "aria-current": job.id === this.currentId ? "page" : null },
                };
            }
            if (job.htmlUrl && job.conclusion !== "skipped") {
                return { is: "a", props: { href: job.htmlUrl, target: "_blank", rel: "noopener noreferrer" } };
            }
            return { is: "span", props: {} };
        },

        /**
         * @param {object} job Job
         * @returns {string} How long it took, or the state of a job without a length
         */
        timeOf(job) {
            if (job.conclusion === "skipped" || job.status !== "completed") {
                return this.$t(stepState(job).label);
            }
            return runDuration(Number.isFinite(job.startedAt) ? job.completedAt - job.startedAt : null);
        },
    },
};
</script>

<style scoped>
.ui-run-jobs {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
}

.ui-run-jobs__title {
    margin: 0;
    padding: 0 var(--space-2);
    font-size: var(--text-size-body-sm);
    font-weight: 600;
    color: var(--text-secondary);
}

.ui-run-jobs__list {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-run-jobs__job {
    display: grid;
    grid-template-columns: 1rem minmax(0, 1fr) auto auto;
    align-items: baseline;
    gap: var(--space-2);
    padding: var(--space-2);
    border-radius: var(--radius-control);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
    text-decoration: none;
}

a.ui-run-jobs__job {
    color: var(--text-primary);
}

a.ui-run-jobs__job:hover {
    background-color: var(--surface-hover);
}

.ui-run-jobs__job:focus-visible,
.ui-run-jobs__machine-link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}

.ui-run-jobs__job--current {
    background-color: var(--surface-hover);
    font-weight: 600;
}

.ui-run-jobs__state {
    color: var(--text-tertiary);
}

.ui-run-jobs__state--up {
    color: var(--color-up);
}

.ui-run-jobs__state--down {
    color: var(--color-down);
}

.ui-run-jobs__state--pending {
    color: var(--color-pending);
}

.ui-run-jobs__state--accent {
    color: var(--color-accent-400);
}

.ui-run-jobs__name {
    overflow-wrap: anywhere;
}

.ui-run-jobs__time {
    font-family: var(--font-mono);
    font-size: var(--text-size-caption);
    font-variant-numeric: tabular-nums;
    font-weight: 400;
    color: var(--text-secondary);
}

.ui-run-jobs__out {
    font-size: 0.625rem;
    color: var(--text-tertiary);
}

.ui-run-jobs__machine {
    margin: 0;
    padding: var(--space-2) var(--space-2) 0;
    border-top: 1px solid var(--border-subtle);
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-run-jobs__machine-link {
    font-weight: 500;
    color: var(--text-primary);
}

.ui-run-jobs__sr-only {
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
</style>
