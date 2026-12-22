<template>
    <div class="ui-smetric">
        <UsageChart
            v-if="modelValue.serverId && chart"
            :title="chart.title"
            :caption="$t('serverMetricChartCaption')"
            :points="points"
            :unit="chart.unit"
            :max="chart.max"
            :loading="loading"
            :error="error"
            @retry="load"
        />
        <AppSelect
            :model-value="modelValue.serverId || null"
            :label="$t('Server')"
            :placeholder="$t('serverMetricChoose')"
            :options="servers.map(({ id, name }) => ({ value: id, label: name }))"
            @update:model-value="pickServer"
        />
        <p v-if="servers.length === 0 && loaded" class="ui-smetric__help">{{ $t("serverMetricNoServer") }}</p>
        <AppSelect
            :model-value="modelValue.metric"
            :label="$t('serverMetricWhat')"
            :options="metricOptions"
            @update:model-value="change({ metric: $event, limit: defaults[$event] })"
        />
        <AppInput
            :model-value="modelValue.limit"
            type="number"
            min="1"
            :max="modelValue.metric === 'disk_days' ? 365 : 100"
            step="1"
            required
            :label="$t(`serverMetricLimit-${modelValue.metric}`)"
            @update:model-value="change({ limit: Number($event) })"
        />
        <AppInput
            v-if="averaged"
            :model-value="modelValue.minutes"
            type="number"
            min="1"
            max="60"
            step="1"
            required
            :label="$t('serverMetricMinutes')"
            :help="$t('serverMetricMinutesHelp')"
            @update:model-value="change({ minutes: Number($event) })"
        />
    </div>
</template>

<script>
import serversMixin from "../../mixins/servers";
import UsageChart from "../servers/UsageChart.vue";

export default {
    components: { UsageChart },
    mixins: [serversMixin],
    props: {
        /** Options of the monitor, see server/monitors/options.js */
        modelValue: { type: Object, required: true },
    },
    emits: ["update:modelValue", "named"],
    data() {
        return { servers: [], loaded: false, facts: {}, rows: [], loading: false, error: "" };
    },
    computed: {
        averaged() {
            return ["cpu", "memory", "swap"].includes(this.modelValue.metric);
        },
        metricOptions() {
            return Object.keys(this.defaults).map((value) => ({ value, label: this.$t(`serverMetric-${value}`) }));
        },
        /** @returns {?object} What the chart above the form shows, null when there is nothing to draw */
        chart() {
            const percent = { unit: "percent", max: 100 };
            const { cpu_count: cores, mem_total: memory } = this.facts;
            return {
                cpu: { title: this.$t("CPU"), value: (row) => (cores ? row.cpu / (cores * 10) : null), ...percent },
                memory: {
                    title: this.$t("Memory"),
                    value: (row) => (memory ? (row.mem / memory) * 100 : null),
                    ...percent,
                },
                disk: { title: this.$t("Disk used"), value: this.diskPercent, ...percent },
                disk_days: { title: this.$t("Disk used"), value: this.diskPercent, ...percent },
            }[this.modelValue.metric];
        },
        points() {
            return this.rows.map((row) => ({ ts: row.ts, value: this.chart.value(row) }));
        },
    },
    created() {
        // Limits that suit most servers
        this.defaults = { cpu: 90, memory: 90, swap: 80, disk: 85, disk_days: 14, findings: 1 };
    },
    async mounted() {
        try {
            this.servers = (await this.callServers("getFleet")).servers;
        } catch {
            // callServers told the user
        }
        this.loaded = true;
        this.nameMonitor();
        this.load();
    },
    methods: {
        diskPercent(row) {
            return row.diskTotal ? (row.diskUsed / row.diskTotal) * 100 : null;
        },
        change(fields) {
            this.$emit("update:modelValue", { ...this.modelValue, ...fields });
        },
        async pickServer(serverId) {
            this.change({ serverId });
            await this.$nextTick();
            this.nameMonitor();
            this.load();
        },
        nameMonitor() {
            const server = this.servers.find(({ id }) => id === this.modelValue.serverId);
            if (server) {
                this.$emit("named", server.name);
            }
        },
        async load() {
            const { serverId } = this.modelValue;
            if (!serverId) {
                return;
            }
            this.loading = true;
            this.error = "";
            try {
                const [{ server }, series] = await Promise.all([
                    this.callServers("getServer", serverId),
                    this.callServers("getServerSeries", serverId, { scope: 0, range: "7d" }),
                ]);
                // Another server may have been picked meanwhile
                if (serverId === this.modelValue.serverId) {
                    this.facts = server.facts ?? {};
                    this.rows = series.points;
                }
            } catch (e) {
                this.error = e.message;
            }
            this.loading = false;
        },
    },
};
</script>

<style scoped>
.ui-smetric {
    display: grid;
    gap: var(--space-4);
    margin-block: var(--space-4);
}

.ui-smetric__help {
    margin: 0;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}
</style>
