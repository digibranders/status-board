<template>
    <transition name="slide-fade" appear>
        <div class="ui-run">
            <PageHeader :title="title">
                <template #breadcrumb>
                    <router-link to="/runners">{{ $t("Runners") }}</router-link>
                    <span aria-hidden="true">/</span>
                    <router-link to="/runners/runs">{{ $t("Runs") }}</router-link>
                    <template v-if="run">
                        <span aria-hidden="true">/</span>
                        <router-link :to="repoTo">{{ run.repo }}</router-link>
                    </template>
                </template>

                <template v-if="run" #leading>
                    <span class="ui-run__state" :class="`ui-run__state--${runLook.tone}`">
                        <font-awesome-icon :icon="runLook.icon" aria-hidden="true" />
                        <span class="ui-run__sr-only">{{ $t(runLook.label) }}</span>
                    </span>
                </template>

                <template v-if="run" #meta>
                    <span class="ui-run__meta">
                        <span v-if="workflow.title" class="ui-run__meta-item">
                            {{ workflow.workflowName }}<template v-if="workflow.number"> #{{ workflow.number }}</template>
                        </span>
                        <span v-if="startedBy" class="ui-run__meta-item">{{ startedBy }}</span>
                        <a v-if="workflow.prNumber" :href="`https://github.com/${run.repo}/pull/${workflow.prNumber}`" target="_blank" rel="noopener noreferrer" class="ui-run__meta-item ui-run__meta-link">
                            {{ $t("Pull request #{number}", { number: workflow.prNumber }) }}
                        </a>
                        <span v-if="run.branch" class="ui-run__meta-item ui-run__mono">{{ run.branch }}</span>
                        <span v-if="run.sha" class="ui-run__meta-item ui-run__mono">{{ run.sha.slice(0, 7) }}</span>
                        <span v-if="whenText" class="ui-run__meta-item ui-run__mono">{{ whenText }}</span>
                    </span>
                </template>

                <template v-if="githubUrl" #actions>
                    <AppButton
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

            <div v-else-if="run" class="ui-run__layout">
                <RunJobs
                    class="ui-run__jobs"
                    :jobs="shownJobs"
                    :current-id="run.id"
                    :server-id="run.serverId"
                    :server-name="run.serverName"
                />

                <div class="ui-run__main">
                    <div class="ui-run__job-head">
                        <h2 class="ui-run__job-title">
                            <router-link :to="jobTo" class="ui-run__title-link">{{ run.jobName }}</router-link>
                        </h2>
                        <AppBadge :variant="state.tone">
                            <font-awesome-icon :icon="state.icon" aria-hidden="true" />
                            {{ $t(state.label) }}
                        </AppBadge>
                        <AppBadge v-if="ratio" variant="pending">{{ $t("{ratio} usual", { ratio }) }}</AppBadge>
                    </div>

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

                    <p v-if="liveError" class="ui-run__note" role="status">
                        {{ liveError }}
                        <AppButton size="sm" variant="ghost" @click="loadLive">{{ $t("Try again") }}</AppButton>
                    </p>
                    <RunSteps
                        v-if="steps.length || (live?.connected === false && !ended)"
                        :key="run.id"
                        :run-id="run.id"
                        :server-id="run.serverId"
                        :steps="steps"
                        :connected="live ? live.connected : null"
                        :ended="ended"
                        :github-url="githubUrl"
                    />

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
                </div>
            </div>
        </div>
    </transition>
</template>

<script>
import LaneRow from "../components/runners/LaneRow.vue";
import RunChart from "../components/runners/RunChart.vue";
import RunJobs from "../components/runners/RunJobs.vue";
import RunSteps from "../components/runners/RunSteps.vue";
import { avgCores, debounce, eventLabel, memShare, mergeSteps, repoTo, runDuration, runState, slowRatio, workflowTo } from "../util-runners";
import { formatBytes } from "../util-servers";
import servers from "../mixins/servers";

const NOT_FOUND = "Run not found";
const LIVE_POLL_MS = 5000;
const LIVE_RETRY_SEC = 30;

