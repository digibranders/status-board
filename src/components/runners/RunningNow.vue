<template>
    <section class="ui-now" :aria-labelledby="headingId">
        <div class="ui-now__main">
            <h2 :id="headingId" class="ui-now__title">
                <template v-if="running">
                    <font-awesome-icon icon="play" class="ui-now__icon" aria-hidden="true" />
                    {{ $t("Running now") }}
                </template>
                <template v-else>{{ $t("Idle") }}</template>
            </h2>

            <template v-if="running">
                <router-link :to="`/runners/runs/${running.id}`" class="ui-now__job">
                    <span class="ui-now__repo">{{ running.repo }}</span>
                    <span class="ui-now__name">{{ running.jobName }}</span>
                </router-link>
                <p v-if="running.branch" class="ui-now__branch">
                    <span class="ui-now__muted">{{ $t("Branch") }}</span>
                    {{ running.branch }}
                </p>

                <div class="ui-now__progress">
                    <div class="ui-now__times">
                        <span class="ui-now__elapsed">{{ duration(elapsed) }}</span>
                        <span v-if="Number.isFinite(running.usualSeconds)" class="ui-now__muted">
                            {{ $t("usual {time}", { time: duration(running.usualSeconds) }) }}
                        </span>
                    </div>
                    <span
                        class="ui-now__track"
                        role="progressbar"
                        aria-valuemin="0"
                        aria-valuemax="100"
                        :aria-valuenow="percent ?? undefined"
                        :aria-label="$t('Elapsed against usual time')"
                    >
                        <span class="ui-now__fill" :style="{ width: `${percent ?? 0}%` }" />
                    </span>
                </div>

                <p v-if="load" class="ui-now__load">{{ load }}</p>
            </template>

            <p v-else-if="Number.isFinite(overview.idleSince)" class="ui-now__muted">
                {{ $t("Last job finished {time}", { time: ago(overview.idleSince) }) }}
            </p>
        </div>

        <div class="ui-now__queue">
            <h3 class="ui-now__subtitle">{{ $t("Up next ({n} waiting)", { n: queue.length }) }}</h3>
            <p v-if="queue.length === 0" class="ui-now__muted">{{ $t("Nothing is waiting") }}</p>
            <ul v-else class="ui-now__list">
                <li v-for="job in shownQueue" :key="job.id" class="ui-now__wait">
                    <router-link :to="`/runners/runs/${job.id}`" class="ui-now__wait-link">
                        <span class="ui-now__repo">{{ job.repo }}</span>
                        <span class="ui-now__name">{{ job.jobName }}</span>
                    </router-link>
                    <span class="ui-now__wait-times">
                        <span v-if="job.waitedSeconds !== null" class="ui-now__wait-time">{{ $t("waited {time}", { time: duration(job.waitedSeconds + sinceReply) }) }}</span>
                        <span v-if="Number.isFinite(job.startsInSeconds)" class="ui-now__wait-time">{{ startsText(job) }}</span>
                    </span>
                </li>
            </ul>
            <p v-if="hiddenCount > 0" class="ui-now__muted">{{ $t("+{n} more", { n: hiddenCount }) }}</p>
        </div>
    </section>
</template>

<script>
import { useId } from "vue";
import { progressPercent, runDuration } from "../../util-runners";
import { formatBytes } from "../../util-servers";
import servers from "../../mixins/servers";

// Waiting jobs listed before the rest fold into "+n more"
const QUEUE_SHOWN = 5;

