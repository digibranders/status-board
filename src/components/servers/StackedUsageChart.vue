<template>
    <div class="ui-stacked-chart">
        <div class="ui-stacked-chart__header">
            <h3 class="ui-stacked-chart__title">{{ title }}</h3>
            <span v-if="!loading && !error && hostLatestLabel" class="ui-stacked-chart__latest">
                {{ hostLatestLabel }}
            </span>
        </div>

        <p v-if="caption" class="ui-stacked-chart__caption">
            {{ caption }}
        </p>

        <div v-if="loading" class="ui-stacked-chart__stage">
            <Skeleton height="100%" />
        </div>

        <div v-else-if="error" class="ui-stacked-chart__stage ui-stacked-chart__state" role="alert">
            <p class="ui-stacked-chart__error-text">{{ errorMessage }}</p>
            <AppButton variant="secondary" size="sm" @click="$emit('retry')">
                {{ $t("Try again") }}
            </AppButton>
        </div>

        <div v-else-if="!hasData" class="ui-stacked-chart__stage ui-stacked-chart__state">
            <font-awesome-icon class="ui-stacked-chart__empty-icon" icon="clock" aria-hidden="true" />
            <p class="ui-stacked-chart__empty-text">{{ $t("No data in this range yet") }}</p>
        </div>

        <template v-else>
            <div class="ui-stacked-chart__stage">
                <Line
                    :key="themeKey"
                    :data="chartData"
                    :options="chartOptions"
                    :plugins="chartPlugins"
                    :aria-label="ariaSummary"
                />
            </div>

            <ul class="ui-stacked-chart__legend">
                <li v-for="item in legendItems" :key="item.key" class="ui-stacked-chart__legend-entry">
                    <button
                        type="button"
                        class="ui-stacked-chart__legend-btn"
                        :class="{ 'ui-stacked-chart__legend-btn--hidden': isHidden(item.key) }"
                        :aria-pressed="String(!isHidden(item.key))"
                        @click="toggleSeries(item.key)"
                    >
                        <span
                            class="ui-stacked-chart__swatch"
                            :class="{ 'ui-stacked-chart__swatch--line': item.isHost }"
                            :style="{ backgroundColor: item.color }"
                            aria-hidden="true"
                        />
                        <ProjectIcon
                            v-if="item.showIcon"
                            :url="item.iconUrl"
                            :name="item.name"
                            :color="item.color"
                            size="sm"
                        />
                        <span class="ui-stacked-chart__legend-name">{{ item.name }}</span>
                        <span class="ui-stacked-chart__legend-value">{{ item.latestLabel }}</span>
                        <span v-if="item.latestPct" class="ui-stacked-chart__legend-pct">{{ item.latestPct }}</span>
                    </button>
                </li>
            </ul>

            <table v-if="tableRows.length > 0" class="ui-stacked-chart__sr-only">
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
        </template>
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
import ProjectIcon from "./ProjectIcon.vue";
import { formatBytes, formatPct, summarise, toChartData } from "../../util-servers";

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
const HOST_KEY = "__host__";

/**
 * Convert epoch seconds or milliseconds to milliseconds.
 * @param {number} ts Timestamp in seconds or milliseconds
 * @returns {number} Timestamp in milliseconds
 */
function toMs(ts) {
    return Math.abs(ts) < 1e12 ? ts * 1000 : ts;
}

/**
 * Read a CSS custom property from document.body so light/dark overrides apply.
 * @param {string} name CSS variable name
 * @returns {string} Resolved CSS value
 */
function readToken(name) {
    if (typeof window === "undefined" || !document.body) {
        return "";
    }
    return getComputedStyle(document.body).getPropertyValue(name).trim();
}

/**
 * Resolve a raw color string or CSS var(...) expression against document.body.
 * @param {string} color Color or CSS var() string
 * @returns {string} Concrete CSS color value
 */
