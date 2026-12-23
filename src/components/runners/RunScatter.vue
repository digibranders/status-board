<template>
    <section class="ui-scatter" :aria-labelledby="headingId">
        <div class="ui-scatter__head">
            <h2 :id="headingId" class="ui-scatter__title">{{ $t("Every run") }}</h2>
            <span class="ui-scatter__key">
                <span class="ui-scatter__swatch ui-scatter__swatch--passed" aria-hidden="true" />
                {{ $t("Passed") }}
            </span>
            <span class="ui-scatter__key">
                <span class="ui-scatter__swatch ui-scatter__swatch--slow" aria-hidden="true" />
                {{ $t("Slow") }}
            </span>
            <span class="ui-scatter__key">
                <span class="ui-scatter__swatch ui-scatter__swatch--failed" aria-hidden="true" />
                {{ $t("Failed") }}
            </span>
            <span v-if="usualSeconds !== null" class="ui-scatter__key">
                <span class="ui-scatter__swatch ui-scatter__swatch--usual" aria-hidden="true" />
                {{ $t("Usual") }}
            </span>
            <span class="ui-scatter__key">
                <span class="ui-scatter__swatch ui-scatter__swatch--empty" aria-hidden="true" />
                {{ $t("No resource data") }}
            </span>
        </div>

        <div ref="box" class="ui-scatter__scroll">
            <svg
                ref="svg"
                class="ui-scatter__svg"
                :width="width"
                :height="HEIGHT"
                :viewBox="`0 0 ${width} ${HEIGHT}`"
                role="group"
                :aria-label="$t(marks.length === 1 ? 'runScatterLabelOne' : 'runScatterLabel', { n: marks.length })"
            >
                <g v-for="tick in axis" :key="tick.value">
                    <line :x1="left" :x2="right" :y1="tick.y" :y2="tick.y" class="ui-scatter__line" :class="{ 'ui-scatter__line--base': tick.value === 0 }" />
                    <text :x="left - 6" :y="tick.y + 4" text-anchor="end" class="ui-scatter__text">{{ tick.text }}</text>
                </g>

                <g v-for="tick in ticks" :key="tick.ts">
                    <line v-if="tick.x > left + 1" :x1="tick.x" :x2="tick.x" y1="12" :y2="MEM_BASE" class="ui-scatter__line" />
                    <text :x="tick.labelX" :y="DAY_Y" :text-anchor="tick.anchor" class="ui-scatter__text">{{ tick.label }}</text>
                </g>

                <g v-if="usualY !== null">
                    <line :x1="left" :x2="right" :y1="usualY" :y2="usualY" class="ui-scatter__usual" />
                    <text :x="right - 4" :y="usualY + 15" text-anchor="end" class="ui-scatter__text">{{ $t("usual {time}", { time: duration(usualSeconds) }) }}</text>
                </g>

                <text :x="left - 6" :y="CPU_BASE - 22" text-anchor="end" class="ui-scatter__text">{{ $t("CPU") }}</text>
                <line :x1="left" :x2="right" :y1="CPU_BASE" :y2="CPU_BASE" class="ui-scatter__line ui-scatter__line--base" />
                <text :x="left - 6" :y="MEM_BASE - 22" text-anchor="end" class="ui-scatter__text">{{ $t("Mem") }}</text>
                <line :x1="left" :x2="right" :y1="MEM_BASE" :y2="MEM_BASE" class="ui-scatter__line ui-scatter__line--base" />
                <line :x1="left" :x2="right" :y1="heavyY" :y2="heavyY" class="ui-scatter__usual ui-scatter__usual--thin" />
                <text :x="right - 4" :y="heavyY - 4" text-anchor="end" class="ui-scatter__text">{{ $t("80% of RAM") }}</text>

                <a
                    v-for="(mark, index) in marks"
                    :key="mark.id"
                    class="ui-scatter__mark"
                    :tabindex="index === stopIndex ? 0 : -1"
                    :href="$router.resolve(runTo(mark.id)).href"
                    :aria-label="mark.text"
                    @mouseenter="active = mark.id"
                    @mouseleave="active = null"
                    @focus="onFocus(mark.id)"
                    @blur="active = null"
                    @click="open($event, mark.id)"
                    @keydown.space.prevent="$router.push(runTo(mark.id))"
                    @keydown="onKey($event, index)"
                >
                    <rect
                        v-if="mark.cpuHeight !== null"
                        :x="mark.x - 3"
                        :y="CPU_BASE - mark.cpuHeight"
                        width="6"
                        :height="mark.cpuHeight"
                        rx="1.5"
                        class="ui-scatter__cpu"
                    />
                    <circle v-else :cx="mark.x" :cy="CPU_BASE - 3" r="2.5" class="ui-scatter__hollow" />
                    <rect
                        v-if="mark.memHeight !== null"
                        :x="mark.x - 3"
                        :y="MEM_BASE - mark.memHeight"
                        width="6"
                        :height="mark.memHeight"
                        rx="1.5"
                        class="ui-scatter__mem"
                        :class="{ 'ui-scatter__mem--heavy': mark.heavy }"
                    />
                    <circle v-else :cx="mark.x" :cy="MEM_BASE - 3" r="2.5" class="ui-scatter__hollow" />

                    <circle :cx="mark.x" :cy="mark.y" r="10" class="ui-scatter__hit" />
                    <circle :cx="mark.x" :cy="mark.y" r="8" class="ui-scatter__ring" />
                    <rect
                        v-if="mark.kind === 'failed'"
                        :x="mark.x - 4.5"
                        :y="mark.y - 4.5"
                        width="9"
                        height="9"
                        :transform="`rotate(45 ${mark.x} ${mark.y})`"
                        class="ui-scatter__dot ui-scatter__dot--failed"
                    />
                    <polygon
                        v-else-if="mark.kind === 'slow'"
                        :points="`${mark.x},${mark.y - 6} ${mark.x - 5.5},${mark.y + 3.8} ${mark.x + 5.5},${mark.y + 3.8}`"
                        class="ui-scatter__dot ui-scatter__dot--slow"
                    />
                    <circle v-else :cx="mark.x" :cy="mark.y" r="3.5" class="ui-scatter__dot ui-scatter__dot--passed" />
                </a>
            </svg>
        </div>

        <!-- Not a live region: each mark already has these words as its name -->
        <p class="ui-scatter__focus">{{ focusText }}</p>
    </section>