export default {
    name: "RunningNow",
    mixins: [ servers ],
    props: {
        /** Reply of getCiOverview */
        overview: {
            type: Object,
            required: true,
        },
    },
    setup() {
        return { headingId: useId() };
    },
    data() {
        return {
            // Wall clock at the last reply and now, so the numbers tick between replies
            receivedAt: Date.now(),
            nowMs: Date.now(),
            ticker: null,
        };
    },
    computed: {
        /**
         * @returns {?object} The running job, or null when the machine is idle
         */
        running() {
            return this.overview.running ?? null;
        },

        /**
         * @returns {object[]} Waiting jobs, oldest first
         */
        queue() {
            return this.overview.queue ?? [];
        },

        /**
         * @returns {object[]} The jobs that are listed
         */
        shownQueue() {
            return this.queue.slice(0, QUEUE_SHOWN);
        },

        /**
         * @returns {number} Jobs past the listed ones
         */
        hiddenCount() {
            return Math.max(0, this.queue.length - QUEUE_SHOWN);
        },

        /**
         * @returns {boolean} True while a number on screen grows with the clock
         */
        ticking() {
            return this.running !== null || this.queue.length > 0;
        },

        /**
         * @returns {number} Whole seconds since the reply arrived
         */
        sinceReply() {
            return Math.max(0, Math.floor((this.nowMs - this.receivedAt) / 1000));
        },

        /**
         * @returns {number} Seconds the job has run
         */
        elapsed() {
            return (this.running?.elapsedSeconds ?? 0) + this.sinceReply;
        },

        /**
         * @returns {?number} Percent of the usual time, or null without a usual time
         */
        percent() {
            return progressPercent(this.elapsed, this.running?.usualSeconds);
        },

        /**
         * @returns {string} CPU and memory of the machine in one line, empty before the first sample
         */
        load() {
            const run = this.running;
            if (!run || !Number.isFinite(run.cpuMillicores)) {
                return "";
            }
            const n = (run.cpuMillicores / 1000).toFixed(1);
            const size = Number.isFinite(run.memBytes) ? formatBytes(run.memBytes) : "-";
            return run.cpuCount > 0
                ? this.$t("CPU {n} of {cores} cores, memory {size}", { n, cores: run.cpuCount, size })
                : this.$t("CPU {n} cores, memory {size}", { n, size });
        },
    },
    watch: {
        overview: {
            handler() {
                this.receivedAt = Date.now();
                this.nowMs = this.receivedAt;
            },
        },
        ticking: {
            immediate: true,
            handler(ticking) {
                clearInterval(this.ticker);
                this.ticker = ticking
                    ? setInterval(() => {
                        if (!document.hidden) {
                            this.nowMs = Date.now();
                        }
                    }, 1000)
                    : null;
            },
        },
    },
    beforeUnmount() {
        clearInterval(this.ticker);
        this.ticker = null;
    },
    methods: {
        duration: runDuration,

        /**
         * @param {{startsInSeconds: number}} job Waiting job with a start estimate
         * @returns {string} When the job should start, "starts soon" under a second
         */
        startsText(job) {
            const left = Math.max(0, job.startsInSeconds - this.sinceReply);
            return left < 1 ? this.$t("starts soon") : this.$t("starts in about {time}", { time: this.duration(left) });
        },
    },
};
</script>

<style scoped>
.ui-now {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    overflow: hidden;
}

.ui-now__main,
.ui-now__queue {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
    padding: var(--space-3) var(--space-4);
}

.ui-now__queue {
    border-left: 1px solid var(--border-subtle);
}

.ui-now__title,
.ui-now__subtitle {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-now__icon {
    color: var(--color-accent-400);
}

.ui-now__job,
.ui-now__wait-link {
    display: flex;
    flex-direction: column;
    min-width: 0;
    color: var(--text-primary);
    text-decoration: none;
}

.ui-now__job:focus-visible,
.ui-now__wait-link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}

.ui-now__repo {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-now__name {
    overflow: hidden;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-now__branch,
.ui-now__load,
.ui-now__muted {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-now__branch {
    overflow: hidden;
    font-family: var(--font-mono);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-now__branch .ui-now__muted {
    margin-right: var(--space-1);
    font-family: inherit;
    color: var(--text-tertiary);
}

.ui-now__load {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-now__progress {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
}

.ui-now__times {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-now__elapsed {
    font-family: var(--font-mono);
    font-size: var(--text-size-stat);
    font-variant-numeric: tabular-nums;
    font-weight: 600;
}

.ui-now__times .ui-now__muted {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-now__track {
    display: block;
    height: 0.375rem;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background-color: var(--surface-hover);
}

.ui-now__fill {
    display: block;
    height: 100%;
    border-radius: var(--radius-pill);
    background-color: var(--color-accent-500);
    transition: width var(--duration-fast) var(--ease-out);
}

.ui-now__list {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-now__wait {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
    font-size: var(--text-size-body-sm);
}

.ui-now__wait-times {
    flex: none;
    font-family: var(--font-mono);
    font-size: var(--text-size-caption);
    font-variant-numeric: tabular-nums;
    text-align: right;
    color: var(--text-secondary);
}

.ui-now__wait-time {
    display: block;
}

@media (max-width: 720px) {
    .ui-now {
        grid-template-columns: minmax(0, 1fr);
    }

    .ui-now__queue {
        border-top: 1px solid var(--border-subtle);
        border-left: 0;
    }
}

@media (prefers-reduced-motion: reduce) {
    .ui-now__fill {
        transition: none;
    }
}
</style>
