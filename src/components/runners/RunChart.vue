<template>
    <div class="ui-run-chart">
        <ul class="ui-run-chart__legend">
            <li class="ui-run-chart__key">
                <span class="ui-run-chart__swatch ui-run-chart__swatch--cpu" aria-hidden="true" />
                {{ $t("CPU") }}
            </li>
            <li class="ui-run-chart__key">
                <span class="ui-run-chart__swatch ui-run-chart__swatch--mem" aria-hidden="true" />
                {{ $t("Memory") }}
            </li>
            <li v-if="hasMemory" class="ui-run-chart__key">
                <span class="ui-run-chart__swatch ui-run-chart__swatch--limit" aria-hidden="true" />
                {{ $t("80% memory") }}
            </li>
        </ul>
        <div class="ui-run-chart__stage">
            <Line
                :key="themeKey"
                :data="chartData"
                :options="chartOptions"
                :plugins="chartPlugins"
                role="img"
                :aria-label="ariaSummary"
            />
        </div>
    </div>
</template>

<script>
import {
    Chart,
    Filler,
    LinearScale,
    LineController,
    LineElement,
    PointElement,
    TimeScale,
    Tooltip,
} from "chart.js";
import "chartjs-adapter-dayjs-4";
import { Line } from "vue-chartjs";
import { HEAVY_PERCENT } from "../../util-runners";

Chart.register(LineController, LineElement, PointElement, TimeScale, LinearScale, Tooltip, Filler);

/**
 * Convert a CSS hex color into an rgba string with the given alpha.
 * @param {string} rawColor Resolved CSS color value
 * @param {number} alpha Opacity from 0 to 1
 * @returns {string} RGBA color, or the input when it is not a six digit hex
 */
