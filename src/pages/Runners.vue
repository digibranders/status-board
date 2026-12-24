<template>
    <transition name="slide-fade" appear>
        <div class="ui-runners">
            <PageHeader :title="$t('Runners')">
                <template v-if="summary" #meta>
                    {{ $t(pluralKey(summary.today.runs, "runnersTodayMetaOne", "runnersTodayMeta"), { runs: summary.today.runs, failed: summary.today.failed }) }}
                </template>
            </PageHeader>

            <RunnersNav />

            <template v-if="loading">
                <Skeleton height="4rem" />
                <Skeleton height="12rem" />
            </template>

            <div v-else-if="error" class="ui-runners__error" role="alert">
                <span class="ui-runners__error-text">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    {{ error }}
                </span>
                <AppButton size="sm" variant="secondary" @click="load()">
                    {{ $t("Try again") }}
                </AppButton>
            </div>

            <EmptyState
                v-else-if="machines.length === 0"
                icon="play"
                :title="$t('No runner machines yet')"
                :description="$t('noRunnersText')"
            >
                <AppButton v-if="$root.canOpen('/runners/new')" variant="primary" to="/runners/new">
                    <template #icon><font-awesome-icon icon="plus" /></template>
                    {{ $t("Add runner") }}
                </AppButton>
            </EmptyState>

            <template v-else>
                <section class="ui-runners__section" :aria-label="$t('Machines')">
                    <router-link
                        v-for="machine in machines"
                        :key="machine.id"
                        :to="`/runners/machines/${machine.id}`"
                        class="ui-runners__machine"
                        :class="{ 'ui-runners__machine--load': showLoad }"
                    >
                        <StatusPill :status="machine.status || 'unknown'" />
                        <span class="ui-runners__machine-name">{{ machine.name }}</span>
                        <div
                            v-for="bar in bars(machine)"
                            :key="bar.key"
                            class="ui-runners__meter"
                        >
                            <span class="ui-runners__meter-top">
                                <span class="ui-runners__meter-label">{{ bar.label }}</span>
                                <span class="ui-runners__meter-value">{{ bar.display }}</span>
                            </span>
                            <span
                                class="ui-runners__track"
                                role="meter"
                                aria-valuemin="0"
                                aria-valuemax="100"
                                :aria-valuenow="bar.now"
                                :aria-valuetext="bar.now === undefined ? $t('Unknown') : bar.display"
                                :aria-label="bar.label"
                            >
                                <span
                                    class="ui-runners__fill"
                                    :class="`ui-runners__fill--${bar.tone}`"
                                    :style="{ width: `${bar.width}%` }"
                                />
                            </span>
                        </div>
                        <div v-if="showLoad" class="ui-runners__meter">
                            <span class="ui-runners__meter-top ui-runners__meter-top--stack">
                                <span class="ui-runners__meter-label">{{ $t("Load average") }}</span>
                                <span class="ui-runners__meter-value">{{ loadRaw }}</span>
                            </span>
                        </div>
                    </router-link>
                </section>

                <template v-if="overview">
                    <RunningNow :overview="overview" />
                    <AttentionList :items="attention" :error="attentionError" @retry="loadAttention()" />
                    <RunTimeline :overview="overview" :range="range" @update:range="changeRange" />
                </template>
                <div v-else-if="overviewError" class="ui-runners__error" role="alert">
                    <span class="ui-runners__error-text">
                        <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                        {{ overviewError }}
                    </span>
                    <AppButton size="sm" variant="secondary" @click="loadOverview()">
                        {{ $t("Try again") }}
                    </AppButton>
                </div>
                <template v-else>
                    <Skeleton height="7rem" />
                    <Skeleton height="16rem" />
                </template>

                <section class="ui-runners__section" :aria-labelledby="recentId">
                    <div class="ui-runners__section-head">
                        <h2 :id="recentId" class="ui-runners__section-title">{{ $t("Recent runs") }}</h2>
                        <router-link to="/runners/runs" class="ui-runners__all-link">
                            {{ $t("All runs") }}
                            <font-awesome-icon icon="chevron-right" aria-hidden="true" />
                        </router-link>
                    </div>
                    <p v-if="recent.length === 0" class="ui-runners__none">{{ $t("No runs yet") }}</p>
                    <RunRow v-for="run in recent" :key="run.id" :run="run" />
                </section>
            </template>
        </div>
    </transition>
</template>

<script>
import AttentionList from "../components/runners/AttentionList.vue";
import RunRow from "../components/runners/RunRow.vue";
import RunningNow from "../components/runners/RunningNow.vue";
import RunnersNav from "../components/runners/RunnersNav.vue";
import RunTimeline from "../components/runners/RunTimeline.vue";
import StatusPill from "../components/servers/StatusPill.vue";
import servers from "../mixins/servers";
import { debounce, pluralKey } from "../util-runners";
import { formatPercent, loadTone, serverTone } from "../util-servers";

const OVERVIEW_REFRESH_MS = 30000;

