<template>
    <transition name="slide-fade" appear>
        <div class="ui-rwf">
            <PageHeader :title="jobName || $t('Workflows')">
                <span class="ui-rwf__title">
                    <span class="ui-rwf__title-text">{{ jobName || $t("Workflows") }}</span>
                    <AppBadge v-if="report && report.slower" variant="pending">
                        <font-awesome-icon icon="clock" aria-hidden="true" />
                        {{ $t("Got slower") }}
                    </AppBadge>
                </span>

                <template #breadcrumb>
                    <router-link to="/runners">{{ $t("Runners") }}</router-link>
                    <span aria-hidden="true">/</span>
                    <router-link to="/runners/workflows">{{ $t("Workflows") }}</router-link>
                    <span aria-hidden="true">/</span>
                    <span>{{ jobName || $t("Workflow not found") }}</span>
                </template>

                <template #meta>
                    <span class="ui-rwf__meta">
                        <router-link v-if="repo" :to="repoTo" class="ui-rwf__meta-link">{{ repo }}</router-link>
                        <span v-if="workflow !== ''">{{ $t("workflow {name}", { name: workflow }) }}</span>
                    </span>
                </template>

                <template v-if="report" #actions>
                    <SegmentedControl
                        :model-value="days"
                        :options="dayOptions"
                        :label="$t('Range')"
                        @update:model-value="setDays"
                    />
                </template>
            </PageHeader>

            <RunnersNav />

            <template v-if="loading">
                <div class="ui-rwf__tiles">
                    <Skeleton v-for="n in 4" :key="n" height="5.5rem" />
                </div>
                <Skeleton height="18rem" />
                <Skeleton height="10rem" />
            </template>

            <EmptyState
                v-else-if="notFound"
                icon="search"
                :title="$t('Workflow not found')"
            >
                <AppButton variant="primary" to="/runners/workflows">{{ $t("Back to workflows") }}</AppButton>
            </EmptyState>

            <div v-else-if="error" class="ui-rwf__error" role="alert">
                <span class="ui-rwf__error-text">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    {{ error }}
                </span>
                <AppButton size="sm" variant="secondary" @click="load()">
                    {{ $t("Try again") }}
                </AppButton>
            </div>

            <template v-else-if="report">
                <div class="ui-rwf__body" :aria-busy="busy">
                    <p v-if="report.slower" class="ui-rwf__slower">
                        <font-awesome-icon icon="clock" class="ui-rwf__slower-icon" aria-hidden="true" />
                        {{ slowerText }}
                    </p>

                    <div class="ui-rwf__tiles">
                        <StatTile
                            :label="$t('Usual duration')"
                            :value="duration(usual)"
                            :hint="report.slower ? $t('last 4 runs {time}', { time: duration(report.slower.detail.recentSeconds) }) : ''"
                        />
                        <StatTile
                            :label="$t('Worst')"
                            :value="duration(report.worstSeconds)"
                            :hint="worstWhen"
                            :tone="worst && worst.slow ? 'pending' : ''"
                        />
                        <StatTile :label="$t('Runs')" :value="report.runs" :hint="runsHint" />
                        <StatTile
                            :label="$t('Failure rate')"
                            :value="percent(report.failedShare)"
                            :hint="$t(pluralKey(report.runs, '{failed} of 1 run', '{failed} of {runs} runs'), { failed: report.failed, runs: report.runs })"
                        />
                    </div>

                    <p v-if="report.points.length === 0" class="ui-rwf__none">{{ $t("No runs in this period") }}</p>
                    <RunScatter
                        v-else
                        :points="report.points"
                        :from="report.from"
                        :to="report.to"
                        :usual-seconds="usual"
                        :clock="clock"
                    />
                    <p v-if="report.points.length < report.runs" class="ui-rwf__caption">
                        {{ $t("The chart shows the newest {n} of {runs} runs.", { n: report.points.length, runs: report.runs }) }}
                    </p>

                    <section v-if="report.steps.length" class="ui-rwf__section" aria-labelledby="runners-workflow-steps">
                        <h2 id="runners-workflow-steps" class="ui-rwf__heading">{{ $t("Steps, biggest change first") }}</h2>
                        <p class="ui-rwf__caption">{{ $t(report.slower ? "Typical time over the last 4 passed runs, compared with up to 20 runs before them." : "Usual time over the latest 20 passed runs, compared with the 20 before.") }}</p>
                        <div class="ui-rwf__scroll">
                            <table class="ui-rwf__table">
                                <thead>
                                    <tr>
                                        <th scope="col">{{ $t("Step") }}</th>
                                        <th scope="col" class="ui-rwf__num">{{ $t(report.slower ? "Last 4 runs" : "Usual now") }}</th>
                                        <th scope="col" class="ui-rwf__num">{{ $t(report.slower ? "Runs before" : "20 runs earlier") }}</th>
                                        <th scope="col">{{ $t("Change") }}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr v-for="step in report.steps" :key="step.name">
                                        <td class="ui-rwf__step">{{ step.name }}</td>
                                        <td class="ui-rwf__num">{{ duration(step.usualSeconds) }}</td>
                                        <td class="ui-rwf__num ui-rwf__muted">{{ duration(step.earlierSeconds) }}</td>
                                        <td>
                                            <span v-if="step.growth !== null" class="ui-rwf__change">
                                                <span
                                                    class="ui-rwf__change-bar"
                                                    :class="{ 'ui-rwf__change-bar--slow': isSlow(step) }"
                                                    :style="{ width: `${growthWidth(step)}%` }"
                                                    aria-hidden="true"
                                                />
                                                <span class="ui-rwf__num" :class="{ 'ui-rwf__tone--pending': isSlow(step) }">
                                                    {{ step.growth.toFixed(1) }}x
                                                </span>
                                                <span v-if="isSlow(step)" class="ui-rwf__tone--pending">{{ $t("Slow") }}</span>
                                            </span>
                                            <span v-else class="ui-rwf__muted">-</span>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <RecentRuns :runs="report.recent" :all-to="allRunsTo" :all-label="$t('All runs of this job')" />
                </div>
            </template>
        </div>
    </transition>
