<template>
    <transition name="slide-fade" appear>
        <div class="ui-rrepos">
            <PageHeader :title="$t('Runners')" />

            <RunnersNav />

            <template v-if="loading">
                <Skeleton height="2.5rem" />
                <Skeleton height="14rem" />
            </template>

            <div v-else-if="error" class="ui-rrepos__error" role="alert">
                <span class="ui-rrepos__error-text">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    {{ error }}
                </span>
                <AppButton size="sm" variant="secondary" @click="load()">
                    {{ $t("Try again") }}
                </AppButton>
            </div>

            <template v-else-if="report">
                <div class="ui-rrepos__bar">
                    <p class="ui-rrepos__meta">
                        {{ $t("{time} of runner time across {runs} runs", { time: duration(report.totalSeconds), runs: report.totalRuns }) }}
                    </p>
                    <SegmentedControl
                        :model-value="days"
                        :options="dayOptions"
                        :label="$t('Range')"
                        @update:model-value="setDays"
                    />
                </div>

                <EmptyState
                    v-if="report.repos.length === 0"
                    icon="play"
                    :title="$t('No runs in this range')"
                    :description="$t('runsInRangeEmptyText')"
                />

                <div v-else class="ui-rrepos__scroll" :aria-busy="busy">
                    <table class="ui-rrepos__table" :aria-label="$t('Runner time by repository')">
                        <thead>
                            <tr>
                                <th scope="col">{{ $t("Repo") }}</th>
                                <th scope="col">{{ $t("Share of runner time") }}</th>
                                <th scope="col" class="ui-rrepos__num">{{ $t("Time") }}</th>
                                <th scope="col" class="ui-rrepos__num">{{ $t("Runs") }}</th>
                                <th scope="col" class="ui-rrepos__num">{{ $t("Usual") }}</th>
                                <th scope="col" class="ui-rrepos__num">{{ $t("Failed") }}</th>
                                <th scope="col" class="ui-rrepos__num">{{ $t("Peak memory") }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="repo in report.repos" :key="repo.repo">
                                <td class="ui-rrepos__repo">
                                    <router-link :to="repoTo(repo.repo)" class="ui-rrepos__link">{{ repo.repo }}</router-link>
                                </td>
                                <td>
                                    <span class="ui-rrepos__share">
                                        <span class="ui-rrepos__track" aria-hidden="true">
                                            <span class="ui-rrepos__fill" :style="{ width: `${clamp(repo.share)}%` }" />
                                        </span>
                                        <span class="ui-rrepos__num ui-rrepos__share-text">{{ percent(repo.share) }}</span>
                                    </span>
                                </td>
                                <td class="ui-rrepos__num">{{ duration(repo.seconds) }}</td>
                                <td class="ui-rrepos__num">
                                    <router-link :to="{ path: '/runners/runs', query: { repo: repo.repo } }" class="ui-rrepos__link">
                                        {{ repo.runs }}
                                    </router-link>
                                </td>
                                <td class="ui-rrepos__num">{{ duration(repo.usualSeconds) }}</td>
                                <td class="ui-rrepos__num" :class="{ 'ui-rrepos__tone--down': repo.failedShare >= 10 }">
                                    {{ percent(repo.failedShare) }}
                                </td>
                                <td class="ui-rrepos__num">
                                    {{ Number.isFinite(repo.memPeak) ? bytes(repo.memPeak) : "-" }}
                                    <span v-if="repo.heavy" class="ui-rrepos__note ui-rrepos__tone--down">{{ $t("Heavy") }}</span>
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
import runnerReport from "../mixins/runnerReport";
import { percentText, runDuration } from "../util-runners";
import { formatBytes } from "../util-servers";

export default {
    name: "RunnerRepos",
    components: { RunnersNav },
    mixins: [ runnerReport ],
    data() {
        return { reportEvent: "getCiRepos" };
    },
    methods: {
        /**
         * @param {string} repo Full name, owner/name
         * @returns {string} Address of the repo page
         */
        repoTo(repo) {
            return `/runners/repos/${repo.split("/").map(encodeURIComponent).join("/")}`;
        },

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
         * @param {number} value Percent
         * @returns {number} Value held between 0 and 100 for a bar width
         */
        clamp(value) {
            return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
        },
    },
};
</script>

<style scoped>
.ui-rrepos {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
    max-width: 100%;
}

.ui-rrepos :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-rrepos__error {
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

.ui-rrepos__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-rrepos__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-rrepos__meta {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-rrepos__scroll {
    overflow-x: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-rrepos__scroll[aria-busy="true"] {
    opacity: 0.6;
}

.ui-rrepos__table {
    width: 100%;
    min-width: 46rem;
    border-collapse: collapse;
    font-size: var(--text-size-body-sm);
}

.ui-rrepos__table th {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-size-caption);
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
    color: var(--text-secondary);
}

.ui-rrepos__table td {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    vertical-align: middle;
}

.ui-rrepos__table tbody tr:last-child td {
    border-bottom: 0;
}

.ui-rrepos__table th.ui-rrepos__num,
.ui-rrepos__table td.ui-rrepos__num {
    text-align: right;
}

.ui-rrepos__num {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-rrepos__repo {
    max-width: 16rem;
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-rrepos__share {
    display: flex;
    align-items: center;
    gap: var(--space-2);
}

.ui-rrepos__track {
    flex: 1 1 6rem;
    min-width: 6rem;
    height: 0.375rem;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background-color: var(--surface-hover);
}

.ui-rrepos__fill {
    display: block;
    height: 100%;
    border-radius: var(--radius-pill);
    background-color: var(--color-accent-500);
}

.ui-rrepos__share-text {
    min-width: 3rem;
    text-align: right;
}

.ui-rrepos__link {
    color: var(--color-accent-400);
    text-decoration: none;
}

.ui-rrepos__link:hover {
    text-decoration: underline;
}

.ui-rrepos__link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-rrepos__note {
    display: block;
    font-family: var(--font-sans);
    font-size: var(--text-size-caption);
}

.ui-rrepos__tone--down {
    color: var(--color-down);
}
</style>
