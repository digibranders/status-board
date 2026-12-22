<template>
    <main class="ui-brand-report">
        <Skeleton v-if="loading" height="24rem" />
        <EmptyState v-else-if="!report" icon="search" :title="error" />
        <template v-else>
            <header>
                <h1>{{ $t("clientReportTitle", { brand: report.brand }) }}</h1>
                <p>{{ monthName }}{{ report.finished ? "" : ` ${$t("clientReportSoFar")}` }}</p>
                <div class="ui-brand-report__actions">
                    <AppButton variant="secondary" size="sm" @click="move(-1)">{{ $t("Previous month") }}</AppButton>
                    <AppButton v-if="report.finished" variant="secondary" size="sm" @click="move(1)">
                        {{ $t("Next month") }}
                    </AppButton>
                    <AppButton variant="primary" size="sm" @click="print">{{ $t("clientReportPrint") }}</AppButton>
                </div>
            </header>

            <p class="ui-brand-report__verdict">
                <font-awesome-icon v-if="report.promise" :icon="report.promise.met ? 'check-circle' : 'times-circle'" />
                {{ verdict }}
            </p>

            <dl v-if="report.promise" class="ui-brand-report__facts">
                <div>
                    <dt>{{ $t("Uptime") }}</dt>
                    <dd>{{ uptime(report.promise.uptime) }}</dd>
                </div>
                <div>
                    <dt>{{ $t("Target") }}</dt>
                    <dd>{{ report.target }}%</dd>
                </div>
                <div>
                    <dt>{{ $t("Downtime") }}</dt>
                    <dd>{{ time(report.promise.downMs) }}</dd>
                </div>
                <div v-if="report.errors">
                    <dt>{{ $t("clientReportErrorsFixed") }}</dt>
                    <dd>{{ report.errors.fixed }}</dd>
                </div>
            </dl>

            <section>
                <h2>{{ $t("Outages") }}</h2>
                <p v-if="report.outages.length === 0">{{ $t("clientReportNoOutages") }}</p>
                <ul v-else class="ui-brand-report__outages">
                    <li v-for="outage in report.outages" :key="outage.start">
                        <strong>{{ clock(outage.start) }}, {{ time(outage.end - outage.start) }}</strong>
                        <span v-if="outage.ongoing"> ({{ $t("Ongoing") }})</span>
                        <div>{{ outage.services.join(", ") }}</div>
                        <div class="ui-brand-report__cause">{{ outage.cause }}</div>
                    </li>
                </ul>
            </section>

            <section>
                <h2>{{ $t("Services") }}</h2>
                <table>
                    <thead>
                        <tr>
                            <th>{{ $t("Service") }}</th>
                            <th>{{ $t("Uptime") }}</th>
                            <th>{{ $t("clientReportResponse") }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="service in report.services" :key="service.name">
                            <td>{{ service.name }}</td>
                            <td>{{ uptime(service.uptime) || $t("clientReportNotChecked") }}</td>
                            <td>{{ service.responseMs === null ? "" : `${service.responseMs} ms` }}</td>
                        </tr>
                    </tbody>
                </table>
            </section>

            <section v-if="report.expiries.length > 0">
                <h2>{{ $t("clientReportRenewals") }}</h2>
                <table>
                    <tbody>
                        <tr v-for="item in report.expiries" :key="item.kind + item.name">
                            <td>{{ item.name }}</td>
                            <td>{{ $t(item.kind === "domain" ? "clientReportDomain" : "clientReportCertificate") }}</td>
                            <td>{{ day(item.at) }}</td>
                        </tr>
                    </tbody>
                </table>
            </section>

            <footer>{{ $t("clientReportMethod", { timezone: report.timezone }) }}</footer>
        </template>
    </main>
</template>

<script>
import axios from "axios";
import dayjs from "dayjs";
import { shortDuration, uptimeText } from "../util-duration";

export default {
    data() {
        return { loading: true, report: null, error: "" };
    },
    computed: {
        monthName() {
            return dayjs(`${this.report.month}-01`).format("MMMM YYYY");
        },
        verdict() {
            const { promise, target, finished } = this.report;
            if (!promise) {
                return this.$t("clientReportNoData");
            }
            // Uptime so far can be under the target while the downtime still fits in what the whole month allows
            if (!finished) {
                return this.$t(promise.met ? "clientReportOnTrack" : "clientReportMissedEarly", { target });
            }
            return this.$t(promise.met ? "clientReportMet" : "clientReportMissed", { target });
        },
    },
    watch: {
        "$route.query.month": "load",
    },
    mounted() {
        this.load();
    },
    methods: {
        async load() {
            try {
                const res = await axios.get(`/api/brand-report/${encodeURIComponent(this.$route.params.token)}`, {
                    params: { month: this.$route.query.month },
                });
                this.report = res.data.report;
                document.title = this.$t("clientReportTitle", { brand: this.report.brand });
            } catch (error) {
                this.report = null;
                this.error = error.response?.data?.msg ?? this.$t("pageRequestFailed");
            } finally {
                this.loading = false;
            }
        },
        move(step) {
            const month = dayjs(`${this.report.month}-01`).add(step, "month").format("YYYY-MM");
            this.$router.push({ query: { month } });
        },
        print() {
            window.print();
        },
        time(ms) {
            return shortDuration(ms);
        },
        uptime(percent) {
            return uptimeText(percent);
        },
        // In the time zone of the report, not of the reader
        clock(ms) {
            return new Intl.DateTimeFormat(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: this.report.timezone,
            }).format(ms);
        },
        day(text) {
            return dayjs(text).format("D MMM YYYY");
        },
    },
};
</script>

<style scoped>
.ui-brand-report {
    max-width: 46rem;
    margin: 0 auto;
    padding: var(--space-6) var(--space-4);
}

.ui-brand-report h1 {
    margin: 0;
    font-size: var(--text-size-page);
    font-weight: 600;
}

.ui-brand-report h2 {
    margin: var(--space-6) 0 var(--space-3);
    font-size: var(--text-size-section);
    font-weight: 600;
}

.ui-brand-report header p {
    margin: var(--space-1) 0 var(--space-3);
    color: var(--text-secondary);
}

.ui-brand-report__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
}

.ui-brand-report__verdict {
    margin: var(--space-5) 0;
    font-size: 1.125rem;
    font-weight: 500;
}

.ui-brand-report__facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
    gap: var(--space-4);
    margin: 0;
}

.ui-brand-report__facts dt {
    font-size: var(--text-size-caption);
    font-weight: 400;
    color: var(--text-secondary);
}

.ui-brand-report__facts dd {
    margin: 0;
    font-size: var(--text-size-stat);
    font-variant-numeric: tabular-nums;
}

.ui-brand-report__outages {
    display: grid;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-brand-report__cause {
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-brand-report table {
    width: 100%;
    font-variant-numeric: tabular-nums;
}

.ui-brand-report th {
    font-size: var(--text-size-caption);
    font-weight: 500;
    text-align: left;
    color: var(--text-secondary);
}

.ui-brand-report td {
    padding: var(--space-2) var(--space-3) var(--space-2) 0;
    border-top: 1px solid var(--border-subtle);
}

.ui-brand-report footer {
    margin-top: var(--space-6);
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

@media print {
    .ui-brand-report {
        max-width: none;
        padding: 0;
    }

    .ui-brand-report__actions {
        display: none;
    }

    .ui-brand-report section {
        break-inside: avoid-page;
    }
}
</style>
