<template>
    <transition name="slide-fade" appear>
        <div class="ui-rrepo">
            <PageHeader :title="repo">
                <template #breadcrumb>
                    <router-link to="/runners">{{ $t("Runners") }}</router-link>
                    <span aria-hidden="true">/</span>
                    <router-link to="/runners/repos">{{ $t("Repos") }}</router-link>
                    <span aria-hidden="true">/</span>
                    <span>{{ repoName }}</span>
                </template>

                <template v-if="report" #actions>
                    <SegmentedControl
                        :model-value="days"
                        :options="dayOptions"
                        :label="$t('Range')"
                        @update:model-value="setDays"
                    />
                    <AppButton
                        v-if="githubUrl"
                        variant="secondary"
                        :href="githubUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {{ $t("Open on GitHub") }}
                        <template #icon>
                            <font-awesome-icon icon="external-link-alt" aria-hidden="true" />
                        </template>
                    </AppButton>
                </template>
            </PageHeader>

            <RunnersNav />

            <template v-if="loading">
                <div class="ui-rrepo__tiles">
                    <Skeleton v-for="n in 4" :key="n" height="5.5rem" />
                </div>
                <Skeleton height="11rem" />
                <Skeleton height="10rem" />
            </template>

            <EmptyState
                v-else-if="notFound"
                icon="search"
                :title="$t('Repo not found')"
            >
                <AppButton variant="primary" to="/runners/repos">{{ $t("Back to repos") }}</AppButton>
            </EmptyState>

            <div v-else-if="error" class="ui-rrepo__error" role="alert">
                <span class="ui-rrepo__error-text">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    {{ error }}
                </span>
                <AppButton size="sm" variant="secondary" @click="load()">
                    {{ $t("Try again") }}
                </AppButton>
            </div>

            <template v-else-if="report">
                <div class="ui-rrepo__body" :aria-busy="busy">
                    <div class="ui-rrepo__tiles">
                        <StatTile :label="$t('Runs')" :value="report.runs" :hint="runsHint" />
                        <StatTile
                            :label="$t('Runner time')"
                            :value="duration(report.seconds)"
                            :hint="report.usualSeconds === null ? '' : $t('usual run {time}', { time: duration(report.usualSeconds) })"
                        />
                        <StatTile :label="$t('Share of runner time')" :value="percent(report.share)">
                            <template #hint>
                                <span class="ui-rrepo__meter" aria-hidden="true">
                                    <span class="ui-rrepo__meter-fill" :style="{ width: `${clamp(report.share)}%` }" />
                                </span>
                            </template>
                        </StatTile>
                        <StatTile
                            :label="$t('Failure rate')"
                            :value="percent(report.failedShare)"
                            :hint="$t(pluralKey(report.runs, '{failed} of 1 run', '{failed} of {runs} runs'), { failed: failedRuns, runs: report.runs })"
                        />
                    </div>

                    <p v-if="report.runs === 0" class="ui-rrepo__none">{{ $t("No runs in this period") }}</p>
                    <template v-else>
                        <RunDayBars :days="report.days" :offset-minutes="offsetMinutes" />

                        <section class="ui-rrepo__section" aria-labelledby="runners-repo-jobs">
                            <h2 id="runners-repo-jobs" class="ui-rrepo__heading">{{ $t("Workflows and jobs") }}</h2>
                            <div class="ui-rrepo__scroll">
                                <table class="ui-rrepo__table">
                                    <thead>
                                        <tr>
                                            <th scope="col">{{ $t("Job") }}</th>
                                            <th scope="col" class="ui-rrepo__num">{{ $t("Runs") }}</th>
                                            <th scope="col" class="ui-rrepo__num">{{ $t("Usual") }}</th>
                                            <th scope="col" class="ui-rrepo__num">{{ $t("Worst") }}</th>
                                            <th scope="col" class="ui-rrepo__num">{{ $t("Failed") }}</th>
                                            <th scope="col" class="ui-rrepo__num">{{ $t("Peak memory") }}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="job in jobs" :key="job.key">
                                            <td>
                                                <router-link :to="job.to" class="ui-rrepo__link">
                                                    <span class="ui-rrepo__name">{{ job.jobName }}</span>
                                                    <span v-if="job.workflowName" class="ui-rrepo__sub">{{ job.workflowName }}</span>
                                                </router-link>
                                            </td>
                                            <td class="ui-rrepo__num">{{ job.runs }}</td>
                                            <td class="ui-rrepo__num">{{ duration(job.usualSeconds) }}</td>
                                            <td class="ui-rrepo__num">{{ duration(job.worstSeconds) }}</td>
                                            <td class="ui-rrepo__num" :class="{ 'ui-rrepo__tone--down': job.failedShare >= 10 }">
                                                {{ percent(job.failedShare) }}
                                            </td>
                                            <td class="ui-rrepo__num">{{ Number.isFinite(job.memPeak) ? bytes(job.memPeak) : "-" }}</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    </template>

                    <RecentRuns :runs="report.recent" :all-to="allRunsTo" :all-label="$t('All runs of this repo')" />
                </div>
            </template>
        </div>
    </transition>