</template>

<script>
import { useId } from "vue";
import chartBox from "../../mixins/chartBox";
import { axisGutter, axisTop, barPercent, clockText, dayLabel, dayTicks, HEAVY_PERCENT, markStep, memShare, plotX, pointKind, runDuration, runState, timeShare } from "../../util-runners";
import { formatBytes } from "../../util-servers";

const MIN_WIDTH = 576;
const HEIGHT = 336;
const RIGHT_PAD = 8;
const TOP = 12;
const DURATION_BASE = 150;
const CPU_BASE = 226;
const CPU_MAX_HEIGHT = 44;
const MEM_BASE = 300;
const MEM_MAX_HEIGHT = 50;
const DAY_Y = 322;
// A window up to this many days names every day, centred under it
const CENTRED_DAYS = 8;

export default {
    name: "RunScatter",
    mixins: [ chartBox ],
    props: {
        /** Runs of one job: { id, startedAt, durationSeconds, conclusion, slow, cpuSeconds, memPeak, memTotal, heavy } */
        points: {
            type: Array,
            required: true,
        },
        /** Start of the window, unix seconds */
        from: {
            type: Number,
            required: true,
        },
        /** End of the window, unix seconds */
        to: {
            type: Number,
            required: true,
        },
        usualSeconds: {
            type: Number,
            default: null,
        },
        /** Minutes the viewer's clock is ahead of UTC at a unix time */
        clock: {
            type: Function,
            required: true,
        },
    },
    setup() {
        return { headingId: useId() };
    },
    data() {
        return { HEIGHT, CPU_BASE, MEM_BASE, DAY_Y, active: null, current: null };
    },
    computed: {
        /**
         * @returns {number} Width of the drawing in pixels: the box, but never narrower than it can be read
         */
        width() {
            return Math.max(this.boxWidth, MIN_WIDTH);
        },

        /**
         * @returns {number} Right end of the plot area
         */
        right() {
            return this.width - RIGHT_PAD;
        },

        /**
         * @returns {number} Left end of the plot area: the gutter the longest axis label needs
         */
        left() {
            return axisGutter([ ...this.axis.map((tick) => tick.text), "CPU", "Mem" ], this.labelPx);
        },

        /**
         * @returns {number} Days the window covers
         */
        spanDays() {
            return (this.to - this.from) / 86400;
        },

        /**
         * @returns {number} Top of the duration axis
         */
        axisMax() {
            return axisTop(Math.max(0, ...this.points.map((p) => p.durationSeconds)), this.usualSeconds);
        },

        /**
         * @returns {Array<{value: number, y: number, text: string}>} Duration grid lines at 0, half and the top
         */
        axis() {
            return [ 0, this.axisMax / 2, this.axisMax ].map((value) => ({
                value,
                y: this.durationY(value),
                text: this.duration(value),
            }));
        },

        /**
         * @returns {?number} Vertical position of the usual time, or null without one
         */
        usualY() {
            return this.usualSeconds === null ? null : this.durationY(this.usualSeconds);
        },

        /**
         * @returns {number} Vertical position of the line where memory gets close to the limit
         */
        heavyY() {
            return MEM_BASE - (HEAVY_PERCENT / 100) * MEM_MAX_HEIGHT;
        },

        /**
         * @returns {object[]} Day separators and names under the lanes
         */
        ticks() {
            const centred = this.spanDays <= CENTRED_DAYS;
            const found = dayTicks(this.from, this.to, this.clock, CENTRED_DAYS, this.$i18n?.locale, this.withMonth);
            // A day name that starts near the right edge would run out of the drawing
            return found
                .filter((t) => centred || t.pos < 92)
                .map((t) => ({
                    ts: t.ts,
                    label: t.label,
                    x: this.xOf(t.pos),
                    labelX: centred ? this.xOf(t.mid) : this.xOf(t.pos) + 3,
                    anchor: centred ? "middle" : "start",
                }));
        },

        /**
         * @returns {boolean} True for a range over 7 days, which names days with their month
         */
        withMonth() {
            return this.spanDays > 7;
        },

        /**
         * @returns {number} The most CPU time any run of the window used
         */
        cpuMax() {
            return Math.max(0, ...this.points.map((p) => (Number.isFinite(p.cpuSeconds) ? p.cpuSeconds : 0)));
        },

        /**
         * @returns {object[]} One drawn mark per run, with the words for hover and focus
         */
        marks() {
            return this.points.map((p) => {
                const cpu = barPercent(p.cpuSeconds, this.cpuMax);
                const mem = memShare(p.memPeak, p.memTotal);
                return {
                    id: p.id,
                    x: this.xOf(timeShare(p.startedAt, this.from, this.to)),
                    y: this.durationY(p.durationSeconds),
                    kind: pointKind(p),
                    heavy: p.heavy,
                    cpuHeight: cpu === null ? null : Math.max(2, (cpu / 100) * CPU_MAX_HEIGHT),
                    memHeight: mem === null ? null : Math.max(2, (mem / 100) * MEM_MAX_HEIGHT),
                    text: this.describe(p),
                };
            });
        },

        /**
         * @returns {number} Index of the one mark that is a tab stop: the one last focused, else the newest run
         */
        stopIndex() {
            const found = this.marks.findIndex((m) => m.id === this.current);
            return found === -1 ? this.marks.length - 1 : found;
        },

        /**
         * @returns {string} The hovered or focused run in words, or a hint
         */
        focusText() {
            const mark = this.marks.find((m) => m.id === this.active);
            return mark ? mark.text : this.$t("Hover or focus a run to see its details. Arrow keys move between runs, Enter opens the run.");
        },
    },
    watch: {
        spanDays() {
            // A new range opens at its newest end
            this.$nextTick(this.scrollToEnd);
        },
    },
    methods: {
        duration: runDuration,
        bytes: formatBytes,

        /**
         * @param {number} percent Position on the time axis, 0 to 100
         * @returns {number} Horizontal position in the drawing
         */
        xOf(percent) {
            return plotX(percent, this.left, this.right);
        },

        /**
         * @param {number} seconds Duration
         * @returns {number} Vertical position in the drawing
         */
        durationY(seconds) {
            return DURATION_BASE - (Math.min(seconds, this.axisMax) / this.axisMax) * (DURATION_BASE - TOP);
        },

        /**
         * @param {object} p Run of the job
         * @returns {string} Day and time, length, result, CPU time and peak memory
         */
        describe(p) {
            const kind = pointKind(p);
            const state = kind === "failed" ? "Failed" : kind === "slow" ? "Slow" : runState({ status: "completed",
                conclusion: p.conclusion }).label;
            const params = {
                time: `${dayLabel(p.startedAt, this.clock, this.$i18n?.locale, this.withMonth)} ${clockText(p.startedAt, this.clock)}`,
                duration: runDuration(p.durationSeconds),
                state: this.$t(state),
                cpu: Number.isFinite(p.cpuSeconds) ? runDuration(p.cpuSeconds) : "-",
                mem: Number.isFinite(p.memPeak) ? this.bytes(p.memPeak) : "-",
            };
            const key = !Number.isFinite(p.cpuSeconds) && !Number.isFinite(p.memPeak) ? "runPointLineNoData" : p.heavy ? "runPointLineHeavy" : "runPointLine";
            const line = this.$t(key, params);
            // Drawn on the top line, so the words still give the true length
            return p.durationSeconds > this.axisMax ? `${line}, ${this.$t("above the chart's scale")}` : line;
        },

        /**
         * @param {number} id Run id
         * @returns {void}
         */
        onFocus(id) {
            this.active = id;
            this.current = id;
        },

        /**
         * Arrow keys, Home and End move focus between runs in time order.
         * @param {KeyboardEvent} event Key event on a mark
         * @param {number} index Index of the mark that has focus
         * @returns {void}
         */
        onKey(event, index) {
            if (event.altKey || event.ctrlKey || event.metaKey || ![ "ArrowLeft", "ArrowRight", "Home", "End" ].includes(event.key)) {
                return;
            }
            const next = markStep(this.marks.length, index, event.key);
            event.preventDefault();
            if (next === index) {
                return;
            }
            this.$refs.svg.querySelectorAll(".ui-scatter__mark")[next]?.focus();
        },

        /**
         * @param {number} id Run id
         * @returns {string} Address of the run's page
         */
        runTo(id) {
            return `/runners/runs/${id}`;
        },

        /**
         * Open a run in this tab. A click with a modifier key is left to the browser, which opens a new tab.
         * @param {MouseEvent} event Click on a mark
         * @param {number} id Run id
         * @returns {void}
         */
        open(event, id) {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
                return;
            }
            event.preventDefault();
            this.$router.push(this.runTo(id));
        },
    },
};
</script>