function withAlpha(rawColor, alpha) {
    const color = (rawColor || "").trim();
    const match = color.match(/^#([0-9a-f]{6})$/i);
    if (!match) {
        return color;
    }
    const n = parseInt(match[1], 16);
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * Read a CSS custom property from document.body so light and dark overrides apply.
 * @param {string} name CSS variable name
 * @returns {string} Resolved CSS value
 */
function readToken(name) {
    if (typeof window === "undefined" || !document.body) {
        return "";
    }
    return getComputedStyle(document.body).getPropertyValue(name).trim();
}

export default {
    name: "RunChart",
    components: { Line },
    props: {
        /** [ts in unix seconds, cpu in thousandths of a core, mem in bytes][] in time order */
        samples: {
            type: Array,
            default: () => [],
        },
        cpuCount: {
            type: Number,
            default: null,
        },
        memTotal: {
            type: Number,
            default: null,
        },
        /** Start of the x axis, unix seconds */
        from: {
            type: Number,
            required: true,
        },
        /** End of the x axis, unix seconds */
        to: {
            type: Number,
            required: true,
        },
    },
    emits: [ "area" ],
    data() {
        return {
            themeKey: 0,
            themeObserver: null,
            reducedMotion: false,
            motionQuery: null,
            motionHandler: null,
        };
    },
    computed: {
        /**
         * @returns {boolean} True when memory can be drawn as a percent
         */
        hasMemory() {
            return this.memTotal > 0;
        },

        /**
         * Samples as chart points. A missing number leaves a gap.
         * @returns {{cpu: Array<{x: number, y: ?number}>, mem: Array<{x: number, y: ?number}>}} Points
         */
        points() {
            const cpu = [];
            const mem = [];
            for (const sample of this.samples) {
                if (!Array.isArray(sample) || !Number.isFinite(sample[0])) {
                    continue;
                }
                // A sample's 30 second bucket can reach past the run, so it sits at the nearest edge
                const x = Math.min(Math.max(sample[0], this.from), this.to) * 1000;
                cpu.push({
                    x,
                    y: this.cpuCount > 0 && Number.isFinite(sample[1]) ? (sample[1] / (this.cpuCount * 1000)) * 100 : null,
                });
                mem.push({
                    x,
                    y: this.hasMemory && Number.isFinite(sample[2]) ? (sample[2] / this.memTotal) * 100 : null,
                });
            }
            return { cpu, mem };
        },

        /**
         * @returns {string} Sentence for the canvas, the tiles and steps table carry the same facts
         */
        ariaSummary() {
            const peak = (list) => {
                const values = list.map((p) => p.y).filter((y) => Number.isFinite(y));
                return values.length ? `${Math.round(Math.max(...values))}%` : "-";
            };
            return this.$t("runChartSummary", { cpu: peak(this.points.cpu), mem: peak(this.points.mem) });
        },

        /**
         * Token colors, read again when the theme changes.
         * @returns {object} Resolved colors and fonts
         */
        palette() {
            void this.themeKey;
            return {
                cpu: readToken("--series-1"),
                mem: readToken("--series-2"),
                limit: readToken("--text-secondary"),
                grid: readToken("--border-subtle"),
                ticks: readToken("--text-tertiary"),
                tooltipBg: readToken("--surface-overlay"),
                tooltipBorder: readToken("--border-overlay"),
                tooltipText: readToken("--text-primary"),
                fontMono: readToken("--font-mono"),
            };
        },

        /**
         * @returns {object} Chart.js data: CPU, memory and the dashed 80 percent line
         */
        chartData() {
            const colors = this.palette;
            const datasets = [
                {
                    label: this.$t("CPU"),
                    data: this.points.cpu,
                    borderColor: colors.cpu,
                    backgroundColor: withAlpha(colors.cpu, 0.12),
                    borderWidth: 2,
                    fill: "origin",
                    tension: 0.2,
                    pointRadius: this.points.cpu.length < 2 ? 3 : 0,
                    pointHoverRadius: 4,
                    spanGaps: false,
                },
                {
                    label: this.$t("Memory"),
                    data: this.points.mem,
                    borderColor: colors.mem,
                    borderWidth: 2,
                    borderDash: [ 1, 4 ],
                    borderCapStyle: "round",
                    tension: 0.2,
                    pointRadius: this.points.mem.length < 2 ? 3 : 0,
                    pointHoverRadius: 4,
                    spanGaps: false,
                },
            ];
            if (this.hasMemory) {
                datasets.push({
                    label: this.$t("80% memory"),
                    data: [
                        { x: this.from * 1000, y: HEAVY_PERCENT },
                        { x: this.to * 1000, y: HEAVY_PERCENT },
                    ],
                    borderColor: colors.limit,
                    borderWidth: 1.5,
                    borderDash: [ 6, 4 ],
                    pointRadius: 0,
                    pointHoverRadius: 0,
                });
            }
            return { datasets };
        },

        /**
         * @returns {object} Chart.js options, with the x axis pinned to the run
         */
        chartOptions() {
            const colors = this.palette;
            const tick = { color: colors.ticks, font: { family: colors.fontMono, size: 11 } };
            return {
                responsive: true,
                maintainAspectRatio: false,
                animation: this.reducedMotion ? false : { duration: 180 },
                interaction: { mode: "index", axis: "x", intersect: false },
                scales: {
                    x: {
                        type: "time",
                        min: this.from * 1000,
                        max: this.to * 1000,
                        time: {
                            tooltipFormat: "YYYY-MM-DD HH:mm:ss",
                            displayFormats: { second: "HH:mm:ss", minute: "HH:mm", hour: "HH:mm" },
                        },
                        ticks: { ...tick, maxRotation: 0, autoSkipPadding: 24 },
                        grid: { color: colors.grid },
                        border: { display: false },
                    },
                    y: {
                        min: 0,
                        max: 100,
                        ticks: { ...tick, maxTicksLimit: 5, callback: (value) => `${value}%` },
                        grid: { color: colors.grid },
                        border: { display: false },
                    },
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        // The 80 percent line is a guide, not a reading
                        filter: (item) => item.datasetIndex < 2,
                        backgroundColor: colors.tooltipBg,
                        borderColor: colors.tooltipBorder,
                        borderWidth: 1,
                        titleColor: colors.tooltipText,
                        bodyColor: colors.tooltipText,
                        padding: 10,
                        titleFont: { family: colors.fontMono, size: 11, weight: "normal" },
                        bodyFont: { family: colors.fontMono, size: 12 },
                        callbacks: {
                            label: (item) => (Number.isFinite(item.parsed.y) ? `${item.dataset.label}: ${item.parsed.y.toFixed(0)}%` : ""),
                        },
                    },
                },
            };
        },
    },
    created() {
        let lastLeft = -1;
        let lastRight = -1;
        // One array for good, a new one would build the chart again
        this.chartPlugins = [
            {
                id: "runArea",
                afterLayout: (chart) => {
                    const left = Math.round(chart.chartArea.left);
                    const right = Math.round(chart.width - chart.chartArea.right);
                    if (left !== lastLeft || right !== lastRight) {
                        lastLeft = left;
                        lastRight = right;
                        this.$emit("area", { left, right });
                    }
                },
            },
        ];
    },
    mounted() {
        if (typeof window !== "undefined" && window.matchMedia) {
            this.motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
            this.reducedMotion = this.motionQuery.matches;
            this.motionHandler = (event) => {
                this.reducedMotion = event.matches;
            };
            this.motionQuery.addEventListener?.("change", this.motionHandler);
        }
        if (typeof MutationObserver !== "undefined" && document.body) {
            this.themeObserver = new MutationObserver(() => {
                this.themeKey++;
            });
            this.themeObserver.observe(document.body, { attributes: true, attributeFilter: [ "class" ] });
        }
    },
    beforeUnmount() {
        // vue-chartjs destroys the Chart instance when the Line component unmounts
        this.themeObserver?.disconnect();
        this.themeObserver = null;
        if (this.motionQuery && this.motionHandler) {
            this.motionQuery.removeEventListener?.("change", this.motionHandler);
        }
    },
};
</script>

<style scoped>
.ui-run-chart {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
}

.ui-run-chart__legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-run-chart__key {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
}

.ui-run-chart__swatch {
    width: 1rem;
    border-top: 2px solid var(--series-1);
}

.ui-run-chart__swatch--mem {
    border-top: 2px dotted var(--series-2);
}

.ui-run-chart__swatch--limit {
    border-top: 2px dashed var(--text-secondary);
}

.ui-run-chart__stage {
    position: relative;
    width: 100%;
    height: 13rem;
}
</style>
