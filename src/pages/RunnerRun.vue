<template>
    <transition name="slide-fade" appear>
        <div class="ui-run">
            <PageHeader :title="run ? run.jobName : $t('runTitle', { id: runIdText })">
                <router-link v-if="run" :to="jobTo" class="ui-run__title-link">{{ run.jobName }}</router-link>
                <template v-else>{{ $t("runTitle", { id: runIdText }) }}</template>

                <template #breadcrumb>
                    <router-link to="/runners">{{ $t("Runners") }}</router-link>
                    <span aria-hidden="true">/</span>
                    <router-link to="/runners/runs">{{ $t("Runs") }}</router-link>
                    <span aria-hidden="true">/</span>
                    <span>#{{ runIdText }}</span>
                </template>

                <template v-if="run" #leading>
                    <span class="ui-run__state" :class="`ui-run__state--${state.tone}`">
                        <font-awesome-icon :icon="state.icon" aria-hidden="true" />
                        <span class="ui-run__sr-only">{{ $t(state.label) }}</span>
                    </span>
                </template>

                <template v-if="run" #meta>
                    <span class="ui-run__meta">
                        <router-link :to="repoTo" class="ui-run__meta-item ui-run__machine">{{ run.repo }}</router-link>
                        <span v-if="run.branch" class="ui-run__meta-item ui-run__mono">{{ run.branch }}</span>
                        <span v-if="run.sha" class="ui-run__meta-item ui-run__mono">{{ run.sha.slice(0, 7) }}</span>
                        <span v-if="whenText" class="ui-run__meta-item ui-run__mono">{{ whenText }}</span>
                        <router-link :to="`/runners/machines/${run.serverId}`" class="ui-run__meta-item ui-run__machine">
                            {{ run.serverName }}
                        </router-link>
                    </span>
                </template>

                <template v-if="run" #actions>
                    <AppBadge :variant="state.tone">
                        <font-awesome-icon :icon="state.icon" aria-hidden="true" />
                        {{ $t(state.label) }}
                    </AppBadge>
                    <AppBadge v-if="ratio" variant="pending">{{ $t("{ratio} usual", { ratio }) }}</AppBadge>
                    <AppButton
                        v-if="githubUrl"
                        variant="secondary"
                        :href="githubUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {{ $t("Open on GitHub") }}
                        <template #icon>
                            <font-awesome-icon icon="external-link-alt" aria-hidden="true" />
                        </template>
                    </AppButton>
                </template>
            </PageHeader>

            <template v-if="loading">
                <div class="ui-run__tiles">
                    <Skeleton v-for="n in 4" :key="n" height="5.5rem" />
                </div>
                <Skeleton height="16rem" />
                <Skeleton height="10rem" />
            </template>

            <EmptyState
                v-else-if="notFound"
                icon="search"
                :title="$t('Run not found')"
            >
                <AppButton variant="primary" to="/runners/runs">{{ $t("Back to runs") }}</AppButton>
            </EmptyState>

            <div v-else-if="error" class="ui-run__error" role="alert">
                <span class="ui-run__error-text">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    {{ error }}
                </span>
                <AppButton size="sm" variant="secondary" @click="load()">
                    {{ $t("Try again") }}
                </AppButton>
            </div>

            <template v-else-if="run">
                <div class="ui-run__tiles">
                    <StatTile
                        :label="$t('Duration')"
                        :value="seconds(durationNow())"
                        :hint="Number.isFinite(run.usualSeconds) ? $t('usual {time}', { time: seconds(run.usualSeconds) }) : ''"
                        :tone="run.slow ? 'pending' : ''"
                    />
                    <StatTile
                        :label="$t('Waited for runner')"
                        :value="seconds(run.waitSeconds)"
                        :tone="run.waited ? 'pending' : ''"
                    />
                    <StatTile :label="$t('CPU time')" :value="seconds(run.cpuSeconds)" :hint="coresHint" />
                    <StatTile
                        :label="$t('Peak memory')"
                        :value="Number.isFinite(run.memPeak) ? bytes(run.memPeak) : '-'"
                        :hint="memoryHint"
                        :tone="run.heavy ? 'down' : ''"
                    />
                </div>

                <section class="ui-run__panel" :aria-label="$t('Resource use')">
                    <template v-if="hasChart">
                        <RunChart
                            :samples="run.samples"
                            :cpu-count="run.cpuCount"
                            :mem-total="run.memTotal"
                            :from="windowFrom"
                            :to="windowTo"
                            @area="inset = $event"
                        />
                        <LaneRow
                            v-if="laneItems.length"
                            :label="$t('Steps')"
                            :items="laneItems"
                            :from="windowFrom"
                            :to="windowTo"
                            :inset="inset"
                        />
                    </template>
                    <div v-if="panelNote" class="ui-run__none">
                        <p v-if="panelNote.title" class="ui-run__none-title">{{ $t(panelNote.title) }}</p>
                        <p class="ui-run__note">{{ $t(panelNote.text) }}</p>
                    </div>
                </section>

                <section v-if="run.steps.length" class="ui-run__section">
                    <h2 class="ui-run__heading">{{ $t("Steps") }}</h2>
                    <div class="ui-run__scroll">
                        <table class="ui-run__table">
                            <thead>
                                <tr>
                                    <th scope="col">{{ $t("Step") }}</th>
                                    <th scope="col" class="ui-run__num">{{ $t("Took") }}</th>
                                    <th scope="col" class="ui-run__num">{{ $t("Usual") }}</th>
                                    <th scope="col">{{ $t("Against usual") }}</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="step in run.steps" :key="step.number ?? step.name">
                                    <td>
                                        <span class="ui-run__step">
                                            <font-awesome-icon
                                                v-if="conclusionIcon(step)"
                                                :icon="conclusionIcon(step).icon"
                                                :class="`ui-run__tone--${conclusionIcon(step).tone}`"
                                                aria-hidden="true"
                                            />
                                            <span v-if="conclusionIcon(step)" class="ui-run__sr-only">
                                                {{ $t(conclusionIcon(step).label) }}
                                            </span>
                                            {{ step.name }}
                                        </span>
                                    </td>
                                    <td class="ui-run__num">{{ seconds(step.seconds) }}</td>
                                    <td class="ui-run__num ui-run__muted">{{ seconds(step.usualSeconds) }}</td>
                                    <td>
                                        <span v-if="stepRatio(step) !== null" class="ui-run__versus">
                                            <span
                                                class="ui-run__versus-bar"
                                                :class="{ 'ui-run__versus-bar--slow': step.slow }"
                                                :style="{ width: `${stepBar(step)}%` }"
                                                aria-hidden="true"
                                            />
                                            <span class="ui-run__num" :class="{ 'ui-run__tone--pending': step.slow }">
                                                {{ stepRatio(step).toFixed(1) }}x
                                            </span>
                                            <span v-if="step.slow" class="ui-run__tone--pending">{{ $t("Slow") }}</span>
                                        </span>
                                        <span v-else class="ui-run__muted">-</span>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </section>

                <section v-if="run.history.length" class="ui-run__section">
                    <h2 class="ui-run__heading">
                        {{ run.history.length === 1 ? $t("Last run of this job") : $t("Last {n} runs of this job", { n: run.history.length }) }}
                    </h2>
                    <ul class="ui-run__history">
                        <li v-for="past in run.history" :key="past.id" class="ui-run__history-item">
                            <router-link
                                :to="`/runners/runs/${past.id}`"
                                class="ui-run__history-bar"
                                :class="historyClass(past)"
                                :style="{ height: `${historyHeight(past)}%` }"
                                :title="historyTitle(past)"
                                :aria-label="historyTitle(past)"
                                :aria-current="past.id === run.id ? 'page' : null"
                            />
                            <font-awesome-icon
                                v-if="historyMark(past)"
                                :icon="historyMark(past).icon"
                                class="ui-run__history-mark"
                                :class="`ui-run__tone--${historyMark(past).tone}`"
                                aria-hidden="true"
                            />
                        </li>
                    </ul>
                    <p class="ui-run__note">{{ $t("Oldest to newest") }}</p>
                </section>
            </template>
        </div>
    </transition>