<style scoped>
.ui-scatter {
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-scatter__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
}

.ui-scatter__title {
    flex: 1;
    min-width: 6rem;
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-scatter__key {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-scatter__swatch {
    display: inline-block;
    box-sizing: border-box;
    width: 0.625rem;
    height: 0.625rem;
}

.ui-scatter__swatch--passed {
    border-radius: 50%;
    background-color: var(--text-tertiary);
    opacity: 0.7;
}

.ui-scatter__swatch--slow {
    background-color: var(--color-pending);
    clip-path: polygon(50% 0, 100% 100%, 0 100%);
}

.ui-scatter__swatch--failed {
    background-color: var(--color-down);
    transform: rotate(45deg) scale(0.85);
}

.ui-scatter__swatch--usual {
    height: 0;
    width: 0.875rem;
    border-top: 1.5px dashed var(--text-secondary);
}

.ui-scatter__swatch--empty {
    border: 1.5px solid var(--text-tertiary);
    border-radius: 50%;
}

.ui-scatter__scroll {
    overflow-x: auto;
    font-size: var(--text-size-caption);
}

.ui-scatter__svg {
    display: block;
    max-width: none;
}

.ui-scatter__line {
    stroke: var(--border-subtle);
}

.ui-scatter__line--base {
    stroke: var(--border-strong);
}

.ui-scatter__text {
    font-family: var(--font-mono);
    fill: var(--text-secondary);
}

.ui-scatter__usual {
    stroke: var(--text-secondary);
    stroke-width: 1.5;
    stroke-dasharray: 6 4;
}

.ui-scatter__usual--thin {
    stroke-width: 1;
}

.ui-scatter__cpu {
    fill: var(--series-1);
    fill-opacity: 0.8;
}

.ui-scatter__mem {
    fill: var(--series-2);
    fill-opacity: 0.8;
}

.ui-scatter__mem--heavy {
    fill: var(--color-down);
    fill-opacity: 1;
}

.ui-scatter__hollow {
    fill: none;
    stroke: var(--text-tertiary);
    stroke-width: 1.5;
}

.ui-scatter__mark {
    cursor: pointer;
    outline: none;
}

.ui-scatter__hit {
    fill: transparent;
}

.ui-scatter__ring {
    fill: none;
    stroke: transparent;
    stroke-width: 2;
}

.ui-scatter__mark:focus-visible .ui-scatter__ring {
    stroke: var(--color-accent-500);
}

.ui-scatter__mark:hover .ui-scatter__ring {
    stroke: var(--border-strong);
}

.ui-scatter__dot--passed {
    fill: var(--text-tertiary);
    fill-opacity: 0.7;
}

.ui-scatter__dot--slow {
    fill: var(--color-pending);
}

.ui-scatter__dot--failed {
    fill: var(--color-down);
}

.ui-scatter__focus {
    min-height: 1.25rem;
    margin: var(--space-1) 0 0;
    font-family: var(--font-mono);
    font-size: var(--text-size-body-sm);
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
}
</style>