function resolveColor(color) {
    const raw = (color || "").trim();
    const match = raw.match(/^var\((--[^,)]+)/);
    if (match) {
        return readToken(match[1]) || raw;
    }
    return raw;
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
 * Format a timestamp into local short date/time text.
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
    name: "StackedUsageChart",
    components: { Line, ProjectIcon },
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
        series: {
            type: Array,
            default: () => [],
        },
        host: {
            type: Array,
            default: () => [],
        },
        metric: {
            type: String,
            default: "cpu",
            validator: (value) => [ "cpu", "mem" ].includes(value),
        },
        capacity: {
            type: Object,
            default: null,
        },
        caption: {
            type: String,
            default: "",
        },
        hostLabel: {
            type: String,
            default: "",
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
            hiddenKeys: {},
            themeKey: 0,
            themeObserver: null,
            reducedMotion: false,
            motionQuery: null,
            motionHandler: null,
        };
    },
    computed: {
        /**
         * Series list with timestamps converted to milliseconds and colors resolved.
         * @returns {Array<{key: string, scope: number|null, name: string, color: string, iconUrl: string|null, showIcon: boolean, points: Array<{ts: number, value: number|null}>}>} Normalized series
         */
        normalizedSeries() {
            void this.themeKey;
            if (!Array.isArray(this.series)) {
                return [];
            }
            return this.series.map((entry, index) => {
                const name = entry?.name ?? "";
                const scope = Number(entry?.scope);
                const iconUrl = typeof entry?.iconUrl === "string" && entry.iconUrl.trim()
                    ? entry.iconUrl.trim()
                    : null;
                const isSpecial = name === "Other" || name === "Unassigned";
                const isNegativeOrZeroScope = Number.isFinite(scope) && scope <= 0;
                const showIcon = !isSpecial && !isNegativeOrZeroScope && (Boolean(iconUrl) || (Number.isFinite(scope) && scope > 0));
                return {
                    key: `s-${index}-${name}`,
                    scope: Number.isFinite(scope) ? scope : null,
                    name,
                    color: resolveColor(entry?.color || `var(--series-${(index % 8) + 1})`),
                    iconUrl,
                    showIcon,
                    points: Array.isArray(entry?.points)
                        ? entry.points
                            .filter((p) => p && Number.isFinite(p.ts))
                            .map((p) => ({
                                ts: toMs(p.ts),
                                value: Number.isFinite(p.value) ? p.value : null,
                            }))
                        : [],
                };
            });
        },

        /**
         * Host total points converted to milliseconds and sorted ascending.
         * @returns {Array<{ts: number, value: number|null}>} Normalized host points
         */
        normalizedHost() {
            if (!Array.isArray(this.host)) {
                return [];
            }
            return this.host
                .filter((p) => p && Number.isFinite(p.ts))
                .map((p) => ({
                    ts: toMs(p.ts),
                    value: Number.isFinite(p.value) ? p.value : null,
                }))
                .sort((a, b) => a.ts - b.ts);
        },

        /**
         * Host summary statistics, used for the header and screen reader fallback.
         * @returns {{min: number, max: number, latest: number}|null} Host summary or null
         */
        hostSummary() {
            return summarise(this.normalizedHost);
        },

        /**
         * True when at least one series or host point has a finite value.
         * @returns {boolean} Whether chart data is present
         */
        hasData() {
            if (this.hostSummary !== null) {
                return true;
            }
            return this.normalizedSeries.some((entry) => summarise(entry.points) !== null);
        },

        /**
         * Latest host total formatted for the header.
         * @returns {string} Formatted latest host total
         */
        hostLatestLabel() {
            return this.hostSummary ? this.formatValue(this.hostSummary.latest) : "";
        },

        /**
         * Error message shown in the error state.
         * @returns {string} Localized error message
         */
        errorMessage() {
            return typeof this.error === "string" && this.error
                ? this.error
                : this.$t("Failed to load chart data");
        },

        /**
         * Theme colors read when themeKey updates.
         * @returns {object} Resolved chart colors
         */
        palette() {
            void this.themeKey;
            return {
                hostLine: readToken("--text-primary"),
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
         * Total server capacity for the current metric, or null when unavailable.
         * @returns {number|null} Millicores for cpu or bytes for mem
         */
        capacityTotal() {
            if (!this.capacity || typeof this.capacity !== "object") {
                return null;
            }
            const raw = this.metric === "mem" ? this.capacity.memBytes : this.capacity.cpuMillicores;
            return Number.isFinite(raw) && raw > 0 ? raw : null;
        },

        /**
         * Label used for the unstacked total line in the legend and tooltip.
         * @returns {string} Localized total line label
         */
        effectiveHostLabel() {
            return this.hostLabel || this.$t("Host total");
        },

        /**
         * Items rendered in the custom HTML legend.
         * @returns {Array<{key: string, name: string, color: string, latestLabel: string, latestPct: string, isHost: boolean, iconUrl: string|null, showIcon: boolean}>} Legend items
         */
        legendItems() {
            const items = [];
            if (this.hostSummary !== null) {
                items.push({
                    key: HOST_KEY,
                    name: this.effectiveHostLabel,
                    color: this.palette.hostLine,
                    latestLabel: this.formatValue(this.hostSummary.latest),
                    latestPct: this.formatServerPct(this.hostSummary.latest),
                    isHost: true,
                    iconUrl: null,
                    showIcon: false,
                });
            }
            for (const entry of this.normalizedSeries) {
                const stats = summarise(entry.points);
                items.push({
                    key: entry.key,
                    name: entry.name,
                    color: entry.color,
                    latestLabel: stats ? this.formatValue(stats.latest) : "",
                    latestPct: stats ? this.formatServerPct(stats.latest) : "",
                    isHost: false,
                    iconUrl: entry.iconUrl,
                    showIcon: entry.showIcon,
                });
            }
            return items;
        },

        /**
         * Accessible summary sentence for the chart canvas.
         * @returns {string} Translated aria-label text
         */
        ariaSummary() {
            const target = this.hostSummary;
            if (!target) {
                return this.title;
            }
            return this.$t("chartSummary", {
                min: this.formatValue(target.min),
                max: this.formatValue(target.max),
                latest: this.formatValue(target.latest),
            });
        },

        /**
         * Last 12 rows from the host series for the visually hidden table fallback.
         * @returns {Array<{ts: number, timeLabel: string, valueLabel: string}>} Table rows
         */
        tableRows() {
            return this.normalizedHost
                .filter((p) => Number.isFinite(p.value))
                .slice(-12)
                .map((p) => ({
                    ts: p.ts,
                    timeLabel: formatLocalTime(p.ts),
                    valueLabel: this.formatValue(p.value),
                }));
        },

        /**
         * Unified sorted labels and aligned datasets from toChartData plus host total.
         * @returns {{labels: number[], datasets: Array<object>}} Chart.js data object
         */
        chartData() {
            const colors = this.palette;
            const visibleSeries = this.normalizedSeries.filter((entry) => !this.isHidden(entry.key));
            const base = toChartData(visibleSeries);

            const labelSet = new Set(base.labels);
            const hostMap = new Map();
            for (const point of this.normalizedHost) {
                labelSet.add(point.ts);
                hostMap.set(point.ts, point.value);
            }
            const labels = Array.from(labelSet).sort((a, b) => a - b);

            const seriesDatasets = base.datasets.map((ds, index) => {
                const valueByTs = new Map();
                base.labels.forEach((ts, i) => {
                    valueByTs.set(ts, ds.data[i]);
                });
                return {
                    ...ds,
                    data: labels.map((ts) => (valueByTs.has(ts) ? valueByTs.get(ts) : null)),
                    backgroundColor: withAlpha(ds.borderColor, 0.28),
                    fill: index === 0 ? "origin" : "-1",
                    stack: "usage",
                    order: 1,
                    pointHoverBackgroundColor: ds.borderColor,
                    pointHoverBorderColor: colors.tooltipBg,
                    pointHoverBorderWidth: 1.5,
                    isHostTotal: false,
                };
            });

            if (this.hostSummary !== null && !this.isHidden(HOST_KEY)) {
                seriesDatasets.push({
                    label: this.effectiveHostLabel,
                    data: labels.map((ts) => (hostMap.has(ts) ? hostMap.get(ts) : null)),
                    borderColor: colors.hostLine,
                    backgroundColor: "transparent",
                    borderWidth: 1.75,
                    fill: false,
                    stack: "host",
                    order: -1,
                    tension: 0.25,
                    pointRadius: 0,
                    pointHoverRadius: 4,
                    pointHoverBackgroundColor: colors.hostLine,
                    pointHoverBorderColor: colors.tooltipBg,
                    pointHoverBorderWidth: 1.5,
                    isHostTotal: true,
                });
            }

            return {
                labels,
                datasets: seriesDatasets,
            };
        },

        /**
         * Whether the chart spans 2 days or longer.
         * @returns {boolean} True for multi-day ranges
         */
        isLongRange() {
            const labels = this.chartData.labels;
            if (labels.length < 2) {
                return false;
            }
            return labels[labels.length - 1] - labels[0] >= TWO_DAYS_MS;
        },

        /**
         * Chart.js options for stacked areas, unstacked host line, and ranked tooltip.
         * @returns {object} Chart.js options object
         */
        chartOptions() {
            const colors = this.palette;
            return {
                responsive: true,
                maintainAspectRatio: false,
                animation: this.reducedMotion ? false : { duration: 180 },
                interaction: {
                    mode: "index",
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
                    y: {
                        stacked: true,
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
                    },
                },
                plugins: {
                    markers: markerOptions(this.markers, this.$t),
                    legend: {
                        display: false,
                    },
                    tooltip: {
                        mode: "index",
                        intersect: false,
                        backgroundColor: colors.tooltipBg,
                        borderColor: colors.tooltipBorder,
                        borderWidth: 1,
                        titleColor: colors.tooltipText,
                        bodyColor: colors.tooltipText,
                        padding: 10,
                        titleFont: {
                            family: colors.fontMono,
                            size: 11,
                            weight: "normal",
                        },
                        bodyFont: {
                            family: colors.fontMono,
                            size: 12,
                        },
                        itemSort: (a, b) => {
                            const aHost = Boolean(a.dataset?.isHostTotal);
                            const bHost = Boolean(b.dataset?.isHostTotal);
                            if (aHost !== bHost) {
                                return aHost ? -1 : 1;
                            }
                            const aVal = Number.isFinite(a.parsed?.y) ? a.parsed.y : -Infinity;
                            const bVal = Number.isFinite(b.parsed?.y) ? b.parsed.y : -Infinity;
                            return bVal - aVal;
                        },
                        callbacks: {
                            title: (items) => {
                                const ts = items[0]?.parsed?.x;
                                return Number.isFinite(ts) ? formatLocalTime(ts) : "";
                            },
                            label: (item) => {
                                const value = item.parsed?.y;
                                if (!Number.isFinite(value)) {
                                    return null;
                                }
                                const pctText = this.formatServerPct(value);
                                return pctText
                                    ? `${item.dataset.label}: ${this.formatValue(value)} ${pctText}`
                                    : `${item.dataset.label}: ${this.formatValue(value)}`;
                            },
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
         * Check whether a legend item is currently hidden.
         * @param {string} key Series key
         * @returns {boolean} True when hidden
         */
        isHidden(key) {
            return Boolean(this.hiddenKeys[key]);
        },

        /**
         * Toggle visibility of a series from the HTML legend.
         * @param {string} key Series key
         * @returns {void}
         */
        toggleSeries(key) {
            this.hiddenKeys = {
                ...this.hiddenKeys,
                [key]: !this.hiddenKeys[key],
            };
        },

        /**
         * Format a value's share of total server capacity as "(x% of server)", or "" when unavailable.
         * @param {number} value Millicores for cpu, bytes for mem
         * @returns {string} Parenthesized percent text or empty string
         */
        formatServerPct(value) {
            if (this.capacityTotal === null || !Number.isFinite(value) || value < 0) {
                return "";
            }
            const pct = formatPct((value / this.capacityTotal) * 100);
            if (pct === "-") {
                return "";
            }
            return this.$t("serverPctInParens", { pct });
        },

        /**
         * Format a metric value for axes, tooltips, and legend items.
         * @param {number} value Millicores for cpu, bytes for mem
         * @returns {string} Formatted metric string
         */
        formatValue(value) {
            if (this.metric === "mem") {
                return formatBytes(value);
            }
            if (!Number.isFinite(value) || value <= 0) {
                return this.$t("serverCores", { count: "0" });
            }
            const cores = value / 1000;
            const formatted = cores < 1 ? cores.toFixed(2) : cores.toFixed(1);
            if (formatted === "1.0") {
                return this.$t("serverCoresOne", { count: "1" });
            }
            return this.$t("serverCores", { count: formatted });
        },
    },
};
</script>

<style scoped>
.ui-stacked-chart {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
}

.ui-stacked-chart__header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-stacked-chart__title {
    margin: 0;
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-stacked-chart__latest {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-body);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-stacked-chart__caption {
    margin: 0;
    min-height: calc(2 * 1.4em);
    font-size: var(--text-size-caption);
    line-height: 1.4;
    color: var(--text-secondary);
}

.ui-stacked-chart__stage {
    position: relative;
    width: 100%;
    height: 12rem;
}

.ui-stacked-chart__state {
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

.ui-stacked-chart__empty-icon {
    font-size: 1rem;
    color: var(--text-tertiary);
}

.ui-stacked-chart__empty-text {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-tertiary);
}

.ui-stacked-chart__error-text {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--color-down);
}

.ui-stacked-chart__legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-stacked-chart__legend-entry {
    min-width: 0;
}

.ui-stacked-chart__legend-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.25rem 0.5rem;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-control);
    background-color: var(--surface-raised);
    color: var(--text-primary);
    font-family: var(--font-sans);
    font-size: var(--text-size-caption);
    cursor: pointer;
    transition: background-color var(--duration-fast) var(--ease-out),
        border-color var(--duration-fast) var(--ease-out),
        opacity var(--duration-fast) var(--ease-out);
}

.ui-stacked-chart__legend-btn:hover {
    background-color: var(--surface-hover);
    border-color: var(--border-default);
}

.ui-stacked-chart__legend-btn:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}

.ui-stacked-chart__legend-btn--hidden {
    opacity: 0.48;
}

.ui-stacked-chart__legend-btn--hidden .ui-stacked-chart__legend-name {
    text-decoration: line-through;
}

.ui-stacked-chart__swatch {
    width: 0.625rem;
    height: 0.625rem;
    border-radius: 0.1875rem;
    flex-shrink: 0;
}

.ui-stacked-chart__swatch--line {
    width: 0.75rem;
    height: 0.125rem;
    border-radius: var(--radius-pill);
}

.ui-stacked-chart__legend-name {
    color: var(--text-secondary);
}

.ui-stacked-chart__legend-value {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
}

.ui-stacked-chart__legend-pct {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    color: var(--text-tertiary);
}

.ui-stacked-chart__sr-only {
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
    .ui-stacked-chart__stage {
        height: 10rem;
    }
}
</style>
