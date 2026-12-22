<template>
    <figure class="ui-heat">
        <p class="ui-heat__sr">{{ summary }}</p>

        <div class="ui-heat__scroll">
            <div class="ui-heat__grid" aria-hidden="true">
                <span class="ui-heat__corner" />
                <span
                    v-for="hour in HOURS"
                    :key="`h-${hour}`"
                    class="ui-heat__hour"
                >{{ hour % 3 === 0 ? pad(hour) : "" }}</span>

                <template v-for="(row, day) in folded.grid" :key="`d-${day}`">
                    <span class="ui-heat__day">{{ $t(DAY_KEYS[day]) }}</span>
                    <span
                        v-for="(busy, hour) in row"
                        :key="`c-${day}-${hour}`"
                        class="ui-heat__cell"
                        :class="{ 'ui-heat__cell--waited': folded.waited[day][hour] }"
                        :style="{ '--share': share(busy) }"
                        :title="cellTitle(day, hour, busy)"
                    />
                </template>
            </div>
        </div>

        <figcaption class="ui-heat__legend">
            <span>{{ $t("Idle") }}</span>
            <span class="ui-heat__swatches" aria-hidden="true">
                <span v-for="step in STEPS" :key="step" class="ui-heat__swatch" :style="{ '--share': step }" />
            </span>
            <span>{{ $t("Busy all hour") }}</span>
            <span class="ui-heat__key">
                <span class="ui-heat__swatch ui-heat__swatch--waited" aria-hidden="true" />
                {{ $t("Jobs waited over 2 min") }}
            </span>
        </figcaption>
    </figure>
</template>

<script>
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const DAY_KEYS = [
    "weekdayShortMon",
    "weekdayShortTue",
    "weekdayShortWed",
    "weekdayShortThu",
    "weekdayShortFri",
    "weekdayShortSat",
    "weekdayShortSun",
];
const STEPS = [ 0.1, 0.35, 0.65, 0.95 ];

export default {
    name: "BusyHeatmap",
    props: {
        /** Result of foldHours */
        folded: {
            type: Object,
            required: true,
        },
        /** The window the hours cover, 7 or 30 */
        days: {
            type: Number,
            default: 7,
        },
    },
    data() {
        return { HOURS, DAY_KEYS, STEPS };
    },
    computed: {
        /**
         * Busy seconds that fill one cell: an hour for every week the window holds.
         * @returns {number} Seconds
         */
        fullCell() {
            return 3600 * Math.max(1, this.days / 7);
        },

        /**
         * The sentence screen readers get instead of the grid.
         * @returns {string} The busiest hour, or a note that nothing was busy
         */
        summary() {
            const peak = this.folded.peak;
            if (!peak) {
                return this.$t("The runner was never busy in this range.");
            }
            return this.$t("Busiest hour: {when}, {busy}.", {
                when: this.when(peak.day, peak.hour),
                busy: this.busyText(peak.busySeconds),
            });
        },
    },
    methods: {
        /**
         * @param {number} hour 0 to 23
         * @returns {string} Two digits
         */
        pad(hour) {
            return String(hour).padStart(2, "0");
        },

        /**
         * @param {number} day 0 for Monday
         * @param {number} hour 0 to 23
         * @returns {string} For example "Tue 10:00"
         */
        when(day, hour) {
            return `${this.$t(DAY_KEYS[day])} ${this.pad(hour)}:00`;
        },

        /**
         * @param {number} seconds Busy seconds in a cell
         * @returns {string} Minutes as "busy 56 of 60 min", or a total when the window holds several weeks
         */
        busyText(seconds) {
            const min = Math.round(seconds / 60);
            return this.days > 7
                ? this.$t("busy {min} min in total over the weeks shown", { min })
                : this.$t("busy {min} of 60 min", { min });
        },

        /**
         * @param {number} busy Busy seconds in a cell
         * @returns {number} 0 for idle, otherwise a share from 0.08 to 1
         */
        share(busy) {
            return busy > 0 ? Math.min(1, Math.max(0.08, busy / this.fullCell)) : 0;
        },

        /**
         * @param {number} day 0 for Monday
         * @param {number} hour 0 to 23
         * @param {number} busy Busy seconds in the cell
         * @returns {string} Title text, which carries the waited state too
         */
        cellTitle(day, hour, busy) {
            const base = `${this.when(day, hour)}, ${this.busyText(busy)}`;
            return this.folded.waited[day][hour] ? `${base}, ${this.$t("jobs waited over 2 min")}` : base;
        },
    },
};
</script>

<style scoped>
.ui-heat {
    margin: 0;
    padding: var(--space-3);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-heat__sr {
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

.ui-heat__scroll {
    overflow-x: auto;
}

.ui-heat__grid {
    display: grid;
    grid-template-columns: 2.5rem repeat(24, minmax(0.875rem, 1fr));
    gap: 2px;
    min-width: 32rem;
}

.ui-heat__hour,
.ui-heat__day {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-caption);
    line-height: 1.25rem;
    color: var(--text-secondary);
}

.ui-heat__hour {
    /* The label is wider than its column and spills into the two empty ones beside it */
    overflow: visible;
    white-space: nowrap;
}

.ui-heat__cell {
    height: 1.5rem;
    border-radius: 3px;
    background-color: color-mix(in srgb, var(--color-accent-500) calc(var(--share) * 100%), var(--surface-hover));
}

.ui-heat__cell--waited {
    outline: 2px solid var(--color-pending);
    outline-offset: -2px;
}

.ui-heat__legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-top: var(--space-3);
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-heat__swatches {
    display: inline-flex;
    gap: 2px;
}

.ui-heat__swatch {
    display: inline-block;
    width: 0.875rem;
    height: 0.625rem;
    border-radius: 2px;
    background-color: color-mix(in srgb, var(--color-accent-500) calc(var(--share) * 100%), var(--surface-hover));
}

.ui-heat__swatch--waited {
    background-color: transparent;
    outline: 2px solid var(--color-pending);
    outline-offset: -2px;
}

.ui-heat__key {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    margin-left: auto;
}
</style>
