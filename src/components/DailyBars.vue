<template>
    <div class="ui-days">
        <div class="ui-days__bars" role="img" :aria-label="summary">
            <span
                v-for="(day, index) in bars"
                :key="index"
                class="ui-days__bar"
                :class="`ui-days__bar--${day.tone}`"
                :title="day.title"
            />
        </div>
        <div class="ui-days__scale">
            <span>{{ $t("dailyBarsStart", { days: days.length }) }}</span>
            <span class="ui-tabular">{{ percent }}</span>
            <span>{{ $t("Today") }}</span>
        </div>
    </div>
</template>

<script>
import dayjs from "dayjs";

/** A day below this is red. Between this and 100 % it is amber. */
const BAD_DAY = 0.99;

export default {
    props: {
        /** Uptime per UTC day from 0 to 1, oldest first. Null is a day without checks. */
        days: {
            type: Array,
            required: true,
        },
    },
    computed: {
        bars() {
            const today = dayjs.utc().startOf("day");
            return this.days.map((ratio, index) => {
                const date = today.subtract(this.days.length - 1 - index, "day").format("YYYY-MM-DD");
                const text = ratio === null ? this.$t("dailyBarsNoData") : this.format(ratio);
                return { tone: this.tone(ratio), title: `${date}: ${text}` };
            });
        },
        percent() {
            const known = this.days.filter((day) => day !== null);
            return known.length > 0 ? this.format(known.reduce((sum, day) => sum + day, 0) / known.length) : "";
        },
        summary() {
            return this.$t("dailyBarsSummary", {
                days: this.days.length,
                uptime: this.percent || this.$t("dailyBarsNoData"),
            });
        },
    },
    methods: {
        tone(ratio) {
            if (ratio === null) {
                return "none";
            }
            if (ratio === 1) {
                return "up";
            }
            return ratio < BAD_DAY ? "down" : "pending";
        },
        // Rounded down, so a day with an outage never reads 100 %
        format(ratio) {
            return `${Math.floor(ratio * 10000) / 100}%`;
        },
    },
};
</script>

<style scoped>
.ui-days__bars {
    display: flex;
    gap: 2px;
    height: 1.75rem;
}

.ui-days__bar {
    flex: 1 1 0;
    min-width: 1px;
    border-radius: 2px;
    background-color: var(--border-strong);
}

.ui-days__bar--up {
    background-color: var(--color-up);
}

.ui-days__bar--pending {
    background-color: var(--color-pending);
}

.ui-days__bar--down {
    background-color: var(--color-down);
}

.ui-days__scale {
    display: flex;
    justify-content: space-between;
    margin-top: var(--space-1);
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

/* Ninety bars do not fit a phone: show the last 45 there */
@media (max-width: 550px) {
    .ui-days__bar:nth-last-child(n + 46) {
        display: none;
    }
}
</style>
