<template>
    <div class="ui-usage-chart">
        <div class="ui-usage-chart__header">
            <h3 class="ui-usage-chart__title">{{ title }}</h3>
            <span v-if="!loading && !error && latestLabel" class="ui-usage-chart__latest">
                {{ latestLabel }}
            </span>
        </div>

        <p
            v-if="caption || reserveCaption"
            class="ui-usage-chart__caption"
            :aria-hidden="!caption ? 'true' : undefined"
        >
            {{ caption }}
        </p>

        <div v-if="loading" class="ui-usage-chart__stage">
            <Skeleton height="100%" />
        </div>

        <div v-else-if="error" class="ui-usage-chart__stage ui-usage-chart__state" role="alert">
            <p class="ui-usage-chart__error-text">{{ errorMessage }}</p>
            <AppButton variant="secondary" size="sm" @click="$emit('retry')">
                {{ $t("Try again") }}
            </AppButton>
        </div>

        <div v-else-if="!hasData" class="ui-usage-chart__stage ui-usage-chart__state">
            <font-awesome-icon class="ui-usage-chart__empty-icon" icon="clock" aria-hidden="true" />
            <p class="ui-usage-chart__empty-text">{{ emptyText || $t("No data in this range yet") }}</p>
        </div>

        <div v-else class="ui-usage-chart__stage">
            <Line
                :key="themeKey"
                :data="chartData"
                :options="chartOptions"
                :plugins="chartPlugins"
                :aria-label="ariaSummary"
            />
        </div>

        <table v-if="!loading && !error && hasData" class="ui-usage-chart__sr-only">
            <caption>{{ title }}</caption>
            <thead>
                <tr>
                    <th scope="col">{{ $t("Time") }}</th>
                    <th scope="col">{{ $t("Value") }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="row in tableRows" :key="row.ts">
                    <td>{{ row.timeLabel }}</td>
                    <td>{{ row.valueLabel }}</td>
                </tr>
            </tbody>
        </table>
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
import { markerOptions, markersPlugin } from "../../util-chart-markers";
import {
    formatBytes,
    formatPercent,
    formatRate,
    summarise,
} from "../../util-servers";

Chart.register(
    LineController,
    LineElement,
    PointElement,
    TimeScale,
    LinearScale,
    Tooltip,
    Filler
);

const TWO_DAYS_MS = 2 * 86400 * 1000;

/**
 * Convert epoch seconds or milliseconds to milliseconds.
 * @param {number} ts Timestamp in seconds or milliseconds
 * @returns {number} Timestamp in milliseconds
 */
function toMs(ts) {
    return Math.abs(ts) < 1e12 ? ts * 1000 : ts;
}

/**
 * Convert a CSS hex or rgb color into an rgba string with the given alpha.
 * @param {string} rawColor Resolved CSS color value
 * @param {number} alpha Opacity from 0 to 1
 * @returns {string} RGBA color string
 */
function withAlpha(rawColor, alpha) {
    const color = (rawColor || "").trim();
    if (color.startsWith("#")) {
        let hex = color.slice(1);
        if (hex.length === 3) {
            hex = hex.split("").map((ch) => ch + ch).join("");
        }
        if (hex.length >= 6) {
            const r = parseInt(hex.slice(0, 2), 16);
            const g = parseInt(hex.slice(2, 4), 16);
            const b = parseInt(hex.slice(4, 6), 16);
            if ([ r, g, b ].every((n) => Number.isFinite(n))) {
                return `rgba(${r}, ${g}, ${b}, ${alpha})`;
            }
        }
    }
    const rgbMatch = color.match(/rgba?\(([^)]+)\)/i);
    if (rgbMatch) {
        const parts = rgbMatch[1].split(",").map((part) => parseFloat(part.trim()));
        if (parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n))) {
            return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${alpha})`;
        }
    }
    return color;
}

/**
 * Read a CSS custom property from document.body so light/dark overrides apply.
 * @param {string} name CSS variable name (for example "--color-accent-500")
 * @returns {string} Resolved CSS value
 */
function readToken(name) {
    if (typeof window === "undefined" || !document.body) {
        return "";
    }
    return getComputedStyle(document.body).getPropertyValue(name).trim();
}

/**
 * Format a timestamp into local short date/time text for the hidden table fallback.
 * @param {number} ms Timestamp in milliseconds
 * @returns {string} Formatted local timestamp
 */
function formatLocalTime(ms) {
    try {
        return new Date(ms).toLocaleString();
    } catch {
        return String(ms);
    }
}

// One array for good, a new one would build the chart again
const MARKER_PLUGINS = [markersPlugin];

export default {
    name: "UsageChart",
    components: { Line },
    props: {
        /** What changed, from getMarkers */
        markers: {
            type: Array,
            default: () => [],
        },
        title: {
            type: String,
            required: true,
        },
        points: {
            type: Array,
            default: () => [],
        },
        unit: {
            type: String,
            default: "percent",
            validator: (value) => [ "percent", "bytes", "rate", "number", "cores" ].includes(value),
        },
        emptyText: {
            type: String,
            default: "",
        },
        caption: {
            type: String,
            default: "",
        },
        reserveCaption: {
            type: Boolean,
            default: false,
        },
        max: {
            type: Number,
            default: null,
        },
        loading: {
            type: Boolean,
            default: false,
        },
        error: {
            type: [ String, Boolean ],
            default: false,
        },
    },
    emits: [ "retry" ],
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
         * Points normalized to millisecond timestamps and sorted ascending.
         * @returns {Array<{ts: number, value: number|null}>} Normalized points
         */
        normalizedPoints() {
            if (!Array.isArray(this.points)) {
                return [];
            }
            return this.points
                .filter((p) => p && Number.isFinite(p.ts))
                .map((p) => ({
                    ts: toMs(p.ts),
                    value: Number.isFinite(p.value) ? p.value : null,
                }))
                .sort((a, b) => a.ts - b.ts);
        },

        /**
         * Summary numbers (min, max, latest) for the series.
         * @returns {{min: number, max: number, latest: number}|null} Summary object or null
         */
        summary() {
            return summarise(this.normalizedPoints);
        },

        /**
         * Whether there is at least one finite point to plot.
         * @returns {boolean} True when chart data exists
         */
        hasData() {
            return this.summary !== null;
        },

        /**
         * Latest value formatted for display in the chart header.
         * @returns {string} Formatted latest value
         */
        latestLabel() {
            return this.summary ? this.formatValue(this.summary.latest) : "";
        },

        /**
         * Error message shown in the error state.
         * @returns {string} Localized error text
         */
        errorMessage() {
            return typeof this.error === "string" && this.error
                ? this.error
                : this.$t("Failed to load chart data");
        },

        /**
         * Accessible summary sentence for the chart canvas.
         * @returns {string} Translated aria-label text
         */
        ariaSummary() {
            if (!this.summary) {
                return this.title;
            }
            return this.$t("chartSummary", {
                min: this.formatValue(this.summary.min),
                max: this.formatValue(this.summary.max),
                latest: this.formatValue(this.summary.latest),
            });
        },

        /**
         * Last 12 valid rows for the visually hidden table fallback.
         * @returns {Array<{ts: number, timeLabel: string, valueLabel: string}>} Table rows
         */
        tableRows() {
            return this.normalizedPoints
                .filter((p) => Number.isFinite(p.value))
                .slice(-12)
                .map((p) => ({
                    ts: p.ts,
                    timeLabel: formatLocalTime(p.ts),
                    valueLabel: this.formatValue(p.value),
                }));
        },

        /**
         * Whether the chart spans 2 days or longer.
         * @returns {boolean} True for multi-day ranges
         */
        isLongRange() {
            const pts = this.normalizedPoints;
            if (pts.length < 2) {
                return false;
            }
            return pts[pts.length - 1].ts - pts[0].ts >= TWO_DAYS_MS;
        },

        /**
         * Theme token colors read when themeKey updates.
         * @returns {object} Resolved chart color tokens
         */
        palette() {
            // Reference themeKey so colors refresh when document.body class changes.
            void this.themeKey;
            const accent = readToken("--color-accent-500");
            return {
                accent,
                fill: withAlpha(accent, 0.14),
                grid: readToken("--border-subtle"),
                ticks: readToken("--text-tertiary"),
                tooltipBg: readToken("--surface-overlay"),
                tooltipBorder: readToken("--border-overlay"),
                tooltipText: readToken("--text-primary"),
                fontMono: readToken("--font-mono"),
                fontSans: readToken("--font-sans"),
            };
        },

        /**
         * Chart.js dataset configuration for the single line chart.
         * @returns {object} Chart.js data object
         */
        chartData() {
            const colors = this.palette;
            const validCount = this.normalizedPoints.filter((p) => Number.isFinite(p.value)).length;
            return {
                datasets: [
                    {
                        label: this.title,
                        data: this.normalizedPoints.map((p) => ({
                            x: p.ts,
                            y: p.value,
                        })),
                        borderColor: colors.accent,
                        backgroundColor: colors.fill,
                        borderWidth: 1.5,
                        fill: "origin",
                        tension: 0.25,
                        pointRadius: validCount < 2 ? 3 : 0,
                        pointHoverRadius: 4,
                        pointHoverBackgroundColor: colors.accent,
                        pointHoverBorderColor: colors.tooltipBg,
                        pointHoverBorderWidth: 1.5,
                        spanGaps: false,
                    },
                ],
            };
        },

        /**
         * Chart.js options configured with tokens, formatters, and reduced motion.
         * @returns {object} Chart.js options object
         */
        chartOptions() {
            const colors = this.palette;
            const yScale = {
                beginAtZero: true,
                ticks: {
                    color: colors.ticks,
                    font: {
                        family: colors.fontMono,
                        size: 11,
                    },
                    maxTicksLimit: 5,
                    callback: (value) => this.formatValue(Number(value)),
                },
                grid: {
                    color: colors.grid,
                    drawBorder: false,
                },
                border: {
                    display: false,
                },
            };
            if (Number.isFinite(this.max)) {
                yScale.max = this.max;
            }

            return {
                responsive: true,
                maintainAspectRatio: false,
                animation: this.reducedMotion ? false : { duration: 180 },
                interaction: {
                    mode: "nearest",
                    axis: "x",
                    intersect: false,
                },
                scales: {
                    x: {
                        type: "time",
                        time: {
                            unit: this.isLongRange ? "day" : undefined,
                            tooltipFormat: "YYYY-MM-DD HH:mm:ss",
                            displayFormats: {
                                minute: "HH:mm",
                                hour: this.isLongRange ? "MMM D" : "HH:mm",
                                day: "MMM D",
                                month: "MMM YYYY",
                            },
                        },
                        ticks: {
                            color: colors.ticks,
                            font: {
                                family: colors.fontMono,
                                size: 11,
                            },
                            maxRotation: 0,
                            autoSkipPadding: 24,
                        },
                        grid: {
                            color: colors.grid,
                            drawBorder: false,
                        },
                        border: {
                            display: false,
                        },
                    },
                    y: yScale,
                },
                plugins: {
                    markers: markerOptions(this.markers, this.$t),
                    legend: {
                        display: false,
                    },
                    tooltip: {
                        backgroundColor: colors.tooltipBg,
                        borderColor: colors.tooltipBorder,
                        borderWidth: 1,
                        titleColor: colors.tooltipText,
                        bodyColor: colors.tooltipText,
                        padding: 10,
                        displayColors: false,
                        titleFont: {
                            family: colors.fontMono,
                            size: 11,
                            weight: "normal",
                        },
                        bodyFont: {
                            family: colors.fontMono,
                            size: 12,
                            weight: "600",
                        },
                        callbacks: {
                            title: (items) => {
                                const ts = items[0]?.parsed?.x;
                                return Number.isFinite(ts) ? formatLocalTime(ts) : "";
                            },
                            label: (item) => this.formatValue(item.parsed.y),
                        },
                    },
                },
            };
        },
    },
    created() {
        this.chartPlugins = MARKER_PLUGINS;
    },
    mounted() {
        if (typeof window !== "undefined" && window.matchMedia) {
            this.motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
            this.reducedMotion = this.motionQuery.matches;
            this.motionHandler = (event) => {
                this.reducedMotion = event.matches;
            };
            if (this.motionQuery.addEventListener) {
                this.motionQuery.addEventListener("change", this.motionHandler);
            }
        }
        if (typeof MutationObserver !== "undefined" && document.body) {
            this.themeObserver = new MutationObserver(() => {
                this.themeKey++;
            });
            this.themeObserver.observe(document.body, {
                attributes: true,
                attributeFilter: [ "class" ],
            });
        }
    },
    beforeUnmount() {
        if (this.themeObserver) {
            this.themeObserver.disconnect();
            this.themeObserver = null;
        }
        if (this.motionQuery && this.motionHandler && this.motionQuery.removeEventListener) {
            this.motionQuery.removeEventListener("change", this.motionHandler);
        }
    },
    methods: {
        /**
         * Format a numeric value using the configured unit.
         * @param {number} value Metric value
         * @returns {string} Formatted metric string
         */
        formatValue(value) {
            if (this.unit === "cores") {
                if (!Number.isFinite(value) || value <= 0) {
                    return this.$t("serverCores", { count: "0" });
                }
                const cores = value / 1000;
                const formatted = cores < 1 ? cores.toFixed(2) : cores.toFixed(1);
                if (formatted === "1.0") {
                    return this.$t("serverCoresOne", { count: "1" });
                }
                return this.$t("serverCores", { count: formatted });
            }
            if (this.unit === "bytes") {
                return formatBytes(value);
            }
            if (this.unit === "rate") {
                return formatRate(value);
            }
            if (this.unit === "number") {
                return Number.isFinite(value) ? value.toFixed(2) : "0.00";
            }
            return formatPercent(value);
        },
    },
};
</script>

<style scoped>
.ui-usage-chart {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
}

.ui-usage-chart__header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-usage-chart__title {
    margin: 0;
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-usage-chart__latest {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-body);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-usage-chart__caption {
    margin: 0;
    min-height: calc(2 * 1.4em);
    font-size: var(--text-size-caption);
    line-height: 1.4;
    color: var(--text-secondary);
}

.ui-usage-chart__stage {
    position: relative;
    width: 100%;
    height: 12rem;
}

.ui-usage-chart__state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1px dashed var(--border-default);
    border-radius: var(--radius-panel);
    background-color: var(--surface-base);
    text-align: center;
}

.ui-usage-chart__empty-icon {
    font-size: 1rem;
    color: var(--text-tertiary);
}

.ui-usage-chart__empty-text {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-tertiary);
}

.ui-usage-chart__error-text {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--color-down);
}

.ui-usage-chart__sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
}

@media (max-width: 390px) {
    .ui-usage-chart__stage {
        height: 10rem;
    }
}
</style>
