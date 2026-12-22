<template>
    <section class="ui-daybars" :aria-labelledby="headingId">
        <div class="ui-daybars__head">
            <h2 :id="headingId" class="ui-daybars__title">{{ $t("Runs per day") }}</h2>
            <span class="ui-daybars__key">
                <span class="ui-daybars__swatch ui-daybars__swatch--passed" aria-hidden="true" />
                {{ $t("Passed") }}
            </span>
            <span class="ui-daybars__key">
                <span class="ui-daybars__swatch ui-daybars__swatch--failed" aria-hidden="true" />
                {{ $t("Failed") }}
            </span>
        </div>

        <div class="ui-daybars__scroll">
            <svg
                class="ui-daybars__svg"
                :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
                role="img"
                :aria-label="$t('runDayBarsLabel', { n: bars.length })"
            >
                <g v-for="tick in grid" :key="tick.value">
                    <line
                        :x1="LEFT"
                        :x2="WIDTH - 8"
                        :y1="tick.y"
                        :y2="tick.y"
                        class="ui-daybars__line"
                        :class="{ 'ui-daybars__line--base': tick.value === 0 }"
                    />
                    <text :x="LEFT - 6" :y="tick.y + 4" text-anchor="end" class="ui-daybars__text">{{ tick.value }}</text>
                </g>

                <g v-for="bar in bars" :key="bar.ts">
                    <title>{{ bar.title }}</title>
                    <rect
                        v-if="bar.passed > 0"
                        :x="bar.x"
                        :y="bar.passedY"
                        :width="bar.width"
                        :height="bar.passedHeight"
                        rx="3"
                        class="ui-daybars__passed"
                    />
                    <rect
                        v-if="bar.failed > 0"
                        :x="bar.x"
                        :y="bar.failedY"
                        :width="bar.width"
                        :height="bar.failedHeight"
                        rx="3"
                        class="ui-daybars__failed"
                    />
                    <text
                        v-if="bar.countText"
                        :x="bar.x + bar.width / 2"
                        :y="bar.top - 6"
                        text-anchor="middle"
                        class="ui-daybars__text"
                        :class="{ 'ui-daybars__text--failed': bar.failed > 0 }"
                    >{{ bar.countText }}</text>
                    <text
                        v-if="bar.label"
                        :x="bar.x + bar.width / 2"
                        :y="HEIGHT - 8"
                        text-anchor="middle"
                        class="ui-daybars__text"
                    >{{ bar.label }}</text>
                </g>
            </svg>
        </div>

        <ul class="ui-daybars__sr">
            <li v-for="bar in bars" :key="bar.ts">{{ bar.title }}</li>
        </ul>
    </section>
</template>

<script>
import { barCountVisible, dayLabel, labelEvery } from "../../util-runners";

const WIDTH = 680;
const HEIGHT = 150;
const LEFT = 36;
const BASE = 112;
const PLOT_HEIGHT = 84;
const MAX_BAR = 56;
// Room between the failed part and the passed part
const GAP = 1.5;

export default {
    name: "RunDayBars",
    props: {
        /** Day buckets from the server: [dayStartTs, runs, failed], oldest first */
        days: {
            type: Array,
            required: true,
        },
        /** Minutes the viewer's clock is ahead of UTC */
        offsetMinutes: {
            type: Number,
            required: true,
        },
    },
    data() {
        return { WIDTH, HEIGHT, LEFT, headingId: "runners-daybars-heading" };
    },
    computed: {
        /**
         * @returns {number} Top of the scale: the busiest day rounded up to a multiple of 5
         */
        scaleMax() {
            const most = Math.max(0, ...this.days.map((d) => d[1]));
            return Math.max(5, Math.ceil(most / 5) * 5);
        },

        /**
         * @returns {Array<{value: number, y: number}>} Grid lines at 0, half and the top
         */
        grid() {
            return [ 0, this.scaleMax / 2, this.scaleMax ].map((value) => ({ value,
                y: this.yOf(value) }));
        },

        /**
         * @returns {object[]} One drawn bar per day bucket
         */
        bars() {
            const count = this.days.length;
            const slot = (WIDTH - LEFT - 8) / Math.max(1, count);
            const width = Math.min(MAX_BAR, slot * 0.64);
            const every = labelEvery(count);
            return this.days.map(([ ts, runs, failed ], index) => {
                const passed = runs - failed;
                const day = dayLabel(ts, this.offsetMinutes, this.$i18n?.locale);
                const failedHeight = failed > 0 ? Math.max(3, this.heightOf(failed) - GAP) : 0;
                return {
                    ts,
                    x: LEFT + slot * index + (slot - width) / 2,
                    width,
                    passed,
                    failed,
                    top: this.yOf(runs),
                    passedY: this.yOf(passed),
                    passedHeight: this.heightOf(passed),
                    failedY: this.yOf(runs),
                    failedHeight,
                    // Colour never carries the failures alone: a short range prints them, a long one prints the count on those days
                    countText: barCountVisible(count, failed) ? this.countText(count, runs, failed) : "",
                    label: index % every === 0 ? day : "",
                    title: failed > 0
                        ? this.$t("{day}: {runs} runs, {failed} failed", { day, runs, failed })
                        : this.$t("{day}: {runs} runs", { day, runs }),
                };
            });
        },
    },
    methods: {
        /**
         * @param {number} value Runs
         * @returns {number} Vertical position in the drawing
         */
        yOf(value) {
            return BASE - this.heightOf(value);
        },

        /**
         * @param {number} value Runs
         * @returns {number} Height in the drawing
         */
        heightOf(value) {
            return (value / this.scaleMax) * PLOT_HEIGHT;
        },

        /**
         * @param {number} count Number of bars
         * @param {number} runs Runs of the day
         * @param {number} failed Failed runs of the day
         * @returns {string} The number above a bar, with the failures spelled out on a short range
         */
        countText(count, runs, failed) {
            return count <= 8 && failed > 0 ? this.$t("{runs}, {failed} failed", { runs, failed }) : String(runs);
        },
    },
};
</script>

<style scoped>
.ui-daybars {
    position: relative;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-daybars__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-4);
}

.ui-daybars__title {
    flex: 1;
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-daybars__key {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-daybars__swatch {
    width: 0.625rem;
    height: 0.625rem;
    border-radius: 2px;
}

.ui-daybars__swatch--passed {
    background-color: var(--text-tertiary);
    opacity: 0.55;
}

.ui-daybars__swatch--failed {
    background-color: var(--color-down);
}

.ui-daybars__scroll {
    overflow-x: auto;
}

.ui-daybars__svg {
    display: block;
    width: 100%;
    min-width: 34rem;
    height: auto;
}

.ui-daybars__line {
    stroke: var(--border-subtle);
}

.ui-daybars__line--base {
    stroke: var(--border-strong);
}

.ui-daybars__text {
    font-family: var(--font-mono);
    font-size: 11px;
    fill: var(--text-secondary);
}

.ui-daybars__text--failed {
    fill: var(--color-down);
}

.ui-daybars__passed {
    fill: var(--text-tertiary);
    fill-opacity: 0.55;
}

.ui-daybars__failed {
    fill: var(--color-down);
}

.ui-daybars__sr {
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
</style>