export default {
    name: "Runners",
    components: { AttentionList, RunRow, RunningNow, RunnersNav, RunTimeline, StatusPill },
    mixins: [ servers ],
    data() {
        return {
            loading: true,
            loadedOnce: false,
            error: "",
            machines: [],
            summary: null,
            summaryReq: 0,
            fleetReq: 0,
            overview: null,
            overviewError: "",
            overviewReq: 0,
            overviewTimer: null,
            attention: null,
            attentionError: "",
            attentionReq: 0,
            range: "6h",
            recentId: "runners-recent-heading",
        };
    },
    computed: {
        /**
         * Newest runs from the summary.
         * @returns {Array<object>} Up to five runs
         */
        recent() {
            return this.summary?.recent ?? [];
        },

        /**
         * The load figure belongs to the one machine the overview reads, so it shows with a single machine.
         * @returns {boolean} True when the strip has a load figure to show
         */
        showLoad() {
            return this.machines.length === 1 && Number.isFinite(this.overview?.load1);
        },

        /**
         * The raw 1-minute load beside the cores it is spread over, such as "6.00 / 4 cores".
         * @returns {string} Load figure, with the core count when the machine reported one
         */
        loadRaw() {
            const load = this.overview.load1.toFixed(2);
            const count = this.overview.cpuCount;
            if (!Number.isFinite(count) || count <= 0) {
                return load;
            }
            return `${load} / ${this.$t(count === 1 ? "serverCoresOne" : "serverCores", { count: String(count) })}`;
        },
    },
    created() {
        this.scheduleLoad = debounce(() => {
            this.load({ silent: true });
            this.loadOverview();
            this.loadAttention();
        });
        // An agent report from any machine fires this; only the machine list can have changed
        this.scheduleFleet = debounce(() => this.loadFleet());
    },
    mounted() {
        this.$root.emitter.on("ciRunsChanged", this.scheduleLoad);
        this.$root.emitter.on("serversChanged", this.scheduleFleet);
        document.addEventListener("visibilitychange", this.onVisibility);
        this.overviewTimer = setInterval(() => {
            if (!document.hidden) {
                this.loadOverview();
                this.loadAttention();
            }
        }, OVERVIEW_REFRESH_MS);
        this.load();
        this.loadOverview();
        this.loadAttention();
    },
    beforeUnmount() {
        this.$root.emitter.off("ciRunsChanged", this.scheduleLoad);
        this.$root.emitter.off("serversChanged", this.scheduleFleet);
        document.removeEventListener("visibilitychange", this.onVisibility);
        clearInterval(this.overviewTimer);
        this.overviewTimer = null;
        // A reply that arrives after this is dropped
        this.overviewReq++;
        this.attentionReq++;
        this.summaryReq++;
        this.fleetReq++;
        this.scheduleLoad.cancel();
        this.scheduleFleet.cancel();
    },
    methods: {
        pluralKey,

        /**
         * Fetch the runner machines and the run summary.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep existing content visible while refreshing
         * @returns {Promise<void>} Resolves when the requests settle
         */
        load({ silent = false } = {}) {
            const reqId = ++this.summaryReq;
            if (!silent) {
                this.loading = true;
                this.error = "";
            }
            // Some people are refused, and the page shows the error itself, so no toast
            return Promise.all([ this.callServersQuiet("getFleet", { kind: "runners" }), this.callServersQuiet("getCiSummary") ])
                .then(([ fleetReply, summary ]) => {
                    if (reqId !== this.summaryReq) {
                        return;
                    }
                    this.machines = Array.isArray(fleetReply.servers) ? fleetReply.servers : [];
                    this.summary = summary;
                    this.$root.ciRunning = summary.running;
                    this.error = "";
                    this.loadedOnce = true;
                })
                .catch((err) => {
                    if (reqId === this.summaryReq && (!silent || !this.loadedOnce)) {
                        this.error = err?.message || this.$t("Failed to load runners");
                    }
                })
                .finally(() => {
                    if (reqId === this.summaryReq) {
                        this.loading = false;
                    }
                });
        },

        /**
         * Reload the machine list only, in the background.
         * @returns {Promise<void>} Resolves when the request settles
         */
        loadFleet() {
            const reqId = ++this.fleetReq;
            const summaryAtStart = this.summaryReq;
            return this.callServersQuiet("getFleet", { kind: "runners" })
                .then((fleet) => {
                    // A full load that started meanwhile brings the machines itself
                    if (reqId === this.fleetReq && summaryAtStart === this.summaryReq) {
                        this.machines = Array.isArray(fleet.servers) ? fleet.servers : [];
                    }
                })
                .catch(() => {
                    // A failed background read keeps the list on screen
                });
        },

        /**
         * Fetch the running job, the queue and the timeline. Failures stay silent once something is on screen.
         * @returns {void}
         */
        loadOverview() {
            const reqId = ++this.overviewReq;
            this.callServersQuiet("getCiOverview", { range: this.range })
                .then((res) => {
                    if (reqId === this.overviewReq) {
                        this.overview = res;
                        this.overviewError = "";
                    }
                })
                .catch((err) => {
                    if (reqId === this.overviewReq && !this.overview) {
                        this.overviewError = err?.message || this.$t("Failed to load the overview");
                    }
                });
        },

        /**
         * Fetch the needs-attention list. Old rows stay when a later load fails.
         * @returns {void}
         */
        loadAttention() {
            const reqId = ++this.attentionReq;
            // The queue hours are on the clock of the display time zone
            this.callServersQuiet("getCiAttention", { timeZone: this.$root.timezone })
                .then((res) => {
                    if (reqId !== this.attentionReq) {
                        return;
                    }
                    if (Array.isArray(res.items)) {
                        this.attention = res.items;
                        this.attentionError = "";
                    } else if (!this.attention) {
                        this.attentionError = this.$t("Failed to load what needs attention");
                    }
                })
                .catch((err) => {
                    if (reqId === this.attentionReq && !this.attention) {
                        this.attentionError = err?.message || this.$t("Failed to load what needs attention");
                    }
                });
        },

        /**
         * Show another time range and fetch it, keeping the old picture until the reply.
         * @param {string} range 1h, 6h or 24h
         * @returns {void}
         */
        changeRange(range) {
            this.range = range;
            this.loadOverview();
        },

        /**
         * Catch up when the tab comes back after the timer paused.
         * @returns {void}
         */
        onVisibility() {
            if (!document.hidden) {
                this.loadOverview();
                this.loadAttention();
            }
        },

        /**
         * Meter data for a machine's load, CPU, memory and disk.
         * @param {object} machine Fleet entry
         * @returns {Array<object>} One entry per meter
         */
        bars(machine) {
            return [
                [ "load", this.$t("Load"), machine.loadPercent ],
                [ "cpu", this.$t("CPU"), machine.cpuPercent ],
                [ "mem", this.$t("Memory"), machine.memPercent ],
                [ "disk", this.$t("Disk"), machine.diskPercent ],
            ].map(([ key, label, value ]) => {
                // Load may pass 100: the bar stops at full and the text keeps the real value
                const isLoad = key === "load";
                const known = Number.isFinite(value);
                const clamped = known ? Math.max(0, Math.min(100, value)) : 0;
                return {
                    key,
                    label,
                    tone: isLoad ? loadTone(value) : serverTone(value),
                    width: clamped,
                    now: known ? Math.round(clamped) : undefined,
                    display: known ? formatPercent(isLoad ? Math.max(0, value) : clamped) : "-",
                };
            });
        },
    },
};
</script>