</template>

<script>
import LaneRow from "../components/runners/LaneRow.vue";
import RunChart from "../components/runners/RunChart.vue";
import { avgCores, debounce, memShare, repoTo, runDuration, runState, slowRatio, workflowTo } from "../util-runners";
import { formatBytes } from "../util-servers";
import servers from "../mixins/servers";

const NOT_FOUND = "Run not found";
// A bar for a step this many times slower than usual (or more) fills the cell
const BAR_FULL_RATIO = 4;

export default {
    name: "RunnerRun",
    components: { LaneRow, RunChart },
    mixins: [ servers ],
    data() {
        return {
            loading: true,
            error: "",
            notFound: false,
            run: null,
            loadedOnce: false,
            requestSeq: 0,
            inset: { left: 40, right: 0 },
        };
    },
    computed: {
        /**
         * @returns {string} The route param as it was typed
         */
        runIdText() {
            return String(this.$route.params.runId ?? "");
        },

        /**
         * @returns {?number} The run id, or null when the address is not a positive whole number
         */
        runId() {
            if (!/^\d+$/.test(this.runIdText)) {
                return null;
            }
            const id = Number.parseInt(this.runIdText, 10);
            return Number.isSafeInteger(id) && id > 0 ? id : null;
        },

        /**
         * @returns {string} Address of the repo page
         */
        repoTo() {
            return repoTo(this.run.repo);
        },

        /**
         * @returns {object} Address of the page of this run's job
         */
        jobTo() {
            return workflowTo(this.run);
        },

        /**
         * @returns {{tone: string, icon: string, label: string}} Status look
         */
        state() {
            return runState(this.run);
        },

        /**
         * What to say about the run's resource use, by the run's real state.
         * @returns {?{title?: string, text: string}} En.json keys, or null when the chart says it all
         */
        panelNote() {
            const run = this.run;
            if (run.stale) {
                return { text: "GitHub never reported the end of this run." };
            }
            if (run.status === "queued") {
                return { text: "Waiting for a runner." };
            }
            if (run.status === "in_progress") {
                return { text: "This run is still going." };
            }
            if (run.startedAt === null) {
                return { text: "This run never started." };
            }
            if (!this.hasChart) {
                return run.metricsFinal
                    ? { title: "No resource data", text: "The agent sent nothing during this run." }
                    : { text: "Resource numbers arrive within a minute." };
            }
            return null;
        },

        /**
         * @returns {?string} How many times the usual duration, for a slow run
         */
        ratio() {
            return slowRatio(this.run);
        },

        /**
         * GitHub's address is untrusted, only a secure link is shown.
         * @returns {string} The link, or an empty string
         */
        githubUrl() {
            const url = this.run?.htmlUrl;
            return typeof url === "string" && url.startsWith("https://") ? url : "";
        },

        /**
         * @returns {string} When the run started, or was queued
         */
        whenText() {
            const t = this.run.startedAt ?? this.run.queuedAt;
            return Number.isFinite(t) ? this.$root.toDayjs(t * 1000).format("YYYY-MM-DD HH:mm") : "";
        },

        /**
         * @returns {string} Average cores busy, as a sentence, or an empty string
         */
        coresHint() {
            const cores = avgCores(this.run.cpuSeconds, this.run.durationSeconds);
            if (cores === null) {
                return "";
            }
            const n = cores.toFixed(1);
            return this.run.cpuCount > 0 ? this.$t("avg {n} of {count} cores", { n, count: this.run.cpuCount }) : this.$t("avg {n} cores", { n });
        },

        /**
         * @returns {string} Peak memory as a share of the machine's memory, or an empty string
         */
        memoryHint() {
            const share = memShare(this.run.memPeak, this.run.memTotal);
            return share === null ? "" : this.$t("{share}% of {total}", { share: Math.round(share), total: formatBytes(this.run.memTotal) });
        },

        /**
         * @returns {boolean} True when there is something to draw. A run that never started has no window.
         */
        hasChart() {
            return this.run.startedAt !== null && Array.isArray(this.run.samples) && this.run.samples.length > 0;
        },

        /**
         * @returns {number} Start of the run's window, unix seconds
         */
        windowFrom() {
            return this.run.startedAt ?? 0;
        },

        /**
         * The end of the run, or the newest sample, or now for a run still going.
         * @returns {number} End of the run's window, unix seconds, always after the start
         */
        windowTo() {
            let end = this.run.completedAt;
            if (!Number.isFinite(end)) {
                const newest = this.run.samples.at(-1)?.[0];
                if (Number.isFinite(newest)) {
                    end = newest;
                } else {
                    // A stale run never ended, so it does not stretch to now
                    end = this.run.stale ? this.windowFrom + 1 : Math.floor(Date.now() / 1000);
                }
            }
            return Math.max(end, this.windowFrom + 1);
        },

        /**
         * @returns {object[]} Steps that started, as bars for the lane
         */
        laneItems() {
            const items = [];
            for (const step of this.run.steps) {
                if (!Number.isFinite(step.startedAt)) {
                    continue;
                }
                let tone = "neutral";
                if (step.conclusion === "failure") {
                    tone = "down";
                } else if (step.slow) {
                    tone = "pending";
                }
                const parts = [ step.name, this.seconds(step.seconds) ];
                if (step.slow) {
                    parts.push(this.$t("Slow"));
                }
                if (step.conclusion === "failure") {
                    parts.push(this.$t("Failed"));
                }
                items.push({
                    start: step.startedAt,
                    end: Number.isFinite(step.completedAt) ? step.completedAt : this.windowTo,
                    tone,
                    title: parts.join(", "),
                    text: step.name,
                });
            }
            return items;
        },

        /**
         * @returns {number} Longest finished run in the history, for scaling the bars
         */
        historyMax() {
            return Math.max(1, ...this.run.history.map((h) => (Number.isFinite(h.durationSeconds) ? h.durationSeconds : 0)));
        },
    },
    watch: {
        "$route.params.runId"(id) {
            // The address also changes when leaving for another page, and that must not load.
            if (id !== undefined) {
                this.scheduleLoad.cancel();
                this.run = null;
                this.loadedOnce = false;
                this.load();
            }
        },
    },
    created() {
        this.scheduleLoad = debounce(() => this.load({ silent: true }));
    },
    mounted() {
        this.$root.emitter.on("ciRunsChanged", this.scheduleLoad);
        this.load();
    },
    beforeUnmount() {
        this.$root.emitter.off("ciRunsChanged", this.scheduleLoad);
        this.scheduleLoad.cancel();
    },
    methods: {
        seconds: runDuration,
        bytes: formatBytes,

        /**
         * Fetch the run the address names. Only the newest request may change the screen.
         * @param {object} loadOptions Load options
         * @param {boolean} loadOptions.silent Keep the page as it is while refreshing
         * @returns {Promise<void>} Resolves when the request settles
         */
        load({ silent = false } = {}) {
            const seq = ++this.requestSeq;
            if (this.runId === null) {
                this.notFound = true;
                this.loading = false;
                return Promise.resolve();
            }
            if (!silent) {
                this.loading = true;
                this.error = "";
                this.notFound = false;
            }
            // The page shows the error itself, so no toast
            return this.callServersQuiet("getCiRun", this.runId)
                .then((reply) => {
                    if (seq !== this.requestSeq) {
                        return;
                    }
                    this.run = reply.run;
                    this.error = "";
                    this.notFound = false;
                    this.loadedOnce = true;
                })
                .catch((err) => {
                    if (seq !== this.requestSeq) {
                        return;
                    }
                    if (err?.message === NOT_FOUND) {
                        this.run = null;
                        this.notFound = true;
                    } else if (!silent || !this.loadedOnce) {
                        this.error = err?.message || this.$t("Failed to load run");
                    }
                })
                .finally(() => {
                    if (seq === this.requestSeq) {
                        this.loading = false;
                    }
                });
        },

        /**
         * @returns {?number} Length of the run, read at render; the time so far for one in progress, null when unknown
         */
        durationNow() {
            const run = this.run;
            if (run.status === "in_progress" && !run.stale && Number.isFinite(run.startedAt)) {
                return Math.max(0, Math.floor(Date.now() / 1000) - run.startedAt);
            }
            return run.durationSeconds;
        },

        /**
         * @param {{conclusion: ?string}} step Step from the server
         * @returns {?{icon: string, tone: string, label: string}} Icon for a passed or failed step
         */
        conclusionIcon(step) {
            if (step.conclusion === "success") {
                return { icon: "check-circle", tone: "up", label: "Passed" };
            }
            if (step.conclusion === "failure") {
                return { icon: "times-circle", tone: "down", label: "Failed" };
            }
            return null;
        },

        /**
         * @param {{seconds: ?number, usualSeconds: ?number}} step Step from the server
         * @returns {?number} Took divided by usual, or null when either is missing
         */
        stepRatio(step) {
            return Number.isFinite(step.seconds) && step.usualSeconds > 0 ? step.seconds / step.usualSeconds : null;
        },

        /**
         * @param {object} step Step from the server
         * @returns {number} Bar width in percent of the cell
         */
        stepBar(step) {
            return Math.max(2, Math.min(1, this.stepRatio(step) / BAR_FULL_RATIO) * 100);
        },

        /**
         * @param {{durationSeconds: ?number}} past History entry
         * @returns {number} Bar height in percent of the longest run
         */
        historyHeight(past) {
            return Number.isFinite(past.durationSeconds) ? Math.max(4, (past.durationSeconds / this.historyMax) * 100) : 4;
        },

        /**
         * @param {{id: number, conclusion: ?string}} past History entry
         * @returns {object} Classes for the bar
         */
        historyClass(past) {
            const failed = past.conclusion === "failure" || past.conclusion === "timed_out";
            return {
                "ui-run__history-bar--current": past.id === this.run.id,
                "ui-run__history-bar--slow": past.id === this.run.id && this.run.slow,
                "ui-run__history-bar--failed": failed,
            };
        },

        /**
         * Icon under a bar, so colour never carries the result alone.
         * @param {{id: number, conclusion: ?string}} past History entry
         * @returns {?{icon: string, tone: string}} Mark of a failed run or of this run when slow
         */
        historyMark(past) {
            const classes = this.historyClass(past);
            if (classes["ui-run__history-bar--failed"]) {
                return { icon: "times-circle", tone: "down" };
            }
            return classes["ui-run__history-bar--slow"] ? { icon: "clock", tone: "pending" } : null;
        },

        /**
         * @param {{id: number, durationSeconds: ?number, conclusion: ?string}} past History entry
         * @returns {string} Duration and result in words, for the title and the accessible name
         */
        historyTitle(past) {
            const status = past.conclusion || Number.isFinite(past.durationSeconds) ? "completed" : "in_progress";
            const label = this.$t(runState({ status, conclusion: past.conclusion }).label);
            const slow = past.id === this.run.id && this.run.slow ? `, ${this.$t("Slow")}` : "";
            return `#${past.id}, ${this.seconds(past.durationSeconds)}, ${label}${slow}`;
        },
    },
};
</script>