</template>

<script>
import RecentRuns from "../components/runners/RecentRuns.vue";
import RunnersNav from "../components/runners/RunnersNav.vue";
import RunScatter from "../components/runners/RunScatter.vue";
import runnerReport from "../mixins/runnerReport";
import { clockText, dayLabel, firstString, growthBar, percentText, perDay, pluralKey, repoTo, runDuration, SLOW_FACTOR, toQuery, usualShown } from "../util-runners";

const NOT_FOUND = "Workflow not found";

export default {
    name: "RunnerWorkflow",
    components: { RecentRuns, RunnersNav, RunScatter },
    mixins: [ runnerReport ],
    data() {
        return {
            reportEvent: "getCiWorkflow",
            pageBase: "/runners/workflows/view",
            dayChoices: [ 7, 30, 90 ],
            defaultDays: 30,
        };
    },
    computed: {
        /**
         * @returns {string} Repository, from the address
         */
        repo() {
            return firstString(this.$route.query.repo) ?? "";
        },

        /**
         * @returns {string} Workflow name from the address; GitHub can send an empty one, which is still a name
         */
        workflow() {
            return firstString(this.$route.query.workflow) ?? "";
        },

        /**
         * @returns {string} Job name, from the address
         */
        jobName() {
            return firstString(this.$route.query.job) ?? "";
        },

        reportKey() {
            return JSON.stringify([ this.repo, this.workflow, this.jobName ]);
        },

        /**
         * @returns {boolean} True when the server has no run of this job
         */
        notFound() {
            return !this.hasJob || this.error === NOT_FOUND;
        },

        /**
         * @returns {boolean} True when the address names a repository and a job; a workflow name may be empty
         */
        hasJob() {
            return this.repo !== "" && this.jobName !== "";
        },

        /**
         * @returns {string} The repository page address
         */
        repoTo() {
            return repoTo(this.repo);
        },

        /**
         * @returns {object} The Runs page filtered to this job
         */
        allRunsTo() {
            return { path: "/runners/runs",
                query: toQuery({ repo: this.repo,
                    job: { workflow: this.workflow,
                        job: this.jobName },
                    sort: "time",
                    dir: "desc",
                    page: 1 }) };
        },

        /**
         * @returns {?object} The longest run of the window, or null when the chart does not hold it
         */
        worst() {
            return this.report.points.find((p) => p.id === this.report.worstId) ?? null;
        },

        /**
         * @returns {string} When the longest run started
         */
        worstWhen() {
            return this.worst
                ? `${dayLabel(this.worst.startedAt, this.clock, this.$i18n?.locale, this.reportDays > 7)} ${clockText(this.worst.startedAt, this.clock)}`
                : "";
        },

        /**
         * @returns {string} "about n a day", or an empty string below one run a day
         */
        runsHint() {
            const n = perDay(this.report.runs, this.reportDays);
            return n === null ? "" : this.$t("about {n} a day", { n });
        },

        /**
         * @returns {?number} The usual time the tile and the reference line show: the baseline of the sentence when the job got slower
         */
        usual() {
            return usualShown(this.report.usualSeconds, this.report.slower);
        },

        /**
         * @returns {string} How much slower recent runs are, and the step that grew most when the server names one
         */
        slowerText() {
            const { value, detail } = this.report.slower;
            const first = this.$t("Recent runs take {value}x the usual time.", { value: value.toFixed(1) });
            if (!detail.step || !Number.isFinite(detail.stepRatio)) {
                return first;
            }
            return `${first} ${this.$t("The {step} step grew most, {ratio}x.", { step: detail.step,
                ratio: detail.stepRatio.toFixed(1) })}`;
        },
    },
    methods: {
        duration: runDuration,
        percent: percentText,

        pluralKey,

        /**
         * @returns {boolean} False when the address does not name a job: nothing to ask the server
         */
        canLoad() {
            return this.hasJob;
        },

        /**
         * @returns {object} The job, as the server names it
         */
        extraOptions() {
            return { repo: this.repo,
                workflowName: this.workflow,
                jobName: this.jobName };
        },

        /**
         * @param {{growth: ?number}} step Step from the server
         * @returns {boolean} True when the step takes more than the slow factor times its earlier time
         */
        isSlow(step) {
            return step.growth > SLOW_FACTOR;
        },

        /**
         * @param {{growth: number}} step Step from the server
         * @returns {number} Bar width in percent of its cell
         */
        growthWidth(step) {
            return growthBar(step.growth);
        },
    },
};
</script>

