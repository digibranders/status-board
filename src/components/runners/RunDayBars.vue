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

        <div ref="box" class="ui-daybars__scroll">
            <svg
                class="ui-daybars__svg"
                :width="width"
                :height="HEIGHT"
                :viewBox="`0 0 ${width} ${HEIGHT}`"
                role="img"
                :aria-label="$t('runDayBarsLabel', { n: bars.length })"
            >
                <g v-for="tick in grid" :key="tick.value">
                    <line
                        :x1="left"
                        :x2="width - RIGHT_PAD"
                        :y1="tick.y"
                        :y2="tick.y"
                        class="ui-daybars__line"
                        :class="{ 'ui-daybars__line--base': tick.value === 0 }"
                    />
                    <text :x="left - 6" :y="tick.y + 4" text-anchor="end" class="ui-daybars__text">{{ tick.value }}</text>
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

        <p v-if="days.length > range" class="ui-daybars__note">{{ $t("The range starts in the middle of the first day, so that bar covers only part of it.") }}</p>

        <ul class="ui-daybars__sr">
            <li v-for="bar in bars" :key="bar.ts">{{ bar.title }}</li>
        </ul>
    </section>
</template>

<script>
import { useId } from "vue";
import chartBox from "../../mixins/chartBox";
import { axisGutter, barCountVisible, barLayout, countScale, dayLabel, labelEvery, pluralKey } from "../../util-runners";

const MIN_WIDTH = 544;
const HEIGHT = 150;
const RIGHT_PAD = 8;
const BASE = 112;
const PLOT_HEIGHT = 84;
const MAX_BAR = 56;
// Room between the failed part and the passed part
const GAP = 1.5;
// A range with more bars than this is a long one: days are named with their month
const SHORT_RANGE = 8;

export default {
    name: "RunDayBars",
    mixins: [ chartBox ],
    props: {
        /** Day buckets from the server: [dayStartTs, runs, failed], oldest first */
        days: {
            type: Array,
            required: true,
        },
        /** Minutes the viewer's clock is ahead of UTC at a unix time */
        clock: {
            type: Function,
            required: true,
        },
        /** Days in the range, 7 or 30 */
        range: {
            type: Number,
            required: true,
        },
    },
    setup() {
        return { headingId: useId() };
    },
    data() {
        return { HEIGHT, RIGHT_PAD };
    },
    computed: {
        /**
         * @returns {number} Width of the drawing in pixels: the box, but never narrower than it can be read
         */
        width() {
            return Math.max(this.boxWidth, MIN_WIDTH);
        },

        /**
         * @returns {{max: number, ticks: number[]}} Whole-number scale of the busiest day
         */
        scale() {
            return countScale(Math.max(0, ...this.days.map((d) => d[1])));
        },

        /**
         * @returns {number} Left edge of the plot area: the gutter the count labels need
         */
        left() {
            return axisGutter(this.scale.ticks.map(String), this.labelPx);
        },

        /**
         * @returns {Array<{value: number, y: number}>} Grid lines at 0, half and the top
         */
        grid() {
            return this.scale.ticks.map((value) => ({ value,
                y: this.yOf(value) }));
        },

        /**
         * @returns {object[]} One drawn bar per day bucket
         */
        bars() {
            const count = this.days.length;
            const every = labelEvery(count);
            const withMonth = count > SHORT_RANGE;
            return this.days.map(([ ts, runs, failed ], index) => {
                const passed = runs - failed;
                const day = dayLabel(ts, this.clock, this.$i18n?.locale, withMonth);
                const { x, width } = barLayout(index, count, this.left, this.width - RIGHT_PAD, MAX_BAR);
                const failedHeight = failed > 0 ? Math.max(3, this.heightOf(failed) - GAP) : 0;
                return {
                    ts,
                    x,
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
                    title: this.titleOf(day, runs, failed),
                };
            });
        },
    },
    watch: {
        "days.length"() {
            this.$nextTick(this.scrollToEnd);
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
            return (value / this.scale.max) * PLOT_HEIGHT;
        },

        /**
         * @param {string} day Day label
         * @param {number} runs Runs of the day
         * @param {number} failed Failed runs of the day
         * @returns {string} The day in words, for the title and the screen reader list
         */
        titleOf(day, runs, failed) {
            if (failed > 0) {
                return runs === 1
                    ? this.$t("{day}: 1 run, 1 failed", { day })
                    : this.$t("{day}: {runs} runs, {failed} failed", { day, runs, failed });
            }
            return this.$t(pluralKey(runs, "{day}: 1 run", "{day}: {runs} runs"), { day, runs });
        },

        /**
         * @param {number} count Number of bars
         * @param {number} runs Runs of the day
         * @param {number} failed Failed runs of the day
         * @returns {string} The number above a bar, with the failures spelled out on a short range
         */
        countText(count, runs, failed) {
            return count <= SHORT_RANGE && failed > 0 ? this.$t("{runs}, {failed} failed", { runs, failed }) : String(runs);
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

.ui-daybars__note {
    margin: var(--space-2) 0 0;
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
    font-size: var(--text-size-caption);
}

.ui-daybars__svg {
    display: block;
    max-width: none;
}

.ui-daybars__line {
    stroke: var(--border-subtle);
}

.ui-daybars__line--base {
    stroke: var(--border-strong);
}

.ui-daybars__text {
    font-family: var(--font-mono);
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