<style scoped>
.ui-runners {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
}

.ui-runners :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-runners__error {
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

.ui-runners__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-runners__section {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    overflow: hidden;
}

.ui-runners__section > :last-child {
    border-bottom: 0;
}

.ui-runners__machine {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) repeat(4, minmax(5.5rem, 8rem));
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    color: var(--text-primary);
    text-decoration: none;
    transition: background-color var(--duration-fast) var(--ease-out);
}

@media (prefers-reduced-motion: reduce) {
    .ui-runners__machine {
        transition: none;
    }
}

.ui-runners__machine:hover {
    background-color: var(--surface-hover);
}

.ui-runners__machine:focus-visible,
.ui-runners__all-link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: -2px;
}

.ui-runners__machine-name {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-runners__meter {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
}

.ui-runners__meter-top {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    font-size: var(--text-size-caption);
}

/* The raw load is two short lines, so its column stays as narrow as a bar's */
.ui-runners__meter-top--stack {
    flex-direction: column;
    gap: 0;
}

.ui-runners__meter-label {
    color: var(--text-secondary);
}

.ui-runners__meter-value {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-weight: 500;
}

.ui-runners__track {
    display: block;
    height: 0.375rem;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background-color: var(--surface-hover);
}

.ui-runners__fill {
    display: block;
    height: 100%;
    border-radius: var(--radius-pill);
    transition: width var(--duration-fast) var(--ease-out);
}

@media (prefers-reduced-motion: reduce) {
    .ui-runners__fill {
        transition: none;
    }
}

.ui-runners__fill--ok {
    background-color: var(--color-accent-500);
}

.ui-runners__fill--warn {
    background-color: var(--color-pending);
}

.ui-runners__fill--down {
    background-color: var(--color-down);
}

.ui-runners__section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-runners__section-title {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-runners__all-link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--color-accent-400);
    text-decoration: none;
}

.ui-runners__none {
    margin: 0;
    padding: var(--space-3);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-runners__machine--load {
    grid-template-columns: auto minmax(0, 1fr) repeat(4, minmax(5.5rem, 8rem)) max-content;
}

@media (max-width: 720px) {
    .ui-runners__machine,
    .ui-runners__machine--load {
        grid-template-columns: auto minmax(0, 1fr);
    }

    .ui-runners__meter {
        grid-column: 1 / -1;
    }
}
</style>