<style scoped>
.ui-run {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
    max-width: 100%;
}

.ui-run :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-run__state {
    display: inline-flex;
    margin-right: var(--space-2);
    color: var(--text-tertiary);
}

.ui-run__state--up {
    color: var(--color-up);
}

.ui-run__state--down {
    color: var(--color-down);
}

.ui-run__state--pending {
    color: var(--color-pending);
}

.ui-run__state--accent {
    color: var(--color-accent-400);
}

.ui-run__meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
}

.ui-run__meta-item {
    min-width: 0;
    overflow-wrap: anywhere;
}

.ui-run__title-link {
    color: inherit;
    text-decoration: none;
}

.ui-run__title-link:hover {
    text-decoration: underline;
}

.ui-run__title-link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-run__machine {
    color: var(--text-secondary);
}

.ui-run__machine:hover {
    color: var(--text-primary);
}

.ui-run__machine:focus-visible,
.ui-run__history-bar:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-run__mono,
.ui-run__num {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-run__error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px solid color-mix(in srgb, var(--color-down) 35%, transparent);
    border-radius: var(--radius-panel);
    background-color: color-mix(in srgb, var(--color-down) 8%, var(--surface-raised));
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
}

.ui-run__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-run__tiles {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-3);
}

.ui-run__panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-4);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-run__note {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-run__none-title {
    margin: 0 0 var(--space-1);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-run__section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-run__heading {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-run__scroll {
    overflow-x: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-run__table {
    width: 100%;
    min-width: 34rem;
    border-collapse: collapse;
    font-size: var(--text-size-body-sm);
}

.ui-run__table th {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-size-caption);
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
    color: var(--text-secondary);
}

.ui-run__table td {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-run__table tbody tr:last-child td {
    border-bottom: 0;
}

.ui-run__table .ui-run__num {
    text-align: right;
}

.ui-run__step {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    overflow-wrap: anywhere;
}

.ui-run__versus {
    display: flex;
    align-items: center;
    gap: var(--space-2);
}

.ui-run__versus-bar {
    display: block;
    flex: none;
    max-width: 8rem;
    height: 0.5rem;
    border-radius: 2px;
    background-color: var(--text-tertiary);
    opacity: 0.6;
}

.ui-run__versus-bar--slow {
    background-color: var(--color-pending);
    opacity: 1;
}

.ui-run__muted {
    color: var(--text-secondary);
}

.ui-run__tone--up {
    color: var(--color-up);
}

.ui-run__tone--down {
    color: var(--color-down);
}

.ui-run__tone--pending {
    color: var(--color-pending);
}

.ui-run__history {
    display: flex;
    align-items: flex-end;
    gap: var(--space-1);
    height: 4rem;

    /* Room for the marks under the bars */
    margin: 0 0 1rem;
    padding: 0;
    list-style: none;
    border-bottom: 1px solid var(--border-default);
}

.ui-run__history-mark {
    position: absolute;
    top: calc(100% + 0.25rem);
    left: 50%;
    font-size: 0.625rem;
    transform: translateX(-50%);
}

.ui-run__history-item {
    position: relative;
    display: flex;
    flex: 1;
    align-items: flex-end;
    max-width: 1.5rem;
    height: 100%;
}

.ui-run__history-bar {
    display: block;
    width: 100%;
    min-height: 2px;
    border-radius: 3px 3px 0 0;
    background-color: var(--text-tertiary);
    opacity: 0.55;
}

.ui-run__history-bar:hover {
    opacity: 0.85;
}

.ui-run__history-bar--failed {
    background-color: var(--color-down);
}

.ui-run__history-bar--current {
    background-color: var(--color-accent-500);
    opacity: 1;
}

.ui-run__history-bar--slow {
    background-color: var(--color-pending);
}

.ui-run__sr-only {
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

@media (max-width: 720px) {
    .ui-run__tiles {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}
</style>