</template>

<script>
import RecentRuns from "../components/runners/RecentRuns.vue";
import RunDayBars from "../components/runners/RunDayBars.vue";
import RunnersNav from "../components/runners/RunnersNav.vue";
import runnerReport from "../mixins/runnerReport";
import { failedFromDays, percentText, perDay, pluralKey, runDuration, toQuery } from "../util-runners";
import { formatBytes } from "../util-servers";

const NOT_FOUND = "Repo not found";

export default {
    name: "RunnerRepo",
    components: { RecentRuns, RunDayBars, RunnersNav },
    mixins: [ runnerReport ],
    data() {
        return {
            reportEvent: "getCiRepo",
            pageBase: "/runners/repos/",
            offsetMinutes: -new Date().getTimezoneOffset(),
        };
    },
    computed: {
        /**
         * @returns {string} The repository's full name, owner/name, from the address
         */
        repo() {
            return `${this.$route.params.owner}/${this.$route.params.name}`;
        },

        /**
         * @returns {string} The repository's name without its owner
         */
        repoName() {
            return String(this.$route.params.name);
        },

        reportKey() {
            return this.repo;
        },

        /**
         * @returns {boolean} True when the server has no run of this repository
         */
        notFound() {
            return this.error === NOT_FOUND;
        },

        /**
         * GitHub's address is untrusted: the link exists only when a recent run carries a secure one.
         * @returns {string} The repository's page, or an empty string
         */
        githubUrl() {
            const known = (this.report?.recent ?? []).some((run) => typeof run.htmlUrl === "string" && run.htmlUrl.startsWith("https://"));
            return known ? `https://github.com/${this.repo}` : "";
        },

        /**
         * @returns {string} "about n a day", or an empty string below one run a day
         */
        runsHint() {
            const n = perDay(this.report.runs, this.reportDays);
            return n === null ? "" : this.$t("about {n} a day", { n });
        },

        /**
         * @returns {number} Failed runs of the window, from the day buckets
         */
        failedRuns() {
            return failedFromDays(this.report.days);
        },

        /**
         * @returns {object[]} Jobs of the repository with the link to their page
         */
        jobs() {
            return this.report.jobs.map((job) => ({
                ...job,
                key: JSON.stringify([ job.workflowName, job.jobName ]),
                to: { path: "/runners/workflows/view",
                    query: { repo: job.repo,
                        workflow: job.workflowName,
                        job: job.jobName } },
            }));
        },

        /**
         * @returns {object} The Runs page filtered to this repository
         */
        allRunsTo() {
            return { path: "/runners/runs",
                query: toQuery({ repo: this.repo,
                    sort: "time",
                    dir: "desc",
                    page: 1 }) };
        },
    },
    methods: {
        /**
         * @returns {object} The repository and the viewer's clock offset for the day buckets
         */
        extraOptions() {
            return { repo: this.repo,
                offsetMinutes: this.offsetMinutes };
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
         * @param {number} value Bytes
         * @returns {string} Formatted size
         */
        bytes(value) {
            return formatBytes(value);
        },

        pluralKey,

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
.ui-rrepo {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
    max-width: 100%;
}

.ui-rrepo :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-rrepo :deep(.ui-page-header__actions) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
}

.ui-rrepo__body {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
}

.ui-rrepo__body[aria-busy="true"] {
    opacity: 0.6;
}

.ui-rrepo__error {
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

.ui-rrepo__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-rrepo__tiles {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-3);
}

.ui-rrepo__meter {
    display: block;
    height: 0.375rem;
    margin-top: var(--space-1);
    overflow: hidden;
    border-radius: var(--radius-pill);
    background-color: var(--surface-hover);
}

.ui-rrepo__meter-fill {
    display: block;
    height: 100%;
    border-radius: var(--radius-pill);
    background-color: var(--color-accent-500);
}

.ui-rrepo__none {
    margin: 0;
    padding: var(--space-4);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-rrepo__section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-rrepo__heading {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-rrepo__scroll {
    overflow-x: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-rrepo__table {
    width: 100%;
    min-width: 38rem;
    border-collapse: collapse;
    font-size: var(--text-size-body-sm);
}

.ui-rrepo__table th {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-size-caption);
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
    color: var(--text-secondary);
}

.ui-rrepo__table td {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    vertical-align: middle;
}

.ui-rrepo__table tbody tr:last-child td {
    border-bottom: 0;
}

.ui-rrepo__table th.ui-rrepo__num,
.ui-rrepo__table td.ui-rrepo__num {
    text-align: right;
}

.ui-rrepo__num {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-rrepo__link {
    display: flex;
    flex-direction: column;
    min-width: 0;
    color: var(--color-accent-400);
    text-decoration: none;
}

.ui-rrepo__link:hover .ui-rrepo__name {
    text-decoration: underline;
}

.ui-rrepo__link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-rrepo__name {
    overflow-wrap: anywhere;
    font-weight: 600;
}

.ui-rrepo__sub {
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-rrepo__tone--down {
    color: var(--color-down);
}

@media (max-width: 640px) {
    .ui-rrepo__tiles {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}
</style>
