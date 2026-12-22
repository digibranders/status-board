<template>
    <div v-if="runs.length > 0 || schedule || regions" class="ui-extras">
        <AppCard v-if="runs.length > 0 || schedule">
            <h2 class="ui-extras__title">{{ $t("jobRuns") }}</h2>
            <p v-if="schedule" class="ui-extras__help">
                {{ $t("jobSchedule", { schedule: schedule.text, timezone: schedule.timezone }) }}
            </p>
            <p v-if="runs.length === 0" class="ui-extras__help">{{ $t("jobRunsEmpty") }}</p>
            <template v-else>
                <div class="ui-extras__bars" role="img" :aria-label="$t('jobRunsChart', { count: bars.length })">
                    <span
                        v-for="bar in bars"
                        :key="bar.id"
                        class="ui-extras__bar"
                        :class="{ 'ui-extras__bar--failed': bar.failed }"
                        :style="{ height: `${bar.height}%` }"
                        :title="bar.title"
                    />
                </div>
                <p class="ui-extras__help">{{ $t("jobRunsScale", { longest }) }}</p>
                <div class="ui-extras__scroll">
                    <table class="ui-extras__table">
                        <thead>
                            <tr>
                                <th scope="col">{{ $t("jobStarted") }}</th>
                                <th scope="col">{{ $t("Status") }}</th>
                                <th scope="col">{{ $t("jobRunTime") }}</th>
                                <th scope="col">{{ $t("Message") }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="run in runs.slice(0, 10)" :key="run.id">
                                <td>{{ time(run.startedAt) }}</td>
                                <td>{{ $t(`jobStatus_${run.status}`) }}</td>
                                <td class="ui-tabular">{{ runTime(run) }}</td>
                                <td>{{ run.message }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </template>
        </AppCard>

        <AppCard v-if="regions">
            <h2 class="ui-extras__title">{{ $t("regionTitle") }}</h2>
            <p class="ui-extras__help">{{ $t(regions.length > 0 ? "regionHelp" : "regionEmpty") }}</p>
            <table v-if="regions.length > 0" class="ui-extras__table">
                <thead>
                    <tr>
                        <th scope="col">{{ $t("Region") }}</th>
                        <th scope="col">{{ $t("regionAverage") }}</th>
                        <th scope="col">{{ $t("regionFailed") }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="row in regions" :key="row.region">
                        <td>{{ regionName(row.region) }}</td>
                        <td class="ui-tabular">{{ row.averageMs === null ? "-" : `${row.averageMs} ms` }}</td>
                        <td class="ui-tabular">{{ $t("regionFailedOf", { failed: row.failed, checks: row.checks }) }}</td>
                    </tr>
                </tbody>
            </table>
        </AppCard>
    </div>
</template>

<script>
import { shortDuration } from "../../util-duration";

const REGIONS = ["AF", "AS", "EU", "NA", "OC", "SA"];

export default {
    props: {
        monitorId: { type: Number, required: true },
    },
    data() {
        return { runs: [], schedule: null, regions: null };
    },
    computed: {
        finished() {
            return this.runs.filter((run) => run.durationMs !== null).toReversed();
        },
        slowest() {
            return Math.max(1, ...this.finished.map((run) => run.durationMs));
        },
        longest() {
            return this.length(this.slowest);
        },
        bars() {
            return this.finished.map((run) => ({
                id: run.id,
                failed: run.status === "failed",
                height: Math.max(4, (run.durationMs / this.slowest) * 100),
                title: `${this.time(run.startedAt)}: ${this.length(run.durationMs)}, ${this.$t(`jobStatus_${run.status}`)}`,
            }));
        },
    },
    watch: {
        monitorId: "load",
    },
    mounted() {
        this.load();
        this.$root.getSocket().on("heartbeat", this.onHeartbeat);
    },
    beforeUnmount() {
        this.$root.getSocket().off("heartbeat", this.onHeartbeat);
    },
    methods: {
        load() {
            const id = this.monitorId;
            this.$root.getSocket().emit("getMonitorExtras", id, (res) => {
                if (id === this.monitorId && res.ok) {
                    this.runs = res.runs;
                    this.schedule = res.schedule;
                    this.regions = res.regions;
                }
            });
        },
        onHeartbeat({ monitorID }) {
            if (monitorID === this.monitorId && this.$root.monitorList[monitorID]?.type === "push") {
                this.load();
            }
        },
        time(at) {
            return this.$root.datetime(new Date(at));
        },
        length(ms) {
            return ms < 1000 ? `${ms} ms` : shortDuration(ms);
        },
        runTime(run) {
            return run.durationMs === null ? "-" : this.length(run.durationMs);
        },
        regionName(code) {
            return REGIONS.includes(code) ? this.$t(`region_${code}`) : code;
        },
    },
};
</script>

<style scoped>
.ui-extras {
    display: grid;
    gap: var(--space-4);
}

.ui-extras__title {
    margin: 0 0 var(--space-1);
    font-size: 1rem;
    font-weight: 600;
    color: var(--text-primary);
}

.ui-extras__help {
    margin: 0 0 var(--space-3);
    font-size: 0.8125rem;
    color: var(--text-secondary);
}

.ui-extras__bars {
    display: flex;
    align-items: flex-end;
    gap: 2px;
    height: 6rem;
    margin-bottom: var(--space-1);
}

.ui-extras__bar {
    flex: 0 1 1rem;
    min-width: 2px;
    border-radius: 4px 4px 0 0;
    background-color: var(--color-accent-500);
}

.ui-extras__bar--failed {
    background-color: var(--color-down);
}

.ui-extras__scroll {
    overflow-x: auto;
}

.ui-extras__table {
    width: 100%;
    font-size: 0.8125rem;
    color: var(--text-primary);
}

.ui-extras__table th {
    padding: var(--space-2) var(--space-3) var(--space-2) 0;
    font-weight: 500;
    text-align: left;
    color: var(--text-secondary);
}

.ui-extras__table td {
    padding: var(--space-2) var(--space-3) var(--space-2) 0;
    border-top: 1px solid var(--border-subtle);
    overflow-wrap: anywhere;
}
</style>