export default {
    name: "RunnerRun",
    components: { LaneRow, RunChart, RunJobs, RunSteps },
    mixins: [ servers ],
    data() {
        return {
            loading: true,
            error: "",
            notFound: false,
            run: null,
            // The workflow run the job belongs to, and its other jobs on our runners
            workflow: null,
            jobs: [],
            // Answer of getCiRunLive, null until GitHub was asked
            live: null,
            liveError: "",
            now: Math.floor(Date.now() / 1000),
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
         * @returns {{tone: string, icon: string, label: string}} Look of the whole workflow run
         */
        runLook() {
            return runState(this.workflow);
        },

        /**
         * @returns {string} Title of the run as GitHub shows it, or the workflow for runs that came without one
         */
        title() {
            return this.run ? this.workflow.title || this.workflow.workflowName || this.run.jobName : this.$t("runTitle", { id: this.runIdText });
        },

        /**
         * @returns {string} What started the run and who did, as far as GitHub said
         */
        startedBy() {
            const event = this.$t(eventLabel(this.workflow.event));
            return event && this.workflow.actor ? this.$t("{event} by {actor}", { event, actor: this.workflow.actor }) : event;
        },

        /**
         * @returns {object[]} Every job when GitHub can be asked, otherwise the ones that ran here
         */
        shownJobs() {
            return this.live?.jobs.length ? this.live.jobs : this.jobs;
        },

        /**
         * @returns {object[]} Steps of the job, live when GitHub can be asked
         */
        steps() {
            return mergeSteps(this.run.steps, this.live?.steps ?? [], this.now);
        },

        /**
         * @returns {boolean} Whether the job ended, by GitHub's word when it is known
         */
        ended() {
            const job = this.live?.jobs.find(({ id }) => id === this.run.id) ?? this.run;
            return job.status === "completed";
        },

        /**
         * @returns {boolean} Whether GitHub may still have news about this run
         */
        liveGoing() {
            if (this.run === null) {
                return false;
            }
            return this.live ? this.live.jobs.some((job) => job.status !== "completed") : this.run.status !== "completed";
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
                // Another job of the same run keeps the page in place, and with it the focus in the list of jobs
                const sameRun = this.run !== null && this.shownJobs.some((job) => job.id === this.runId);
                if (!sameRun) {
                    this.run = null;
                    this.live = null;
                }
                this.liveError = "";
                this.loadedOnce = false;
                this.load({ silent: sameRun });
            }
        },
    },
    created() {
        this.scheduleLoad = debounce(() => this.load({ silent: true }));
        // Numbers of the last question to GitHub and of the newest answer on screen
        this.liveAsked = 0;
        this.liveShown = 0;
        this.liveErrorAt = 0;
    },
    mounted() {
        this.$root.emitter.on("ciRunsChanged", this.scheduleLoad);
        this.load();
        this.poll = setInterval(() => {
            this.now = Math.floor(Date.now() / 1000);
            const waiting = this.liveError !== "" && this.now < this.liveErrorAt + LIVE_RETRY_SEC;
            // Nobody looks at a hidden page, and every question counts against GitHub's limit
            if (this.liveGoing && !waiting && !document.hidden) {
                this.loadLive();
            }
        }, LIVE_POLL_MS);
    },
    beforeUnmount() {
        this.$root.emitter.off("ciRunsChanged", this.scheduleLoad);
        this.scheduleLoad.cancel();
        clearInterval(this.poll);
        this.requestSeq++;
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
                    if (this.live && this.run?.id !== reply.run.id) {
                        // The jobs are the same, the steps belong to the job that was open before
                        this.live = { ...this.live, steps: [] };
                    }
                    this.run = reply.run;
                    this.workflow = reply.workflow;
                    this.jobs = reply.jobs;
                    this.now = Math.floor(Date.now() / 1000);
                    this.error = "";
                    this.notFound = false;
                    this.loadedOnce = true;
                    this.loadLive();
                })
                .catch((err) => {
                    if (seq !== this.requestSeq) {
                        return;
                    }
                    if (err?.message === NOT_FOUND) {
                        this.run = null;
                        this.live = null;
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
         * Ask GitHub for the jobs and steps of this run. The page works without the answer.
         * @returns {Promise<void>} Resolves when the request settles
         */
        loadLive() {
            const id = this.run.id;
            const asked = ++this.liveAsked;
            // A slow answer must not replace a newer one
            const current = () => {
                if (this.run?.id !== id || asked < this.liveShown) {
                    return false;
                }
                this.liveShown = asked;
                return true;
            };
            return this.callServersQuiet("getCiRunLive", id)
                .then((reply) => {
                    if (current()) {
                        this.live = { connected: reply.connected, jobs: reply.jobs, steps: reply.steps };
                        this.liveError = "";
                    }
                })
                .catch((err) => {
                    if (current()) {
                        this.liveError = err?.message || this.$t("GitHub did not answer. Try again.");
                        this.liveErrorAt = Math.floor(Date.now() / 1000);
                    }
                });
        },

        /**
         * @returns {?number} Length of the run, read at render; the time so far for one in progress, null when unknown
         */
        durationNow() {
            const run = this.run;
            if (run.status === "in_progress" && !run.stale && Number.isFinite(run.startedAt)) {
                return Math.max(0, this.now - run.startedAt);
            }
            return run.durationSeconds;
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

.ui-run__meta-link {
    color: var(--text-secondary);
}

.ui-run__meta-link:hover {
    color: var(--text-primary);
}

.ui-run__meta-link:focus-visible,
.ui-run__history-bar:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-run__mono {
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

.ui-run__layout {
    display: grid;
    grid-template-columns: 15rem minmax(0, 1fr);
    align-items: start;
    gap: var(--space-5);
}

.ui-run__jobs {
    position: sticky;
    top: var(--space-4);
}

.ui-run__main {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
}

.ui-run__job-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
}

.ui-run__job-title {
    margin: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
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

@media (max-width: 1100px) {
    .ui-run__layout {
        grid-template-columns: minmax(0, 1fr);
    }

    .ui-run__jobs {
        position: static;
    }
}

@media (max-width: 720px) {
    .ui-run__tiles {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}
</style>
