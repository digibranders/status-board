<template>
    <transition name="slide-fade" appear>
        <div>
            <PageHeader :title="$t('Reports')">
                <template #actions>
                    <AppButton variant="secondary" :disabled="outages.length === 0" @click="download">
                        {{ $t("Download CSV") }}
                    </AppButton>
                </template>
            </PageHeader>

            <div class="ui-reports__filters">
                <SegmentedControl v-model="range" :label="$t('Period')" :options="ranges" />
                <template v-if="range === 'custom'">
                    <AppInput v-model="fromDate" type="date" :label="$t('From')" :max="toDate" />
                    <AppInput v-model="toDate" type="date" :label="$t('To')" :min="fromDate" />
                </template>
            </div>

            <Skeleton v-if="loading" height="20rem" />
            <EmptyState
                v-else-if="failed"
                icon="exclamation-circle"
                :title="$t('reportsFailed')"
            >
                <AppButton variant="secondary" @click="load">{{ $t("Try again") }}</AppButton>
            </EmptyState>
            <EmptyState
                v-else-if="outages.length === 0"
                icon="check-circle"
                :title="$t('reportsNoOutages')"
                :description="$t('reportsNoOutagesText')"
            />
            <template v-else>
                <p v-if="truncated" class="ui-reports__note">{{ $t("reportsTruncated") }}</p>
                <div class="ui-reports__tiles">
                    <StatTile :label="$t('Outages')" :value="summary.count" />
                    <StatTile :label="$t('reportsMtta')" :value="time(summary.mtta)" :hint="$t('reportsMttaHint')" />
                    <StatTile :label="$t('reportsMttr')" :value="time(summary.mttr)" :hint="$t('reportsMttrHint')" />
                    <StatTile :label="$t('reportsMtbf')" :value="time(summary.mtbf)" :hint="$t('reportsMtbfHint')" />
                </div>

                <section class="ui-reports__panel">
                    <h2>{{ $t("reportsWhen") }}</h2>
                    <div class="ui-reports__scroll">
                        <table class="ui-reports__heat">
                            <thead>
                                <tr>
                                    <th><span class="visually-hidden">{{ $t("Day") }}</span></th>
                                    <th v-for="hour in 24" :key="hour" scope="col">
                                        {{ (hour - 1) % 3 === 0 ? hour - 1 : "" }}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="(row, day) in summary.heatmap" :key="day">
                                    <th scope="row">{{ weekday(day) }}</th>
                                    <td
                                        v-for="(count, hour) in row"
                                        :key="hour"
                                        :style="{ '--heat': `${heat(count)}%` }"
                                        :title="$t('reportsCell', { day: weekday(day), hour, count })"
                                    >
                                        {{ count || "" }}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </section>

                <section class="ui-reports__panel">
                    <h2>{{ $t("reportsNoisiest") }}</h2>
                    <table class="ui-reports__table">
                        <thead>
                            <tr>
                                <th>{{ $t("Monitor") }}</th>
                                <th>{{ $t("Outages") }}</th>
                                <th>{{ $t("Downtime") }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="monitor in summary.monitors.slice(0, 10)" :key="monitor.monitorId">
                                <td>
                                    <router-link :to="`/dashboard/${monitor.monitorId}`">{{ monitor.name }}</router-link>
                                </td>
                                <td class="ui-tabular">{{ monitor.count }}</td>
                                <td class="ui-tabular">{{ time(monitor.downMs) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </section>
            </template>

            <section v-if="reports.length > 0" class="ui-reports__panel">
                <h2>{{ $t("reportsPromises") }}</h2>
                <table class="ui-reports__table">
                    <thead>
                        <tr>
                            <th>{{ $t("Brand") }}</th>
                            <th>{{ $t("Uptime") }}</th>
                            <th>{{ $t("Target") }}</th>
                            <th>{{ $t("reportsLeft") }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="report in reports" :key="report.id">
                            <td>
                                <a :href="`/report/${report.token}`" target="_blank" rel="noopener">{{ report.brand }}</a>
                            </td>
                            <td class="ui-tabular">{{ uptime(report.promise?.uptime) || $t("None") }}</td>
                            <td class="ui-tabular">{{ report.target }}%</td>
                            <td class="ui-tabular">
                                <template v-if="report.promise">
                                    {{ report.promise.met ? time(report.promise.leftMs) : $t("reportsUsedUp") }}
                                </template>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </section>
        </div>
    </transition>
</template>

<script>
import dayjs from "dayjs";
import errors from "../mixins/errors";
import { shortDuration, uptimeText } from "../util-duration";
import { outagesCsv, summarizeOutages } from "../util-outage-stats";

export default {
    mixins: [errors],
    data() {
        return {
            range: "30",
            fromDate: dayjs().subtract(30, "day").format("YYYY-MM-DD"),
            toDate: dayjs().format("YYYY-MM-DD"),
            period: { from: 0, to: 0 },
            loading: true,
            failed: false,
            truncated: false,
            outages: [],
            reports: [],
        };
    },
    computed: {
        ranges() {
            return [
                ...["7", "30", "90"].map((days) => ({ value: days, label: this.$t("reportsDays", { days }) })),
                { value: "custom", label: this.$t("Custom") },
            ];
        },
        summary() {
            return summarizeOutages(this.outages, this.period.from, this.period.to);
        },
        busiest() {
            return Math.max(1, ...this.summary.heatmap.flat());
        },
    },
    watch: {
        range: "load",
        fromDate: "load",
        toDate: "load",
    },
    mounted() {
        this.load();
        this.callErrors("getBrandReports")
            .then((res) => (this.reports = res.reports))
            .catch(() => {});
    },
    methods: {
        async load() {
            const custom = this.range === "custom";
            if (custom && (!this.fromDate || !this.toDate)) {
                return;
            }
            const now = Date.now();
            const period = custom
                ? {
                      from: dayjs(this.fromDate).valueOf(),
                      to: Math.min(now, dayjs(this.toDate).add(1, "day").valueOf()),
                  }
                : { from: now - Number(this.range) * 86400000, to: now };
            this.period = period;
            this.failed = false;
            try {
                const res = await this.callErrors("getOutageReport", period.from, period.to);
                // The period may have changed while this one loaded
                if (this.period === period || this.period.from === period.from) {
                    this.outages = res.outages;
                    this.truncated = res.truncated;
                }
            } catch {
                this.failed = true;
            } finally {
                this.loading = false;
            }
        },
        time(ms) {
            return shortDuration(ms) || this.$t("None");
        },
        uptime(percent) {
            return uptimeText(percent);
        },
        weekday(index) {
            // 1 January 2024 was a Monday
            return dayjs("2024-01-01").add(index, "day").format("ddd");
        },
        heat(count) {
            return count === 0 ? 0 : 20 + Math.round((count / this.busiest) * 60);
        },
        download() {
            const url = URL.createObjectURL(new Blob([outagesCsv(this.outages)], { type: "text/csv" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = `outages-${dayjs(this.period.from).format("YYYY-MM-DD")}.csv`;
            link.click();
            URL.revokeObjectURL(url);
        },
    },
};
</script>

<style scoped>
.ui-reports__filters {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
}

.ui-reports__note {
    color: var(--text-secondary);
}

.ui-reports__tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: var(--space-3);
    margin-bottom: var(--space-4);
}

.ui-reports__panel {
    margin-bottom: var(--space-4);
    padding: var(--space-4);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-reports__panel h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-size-section);
    font-weight: 600;
}

.ui-reports__scroll {
    overflow-x: auto;
}

.ui-reports__heat {
    width: 100%;
    min-width: 40rem;
    border-spacing: 2px;
    border-collapse: separate;
    table-layout: fixed;
    font-size: var(--text-size-caption);
}

.ui-reports__heat th {
    font-weight: 400;
    text-align: left;
    color: var(--text-tertiary);
}

.ui-reports__heat td {
    height: 1.5rem;
    border-radius: 3px;
    text-align: center;
    color: var(--text-primary);
    background-color: color-mix(in srgb, var(--series-1) var(--heat), var(--surface-hover));
}

.ui-reports__table {
    width: 100%;
    font-size: var(--text-size-body);
}

.ui-reports__table th {
    padding: 0 var(--space-3) var(--space-2) 0;
    font-size: var(--text-size-caption);
    font-weight: 500;
    text-align: left;
    color: var(--text-tertiary);
}

.ui-reports__table td {
    padding: var(--space-2) var(--space-3) var(--space-2) 0;
    border-top: 1px solid var(--border-subtle);
}
</style>
