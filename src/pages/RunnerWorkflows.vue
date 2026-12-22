<template>
    <transition name="slide-fade" appear>
        <div class="ui-rflows">
            <PageHeader :title="$t('Runners')" />

            <RunnersNav />

            <template v-if="loading">
                <Skeleton height="2.5rem" />
                <Skeleton height="14rem" />
            </template>

            <div v-else-if="error" class="ui-rflows__error" role="alert">
                <span class="ui-rflows__error-text">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    {{ error }}
                </span>
                <AppButton size="sm" variant="secondary" @click="load()">
                    {{ $t("Try again") }}
                </AppButton>
            </div>

            <template v-else-if="report">
                <div class="ui-rflows__bar">
                    <p class="ui-rflows__meta">{{ $t("{n} jobs, longest first", { n: jobs.length }) }}</p>
                    <SegmentedControl
                        :model-value="days"
                        :options="dayOptions"
                        :label="$t('Range')"
                        @update:model-value="setDays"
                    />
                </div>

                <EmptyState
                    v-if="jobs.length === 0"
                    icon="play"
                    :title="$t('No runs in this range')"
                    :description="$t('runsInRangeEmptyText')"
                />

                <div v-else class="ui-rflows__scroll" :aria-busy="busy">
                    <table class="ui-rflows__table" :aria-label="$t('Jobs by worst duration')">
                        <thead>
                            <tr>
                                <th scope="col">{{ $t("Job") }}</th>
                                <th scope="col" class="ui-rflows__num">{{ $t("Runs") }}</th>
                                <th scope="col" class="ui-rflows__num">{{ $t("Usual") }}</th>
                                <th scope="col" class="ui-rflows__num">{{ $t("Worst") }}</th>
                                <th scope="col" class="ui-rflows__num">{{ $t("Failed") }}</th>
                                <th scope="col" class="ui-rflows__num">{{ $t("Peak memory") }}</th>
                                <th scope="col">{{ $t("Trend") }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="job in jobs" :key="job.key">
                                <td>
                                    <router-link :to="job.to" class="ui-rflows__link">
                                        <span class="ui-rflows__name">{{ job.jobName }}</span>
                                        <span class="ui-rflows__sub">{{ job.workflowName ? `${job.repo}, ${job.workflowName}` : job.repo }}</span>
                                    </router-link>
                                </td>
                                <td class="ui-rflows__num">{{ job.runs }}</td>
                                <td class="ui-rflows__num">{{ duration(job.usualSeconds) }}</td>
                                <td class="ui-rflows__num">{{ duration(job.worstSeconds) }}</td>
                                <td class="ui-rflows__num" :class="{ 'ui-rflows__tone--down': job.failedShare >= 10 }">
                                    {{ percent(job.failedShare) }}
                                </td>
                                <td class="ui-rflows__num">
                                    {{ Number.isFinite(job.memPeak) ? bytes(job.memPeak) : "-" }}
                                </td>
                                <td class="ui-rflows__trend">
                                    <Sparkline
                                        v-if="job.trend.length > 1"
                                        :points="job.trend"
                                        :height="24"
                                        :label="trendLabel(job.trend)"
                                    />
                                    <span v-else class="ui-rflows__sub">-</span>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </template>
        </div>
    </transition>
</template>

<script>
import RunnersNav from "../components/runners/RunnersNav.vue";
import Sparkline from "../components/servers/Sparkline.vue";
import runnerReport from "../mixins/runnerReport";
import { percentText, runDuration } from "../util-runners";
import { formatBytes } from "../util-servers";

export default {
    name: "RunnerWorkflows",
    components: { RunnersNav, Sparkline },
    mixins: [ runnerReport ],
    data() {
        return { reportEvent: "getCiWorkflows" };
    },
    computed: {
        /**
         * Jobs with their link to the workflow page, the longest worst duration first.
         * @returns {Array<object>} Jobs; those without a worst duration go last
         */
        jobs() {
            const worst = (job) => (Number.isFinite(job.worstSeconds) ? job.worstSeconds : -1);
            return (this.report?.jobs ?? [])
                .map((job) => ({
                    ...job,
                    key: JSON.stringify([ job.repo, job.workflowName, job.jobName ]),
                    trend: Array.isArray(job.trend) ? job.trend.filter((v) => Number.isFinite(v)) : [],
                    to: { path: "/runners/workflows/view",
                        query: { repo: job.repo,
                            workflow: job.workflowName,
                            job: job.jobName } },
                }))
                .sort((a, b) => worst(b) - worst(a));
        },
    },
    methods: {
        /**
         * @param {?number} value Seconds
         * @returns {string} Compact duration, or a dash when unknown
         */
        duration(value) {
            return runDuration(value);
        },

        /**
         * @param {?number} value Percent, not yet rounded
         * @returns {string} Percent for display
         */
        percent(value) {
            return percentText(value);
        },

        /**
         * @param {number} bytes Bytes
         * @returns {string} Formatted size
         */
        bytes(bytes) {
            return formatBytes(bytes);
        },

        /**
         * Text alternative for a sparkline.
         * @param {number[]} trend Durations in seconds, oldest first
         * @returns {string} For example "Duration of the last 20 runs, from 58s to 3m 21s"
         */
        trendLabel(trend) {
            return this.$t("Duration of the last {n} runs, from {low} to {high}", {
                n: trend.length,
                low: runDuration(Math.min(...trend)),
                high: runDuration(Math.max(...trend)),
            });
        },
    },
};
</script>

<style scoped>
.ui-rflows {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
    max-width: 100%;
}

.ui-rflows :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-rflows__error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px solid color-mix(in srgb, var(--color-down) 35%, transparent);
    border-radius: var(--radius-panel);
    background-color: color-mix(in srgb, var(--color-down) 8%, var(--surface-raised));
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
}

.ui-rflows__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-rflows__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-rflows__meta {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-rflows__scroll {
    overflow-x: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-rflows__scroll[aria-busy="true"] {
    opacity: 0.6;
}

.ui-rflows__table {
    width: 100%;
    min-width: 52rem;
    border-collapse: collapse;
    font-size: var(--text-size-body-sm);
}

.ui-rflows__table th {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-size-caption);
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
    color: var(--text-secondary);
}

.ui-rflows__table td {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    vertical-align: middle;
}

.ui-rflows__table tbody tr:last-child td {
    border-bottom: 0;
}

.ui-rflows__table th.ui-rflows__num,
.ui-rflows__table td.ui-rflows__num {
    text-align: right;
}

.ui-rflows__num {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-rflows__link {
    display: flex;
    flex-direction: column;
    max-width: 22rem;
    color: var(--text-primary);
    text-decoration: none;
}

.ui-rflows__link:hover .ui-rflows__name {
    text-decoration: underline;
}

.ui-rflows__link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-rflows__name,
.ui-rflows__sub {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-rflows__name {
    font-weight: 600;
}

.ui-rflows__sub {
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-rflows__trend {
    width: 8rem;
    min-width: 8rem;
}

.ui-rflows__tone--down {
    color: var(--color-down);
}
</style>