<style scoped>
.ui-rwf {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
    max-width: 100%;
}

.ui-rwf :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-rwf :deep(.ui-page-header__actions) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
}

.ui-rwf__title {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
}

.ui-rwf__title-text {
    min-width: 0;
    overflow-wrap: anywhere;
}

.ui-rwf__caption {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-rwf__meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
}

.ui-rwf__meta-link {
    color: var(--text-secondary);
}

.ui-rwf__meta-link:hover {
    color: var(--text-primary);
}

.ui-rwf__meta-link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-rwf__body {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
}

.ui-rwf__body[aria-busy="true"] {
    opacity: 0.6;
}

.ui-rwf__error {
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

.ui-rwf__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-rwf__slower {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
}

.ui-rwf__slower-icon {
    color: var(--color-pending);
}

.ui-rwf__tiles {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-3);
}

.ui-rwf__none {
    margin: 0;
    padding: var(--space-4);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-rwf__section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-rwf__heading {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-rwf__scroll {
    overflow-x: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-rwf__table {
    width: 100%;
    min-width: 34rem;
    border-collapse: collapse;
    font-size: var(--text-size-body-sm);
}

.ui-rwf__table th {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-size-caption);
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
    color: var(--text-secondary);
}

.ui-rwf__table td {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    vertical-align: middle;
}

.ui-rwf__table tbody tr:last-child td {
    border-bottom: 0;
}

.ui-rwf__table th.ui-rwf__num,
.ui-rwf__table td.ui-rwf__num {
    text-align: right;
}

.ui-rwf__num {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-rwf__step {
    overflow-wrap: anywhere;
}

.ui-rwf__muted {
    color: var(--text-secondary);
}

.ui-rwf__change {
    display: flex;
    align-items: center;
    gap: var(--space-2);
}

.ui-rwf__change-bar {
    display: block;
    flex: none;
    max-width: 8rem;
    height: 0.5rem;
    border-radius: 2px;
    background-color: var(--text-tertiary);
    opacity: 0.6;
}

.ui-rwf__change-bar--slow {
    background-color: var(--color-pending);
    opacity: 1;
}

.ui-rwf__tone--pending {
    color: var(--color-pending);
}

@media (max-width: 640px) {
    .ui-rwf__tiles {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}
</style>
