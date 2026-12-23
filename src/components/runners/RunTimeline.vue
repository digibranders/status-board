<template>
    <section class="ui-timeline" :aria-labelledby="headingId">
        <div class="ui-timeline__head">
            <h2 :id="headingId" class="ui-timeline__title">{{ $t("Timeline") }}</h2>
            <SegmentedControl
                :modelValue="range"
                :options="RANGES"
                :label="$t('Time range')"
                @update:model-value="$emit('update:range', $event)"
            />
        </div>

        <div class="ui-timeline__body">
            <RunChart
                :samples="samples"
                :cpu-count="overview.cpuCount"
                :mem-total="memTotal"
                :from="overview.range.from"
                :to="overview.range.to"
                @area="inset = $event"
            />

            <div v-for="lane in lanes" :key="lane.label" class="ui-timeline__lane">
                <span class="ui-timeline__caption" :style="{ paddingLeft: `${inset.left}px` }">{{ lane.label }}</span>
                <LaneRow
                    label=""
                    :items="lane.items"
                    :from="overview.range.from"
                    :to="overview.range.to"
                    :inset="inset"
                    @hover="activeId = $event"
                />
            </div>
            <p v-if="lanes.length === 0" class="ui-timeline__none">{{ $t("No runs in this range") }}</p>

            <!-- Not a live region: each bar already has these words as its name -->
            <p class="ui-timeline__focus">{{ focusText }}</p>
        </div>
    </section>
</template>

<script>
import { useId } from "vue";
import { runDuration, runState } from "../../util-runners";
import LaneRow from "./LaneRow.vue";
import RunChart from "./RunChart.vue";

export default {
    name: "RunTimeline",
    components: { LaneRow, RunChart },
    props: {
        /** Reply of getCiOverview */
        overview: {
            type: Object,
            required: true,
        },
        /** 1h, 6h or 24h */
        range: {
            type: String,
            default: "6h",
        },
    },
    emits: [ "update:range" ],
    setup() {
        return { headingId: useId() };
    },
    data() {
        return {
            RANGES: [ "1h", "6h", "24h" ],
            // Pixels between the chart canvas and its plot area, set by the chart
            inset: { left: 40,
                right: 0 },
            activeId: null,
        };
    },
    computed: {
        /**
         * @returns {Array<Array<?number>>} Series as [ts, millicores, bytes] for the chart
         */
        samples() {
            return (this.overview.series ?? []).map((p) => [ p.ts, p.cpu, p.mem ]);
        },

        /**
         * @returns {?number} Installed memory from the newest sample that has it
         */
        memTotal() {
            const series = this.overview.series ?? [];
            for (let i = series.length - 1; i >= 0; i--) {
                if (series[i].memTotal > 0) {
                    return series[i].memTotal;
                }
            }
            return null;
        },

        /**
         * @returns {{label: string, items: object[]}[]} One lane per repo with a bar and a wait line per run
         */
        lanes() {
            return (this.overview.lanes ?? []).map((lane) => ({
                label: lane.label === "Other" ? this.$t("Other") : lane.label,
                items: lane.runs.flatMap((run) => this.itemsFor(run)),
            }));
        },

        /**
         * @returns {Map<number, object>} Every run on the timeline by id
         */
        runsById() {
            const map = new Map();
            for (const lane of this.overview.lanes ?? []) {
                for (const run of lane.runs) {
                    map.set(run.id, run);
                }
            }
            return map;
        },

        /**
         * @returns {string} The focused or hovered run in words, or a hint
         */
        focusText() {
            const run = this.runsById.get(this.activeId);
            return run ? this.describe(run) : this.$t("Hover or focus a run to see its details.");
        },
    },
    methods: {
        /**
         * The lane items of one run: its wait as a thin line, then the bar.
         * @param {object} run PublicRun
         * @returns {object[]} Items for LaneRow
         */
        itemsFor(run) {
            const items = [];
            if (Number.isFinite(run.queuedAt) && Number.isFinite(run.startedAt) && run.startedAt > run.queuedAt) {
                items.push({ thin: true,
                    start: run.queuedAt,
                    end: run.startedAt });
            }
            if (Number.isFinite(run.startedAt)) {
                const description = this.describe(run);
                items.push({
                    id: run.id,
                    start: run.startedAt,
                    end: run.completedAt ?? this.overview.range.to,
                    tone: runState(run).tone,
                    title: description,
                    text: run.jobName,
                    to: `/runners/runs/${run.id}`,
                });
            }
            return items;
        },

        /**
         * @param {object} run PublicRun
         * @returns {string} Time, repo, job, wait, length and state
         */
        describe(run) {
            const ran = Number.isFinite(run.durationSeconds)
                ? run.durationSeconds
                : run.status === "in_progress" ? this.overview.range.to - run.startedAt : null;
            return this.$t("runTimelineLine", {
                time: this.$root.unixToDayjs(run.startedAt).format("HH:mm"),
                repo: run.repo,
                job: run.jobName,
                waited: runDuration(run.waitSeconds),
                ran: runDuration(ran),
                state: this.$t(runState(run).label),
            });
        },
    },
};
</script>

<style scoped>
.ui-timeline {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-timeline__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-timeline__title {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-timeline__body {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
}

.ui-timeline__lane {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
}

.ui-timeline__caption {
    overflow: hidden;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-timeline__none,
.ui-timeline__focus {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-timeline__focus {
    min-height: 1.25rem;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}
</style>
