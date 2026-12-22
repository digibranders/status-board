<template>
    <transition name="slide-fade" appear>
        <div class="ui-rcap">
            <PageHeader :title="$t('Runners')" />

            <RunnersNav />

            <template v-if="loading">
                <Skeleton height="2.5rem" />
                <Skeleton height="5rem" />
                <Skeleton height="13rem" />
            </template>

            <div v-else-if="error" class="ui-rcap__error" role="alert">
                <span class="ui-rcap__error-text">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    {{ error }}
                </span>
                <AppButton size="sm" variant="secondary" @click="load()">
                    {{ $t("Try again") }}
                </AppButton>
            </div>

            <template v-else-if="report">
                <div class="ui-rcap__bar">
                    <SegmentedControl
                        :model-value="days"
                        :options="dayOptions"
                        :label="$t('Range')"
                        @update:model-value="setDays"
                    />
                </div>

                <EmptyState
                    v-if="report.totalRuns === 0"
                    icon="play"
                    :title="$t('No runs in this range')"
                    :description="$t('runsInRangeEmptyText')"
                />

                <template v-else>
                    <div class="ui-rcap__tiles" :aria-busy="busy">
                        <StatTile
                            :label="$t('Runner busy')"
                            :value="busyPercent"
                            :hint="$t('{busy} of {window}', { busy: duration(report.busySeconds), window: duration(report.windowSeconds) })"
                        />
                        <router-link to="/runners/runs?flag=waited" class="ui-rcap__tile-link">
                            <StatTile
                                :label="$t('Jobs that waited over 2 min')"
                                :value="String(report.waitedCount)"
                                :tone="report.waitedCount > 0 ? 'pending' : ''"
                                :hint="waitedHint"
                            />
                        </router-link>
                        <StatTile :label="$t('Peak hour')" :value="peakValue" :hint="peakHint" />
                    </div>

                    <BusyHeatmap :folded="folded" :days="days" />
                </template>
            </template>
        </div>
    </transition>
</template>

<script>
import BusyHeatmap from "../components/runners/BusyHeatmap.vue";
import RunnersNav from "../components/runners/RunnersNav.vue";
import runnerReport from "../mixins/runnerReport";
import { foldHours, percentText, runDuration } from "../util-runners";

const DAY_KEYS = [
    "weekdayShortMon",
    "weekdayShortTue",
    "weekdayShortWed",
    "weekdayShortThu",
    "weekdayShortFri",
    "weekdayShortSat",
    "weekdayShortSun",
];

export default {
    name: "RunnerCapacity",
    components: { BusyHeatmap, RunnersNav },
    mixins: [ runnerReport ],
    data() {
        return { reportEvent: "getCiCapacity" };
    },
    computed: {
        /**
         * The hours on the viewer's own clock.
         * @returns {{grid: number[][], waited: boolean[][], peak: ?object}} Folded week
         */
        folded() {
            return foldHours(this.report?.hours ?? [], -new Date().getTimezoneOffset());
        },

        /**
         * @returns {string} Share of the window the runner was busy
         */
        busyPercent() {
            const { busySeconds, windowSeconds } = this.report;
            return windowSeconds > 0 ? percentText((busySeconds / windowSeconds) * 100) : "-";
        },

        /**
         * @returns {string} Second line of the waited tile
         */
        waitedHint() {
            const { totalRuns, longestWaitSeconds, waitedCount } = this.report;
            const base = this.$t("of {total} runs", { total: totalRuns });
            return waitedCount > 0 ? `${base}, ${this.$t("longest {time}", { time: runDuration(longestWaitSeconds) })}` : base;
        },

        /**
         * @returns {string} The busiest local hour, such as "Tue 10:00"
         */
        peakValue() {
            const peak = this.folded.peak;
            return peak ? `${this.$t(DAY_KEYS[peak.day])} ${String(peak.hour).padStart(2, "0")}:00` : "-";
        },

        /**
         * @returns {string} Busy time in the peak hour
         */
        peakHint() {
            const peak = this.folded.peak;
            if (!peak) {
                return "";
            }
            const min = Math.round(peak.busySeconds / 60);
            return this.days > 7
                ? this.$t("busy {min} min in total over the weeks shown", { min })
                : this.$t("busy {min} of 60 min", { min });
        },
    },
    methods: {
        /**
         * The hours are asked for on the viewer's own clock.
         * @returns {{offsetMinutes: number}} Minutes east of UTC
         */
        extraOptions() {
            return { offsetMinutes: -new Date().getTimezoneOffset() };
        },

        /**
         * @param {?number} value Seconds
         * @returns {string} Compact duration, or a dash when unknown
         */
        duration(value) {
            return runDuration(value);
        },
    },
};
</script>

<style scoped>
.ui-rcap {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
    max-width: 100%;
}

.ui-rcap :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-rcap__error {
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

.ui-rcap__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-rcap__bar {
    display: flex;
    justify-content: flex-end;
}

.ui-rcap__tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
    gap: var(--space-3);
}

.ui-rcap__tiles[aria-busy="true"] {
    opacity: 0.6;
}

.ui-rcap__tile-link {
    display: block;
    min-width: 0;
    border-radius: var(--radius-panel);
    color: inherit;
    text-decoration: none;
}

.ui-rcap__tile-link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}
</style>
