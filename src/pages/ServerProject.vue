<template>
    <transition name="slide-fade" appear>
        <div class="ui-sproj">
            <template v-if="pageLoading">
                <div class="ui-sproj__skeleton-head">
                    <Skeleton width="14rem" height="0.875rem" />
                    <Skeleton width="18rem" height="1.75rem" />
                </div>
                <Skeleton width="100%" height="5rem" />
                <div class="ui-sproj__chart-grid">
                    <Skeleton v-for="n in 4" :key="`chart-skel-${n}`" height="15rem" />
                </div>
                <Skeleton width="100%" height="12rem" />
                <Skeleton width="100%" height="12rem" />
            </template>

            <section v-else-if="pageError" class="ui-sproj__error-panel" role="alert">
                <EmptyState
                    icon="folder"
                    :title="pageNotFound ? $t('Project not found') : $t('Failed to load project')"
                    :description="pageError"
                >
                    <AppButton v-if="!pageNotFound" variant="secondary" @click="loadAll()">
                        {{ $t("Try again") }}
                    </AppButton>
                    <AppButton variant="primary" :to="serverProjectsUrl">
                        {{ $t("Back to server") }}
                    </AppButton>
                </EmptyState>
            </section>

            <template v-else-if="project">
                <PageHeader :title="project.name">
                    <template #leading>
                        <ProjectIcon
                            :url="project.iconUrl || null"
                            :name="project.name"
                            size="lg"
                        />
                    </template>

                    <template #breadcrumb>
                        <router-link to="/servers">{{ $t("Servers") }}</router-link>
                        <span aria-hidden="true">/</span>
                        <router-link :to="serverDetailUrl">{{ serverName || `#${serverId}` }}</router-link>
                        <span aria-hidden="true">/</span>
                        <span>{{ project.name }}</span>
                    </template>

                    <template #actions>
                        <RangePicker :model-value="range" @update:model-value="setRange" />
                    </template>
                </PageHeader>

                <section class="ui-sproj__banner" :class="`ui-sproj__banner--${bannerTone}`">
                    <div class="ui-sproj__banner-status">
                        <StatusPill :status="project.status || 'unknown'" />
                        <p v-if="project.reason" class="ui-sproj__reason">
                            {{ project.reason }}
                        </p>
                        <span
                            v-if="project.since"
                            class="ui-sproj__since ui-sproj__mono"
                            :title="fullSince"
                        >
                            {{ $t("serverSince", { time: ago(project.since) }) }}
                        </span>
                    </div>

                    <div class="ui-sproj__banner-links">
                        <router-link
                            v-if="project.monitorId"
                            :to="`/dashboard/${project.monitorId}`"
                            class="ui-sproj__link"
                        >
                            <font-awesome-icon icon="heartbeat" aria-hidden="true" />
                            <span>{{ $t("Uptime monitor") }}</span>
                        </router-link>

                        <router-link
                            v-if="project.errorProjectId"
                            :to="`/errors?project=${project.errorProjectId}`"
                            class="ui-sproj__link"
                        >
                            <font-awesome-icon icon="bug" aria-hidden="true" />
                            <span>{{ errorProjectLabel }}</span>
                        </router-link>

                        <div class="ui-sproj__banner-actions">
                            <AppButton size="sm" variant="secondary" @click="editorOpen = true">
                                <template #icon>
                                    <font-awesome-icon icon="edit" aria-hidden="true" />
                                </template>
                                {{ $t("Edit rules") }}
                            </AppButton>
                            <AppButton size="sm" variant="danger" @click="deleteDialogOpen = true">
                                <template #icon>
                                    <font-awesome-icon icon="trash" aria-hidden="true" />
                                </template>
                                {{ $t("Delete project") }}
                            </AppButton>
                        </div>
                    </div>
                </section>

                <section class="ui-sproj__chart-grid">
                    <div class="ui-sproj__card">
                        <UsageChart
                            :title="$t('CPU')"
                            :caption="$t('serverProjectCpuCaption')"
                            :points="cpuPoints"
                            unit="cores"
                            :loading="charts.cpu.loading"
                            :error="charts.cpu.error"
                            @retry="loadChart('cpu')"
                        />
                    </div>
                    <div class="ui-sproj__card">
                        <UsageChart
                            :title="$t('Memory')"
                            :caption="$t('serverProjectMemoryCaption')"
                            :points="memPoints"
                            unit="bytes"
                            :loading="charts.mem.loading"
                            :error="charts.mem.error"
                            @retry="loadChart('mem')"
                        />
                    </div>
                    <div class="ui-sproj__card">
                        <UsageChart
                            :title="$t('Disk I/O')"
                            :caption="$t('serverProjectDiskIoCaption')"
                            :points="ioPoints"
                            unit="rate"
                            :loading="charts.io.loading"
                            :error="charts.io.error"
                            @retry="loadChart('io')"
                        />
                    </div>
                    <div class="ui-sproj__card">
                        <UsageChart
                            :title="$t('Network in and out')"
                            :caption="$t('serverProjectNetworkCaption')"
                            :points="netPoints"
                            unit="rate"
                            :empty-text="$t('serverNetworkEmpty')"
                            :loading="charts.net.loading"
                            :error="charts.net.error"
                            @retry="loadChart('net')"
                        />
                    </div>
                </section>

                <section class="ui-sproj__section">
                    <h2 class="ui-sproj__section-title">{{ $t("Events") }}</h2>
                    <EventTimeline
                        :events="eventsState.events"
                        :loading="eventsState.loading"
                        :error="eventsState.error"
                        @retry="loadProjectEvents()"
                    />
                </section>

                <section class="ui-sproj__section">
                    <h2 class="ui-sproj__section-title">{{ $t("Workloads") }}</h2>
                    <WorkloadTable
                        :workloads="eventsState.workloads"
                        :loading="eventsState.loading"
                        :error="eventsState.error"
                        @retire="retireWorkload"
                        @retry="loadProjectEvents()"
                    />
                </section>

                <RulesEditor
                    v-model="editorOpen"
                    :server-id="serverId"
                    :project="project"
                    @saved="onRulesSaved"
                />

                <AppDialog
                    :model-value="deleteDialogOpen"
                    size="sm"
                    @update:model-value="onDeleteDialogToggle"
                >
                    <template #title>{{ $t("Delete project") }}</template>
                    <template #description>
                        {{ $t("serverDeleteProjectConfirm", { name: project.name }) }}
                    </template>

                    <template #footer>
                        <AppButton
                            variant="secondary"
                            :disabled="deleting"
                            @click="onDeleteDialogToggle(false)"
                        >
                            {{ $t("Cancel") }}
                        </AppButton>
                        <AppButton
                            variant="danger"
                            :loading="deleting"
                            @click="confirmDeleteProject"
                        >
                            {{ $t("Delete") }}
                        </AppButton>
                    </template>
                </AppDialog>
            </template>
        </div>
    </transition>
</template>

<script>
import EventTimeline from "../components/servers/EventTimeline.vue";
import ProjectIcon from "../components/servers/ProjectIcon.vue";
import RangePicker from "../components/servers/RangePicker.vue";
import RulesEditor from "../components/servers/RulesEditor.vue";
import StatusPill from "../components/servers/StatusPill.vue";
import UsageChart from "../components/servers/UsageChart.vue";
import WorkloadTable from "../components/servers/WorkloadTable.vue";
import servers from "../mixins/servers";

const VALID_RANGES = [ "1h", "6h", "24h", "7d", "30d", "1y" ];
const CHART_KEYS = [ "cpu", "mem", "io", "net" ];
const RELOAD_DEBOUNCE_MS = 500;

/**
 * Validate a range query string, defaulting to 24h.
 * @param {unknown} value Route query value
 * @returns {string} Valid range key
 */
function normalizeRange(value) {
    return typeof value === "string" && VALID_RANGES.includes(value) ? value : "24h";
}

/**
 * Create an initial per-chart state record.
 * @returns {{loading: boolean, error: string, points: Array<object>, reqId: number}} Chart state
 */
function makeChartState() {
    return {
        loading: true,
        error: "",
        points: [],
        reqId: 0,
    };
}

/**
 * Sum two nullable numeric metric fields, returning null when both are absent.
 * @param {number|null|undefined} a First value
 * @param {number|null|undefined} b Second value
 * @returns {number|null} Sum or null
 */
function sumNullable(a, b) {
    const first = Number.isFinite(a) ? a : null;
    const second = Number.isFinite(b) ? b : null;
    if (first === null && second === null) {
        return null;
    }
    return (first || 0) + (second || 0);
}

export default {
    name: "ServerProject",
    components: {
        EventTimeline,
        ProjectIcon,
        RangePicker,
        RulesEditor,
        StatusPill,
        UsageChart,
        WorkloadTable,
    },
    mixins: [ servers ],
    data() {
        return {
            pageLoading: true,
            pageError: "",
            pageNotFound: false,
            serverName: "",
            serverReqId: 0,
            project: null,
            reloadTimer: null,

            eventsState: {
                loading: true,
                error: "",
                events: [],
                workloads: [],
                reqId: 0,
            },

            charts: {
                cpu: makeChartState(),
                mem: makeChartState(),
                io: makeChartState(),
                net: makeChartState(),
            },

            editorOpen: false,
            deleteDialogOpen: false,
            deleting: false,
        };
    },
    computed: {
        /**
         * Numeric server id from the route params.
         * @returns {number} Server id
         */
        serverId() {
            return Number(this.$route.params.id);
        },

        /**
         * Numeric project id from the route params.
         * @returns {number} Project id
         */
        projectId() {
            return Number(this.$route.params.projectId);
        },

        /**
         * Active time range persisted in the route query.
         * @returns {string} Range key
         */
        range() {
            return normalizeRange(this.$route.query.range);
        },

        /**
         * Route path back to the parent server detail page.
         * @returns {string} Server detail URL
         */
        serverDetailUrl() {
            return `/servers/${this.serverId}`;
        },

        /**
         * Route path back to the parent server Projects tab.
         * @returns {string} Server projects URL
         */
        serverProjectsUrl() {
            return `/servers/${this.serverId}?tab=projects`;
        },

        /**
         * Tone modifier for the status banner.
         * @returns {"up"|"degraded"|"down"|"unknown"|"maintenance"} Banner tone
         */
        bannerTone() {
            const status = this.project?.status;
            return [ "up", "degraded", "down", "maintenance", "unknown" ].includes(status)
                ? status
                : "unknown";
        },

        /**
         * Full formatted timestamp for the status "since" tooltip.
         * @returns {string} Full timestamp text
         */
        fullSince() {
            const value = this.project?.since;
            if (!value) {
                return "";
            }
            if (typeof value === "number") {
                return this.$root.unixToDateTime(value);
            }
            return this.$root.datetime(value);
        },

        /**
         * Display label for the linked error project link.
         * @returns {string} Localized label with project name
         */
        errorProjectLabel() {
            return this.$t("serverErrorProjectLink", {
                name: this.project?.errorProjectName || `#${this.project?.errorProjectId}`,
            });
        },

        /**
         * CPU series points in millicores for UsageChart (unit="cores").
         * @returns {Array<{ts: number, value: number|null}>} CPU points
         */
        cpuPoints() {
            return this.charts.cpu.points.map((point) => ({
                ts: point.ts,
                value: Number.isFinite(point?.cpu) ? point.cpu : null,
            }));
        },

        /**
         * Memory series points in bytes.
         * @returns {Array<{ts: number, value: number|null}>} Memory points
         */
        memPoints() {
            return this.charts.mem.points.map((point) => ({
                ts: point.ts,
                value: Number.isFinite(point?.mem) ? point.mem : null,
            }));
        },

        /**
         * Combined disk read + write rate points in bytes/sec.
         * @returns {Array<{ts: number, value: number|null}>} Disk I/O points
         */
        ioPoints() {
            return this.charts.io.points.map((point) => ({
                ts: point.ts,
                value: sumNullable(point?.ioRead, point?.ioWrite),
            }));
        },

        /**
         * Combined network receive + transmit rate points in bytes/sec.
         * @returns {Array<{ts: number, value: number|null}>} Network points
         */
        netPoints() {
            return this.charts.net.points.map((point) => ({
                ts: point.ts,
                value: sumNullable(point?.netRx, point?.netTx),
            }));
        },
    },
    watch: {
        "$route.params.id"() {
            this.loadAll();
        },
        "$route.params.projectId"() {
            this.loadAll();
        },
        range() {
            if (this.project) {
                this.loadAllCharts();
            }
        },
    },
    mounted() {
        this.$root.emitter.on("serversChanged", this.onServersChanged);
        this.loadAll();
    },
    beforeUnmount() {
        this.$root.emitter.off("serversChanged", this.onServersChanged);
        clearTimeout(this.reloadTimer);
    },
    methods: {
        /**
         * Update the active range in the route query.
         * @param {string} nextRange Selected range key
         * @returns {void}
         */
        setRange(nextRange) {
            const normalized = normalizeRange(nextRange);
            if (normalized === this.range && this.$route.query.range === normalized) {
                return;
            }
            this.$router.replace({
                query: {
                    ...this.$route.query,
                    range: normalized,
                },
            });
        },

        /**
         * Load server name, project details/events/workloads, and all four charts.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep existing content visible while refreshing
         * @returns {void}
         */
        loadAll({ silent = false } = {}) {
            if (!silent) {
                this.pageLoading = true;
                this.pageError = "";
                this.pageNotFound = false;
            }
            this.loadServerName();
            this.loadProjectEvents({ silent, isInitial: !silent }).then((ok) => {
                if (ok) {
                    this.loadAllCharts({ silent });
                }
            });
        },

        /**
         * Fetch the parent server name for the breadcrumb trail.
         * @returns {void}
         */
        loadServerName() {
            const reqId = ++this.serverReqId;
            this.callServers("getServer", this.serverId)
                .then((res) => {
                    if (reqId !== this.serverReqId) {
                        return;
                    }
                    this.serverName = res.server?.name || "";
                })
                .catch(() => {});
        },

        /**
         * Fetch project metadata, events, and matched workloads.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep existing UI during refresh
         * @param {boolean} options.isInitial Toggle page-level skeleton/error state
         * @returns {Promise<boolean>} True if loaded successfully and still current
         */
        loadProjectEvents({ silent = false, isInitial = false } = {}) {
            const reqId = ++this.eventsState.reqId;
            if (!silent) {
                this.eventsState.loading = true;
                this.eventsState.error = "";
            }
            return this.callServers("getServerProjectEvents", this.serverId, this.projectId)
                .then((res) => {
                    if (reqId !== this.eventsState.reqId) {
                        return false;
                    }
                    if (!res.project) {
                        this.project = null;
                        this.pageNotFound = true;
                        this.pageError = this.$t("serverProjectNotFoundText");
                        return false;
                    }
                    this.project = res.project;
                    this.eventsState.events = Array.isArray(res.events) ? res.events : [];
                    this.eventsState.workloads = Array.isArray(res.workloads) ? res.workloads : [];
                    this.eventsState.error = "";
                    this.pageError = "";
                    this.pageNotFound = false;
                    return true;
                })
                .catch((err) => {
                    if (reqId !== this.eventsState.reqId) {
                        return false;
                    }
                    const msg = err?.message || this.$t("Failed to load project");
                    if (isInitial || !this.project) {
                        this.pageError = msg;
                        this.pageNotFound = /not found/i.test(msg);
                    } else if (!silent) {
                        this.eventsState.error = msg;
                    }
                    return false;
                })
                .finally(() => {
                    if (reqId === this.eventsState.reqId) {
                        this.eventsState.loading = false;
                        if (isInitial || !this.project) {
                            this.pageLoading = false;
                        }
                    }
                });
        },

        /**
         * Fetch project time series once and populate all four chart slices with per-chart request guards.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep existing chart data visible during refresh
         * @returns {void}
         */
        loadAllCharts({ silent = false } = {}) {
            const ids = {};
            for (const key of CHART_KEYS) {
                ids[key] = ++this.charts[key].reqId;
                if (!silent) {
                    this.charts[key].loading = true;
                    this.charts[key].error = "";
                }
            }
            this.callServers("getServerSeries", this.serverId, {
                scope: this.projectId,
                range: this.range,
            })
                .then((res) => {
                    const pts = Array.isArray(res.points) ? res.points : [];
                    for (const key of CHART_KEYS) {
                        if (ids[key] !== this.charts[key].reqId) {
                            continue;
                        }
                        this.charts[key].points = pts;
                        this.charts[key].error = "";
                    }
                })
                .catch((err) => {
                    const msg = err?.message || this.$t("Failed to load chart data");
                    for (const key of CHART_KEYS) {
                        if (ids[key] !== this.charts[key].reqId) {
                            continue;
                        }
                        if (!silent) {
                            this.charts[key].error = msg;
                        }
                    }
                })
                .finally(() => {
                    for (const key of CHART_KEYS) {
                        if (ids[key] === this.charts[key].reqId) {
                            this.charts[key].loading = false;
                        }
                    }
                });
        },

        /**
         * Retry fetching the series for a single chart slice with its own loading/error/stale guard.
         * @param {"cpu"|"mem"|"io"|"net"} key Chart slice key
         * @returns {void}
         */
        loadChart(key) {
            const target = this.charts[key];
            if (!target) {
                return;
            }
            const reqId = ++target.reqId;
            target.loading = true;
            target.error = "";
            this.callServers("getServerSeries", this.serverId, {
                scope: this.projectId,
                range: this.range,
            })
                .then((res) => {
                    if (reqId !== target.reqId) {
                        return;
                    }
                    target.points = Array.isArray(res.points) ? res.points : [];
                    target.error = "";
                })
                .catch((err) => {
                    if (reqId !== target.reqId) {
                        return;
                    }
                    target.error = err?.message || this.$t("Failed to load chart data");
                })
                .finally(() => {
                    if (reqId === target.reqId) {
                        target.loading = false;
                    }
                });
        },

        /**
         * Debounce background refreshes when serversChanged fires for this server.
         * @param {number|string} changedId Server id from push event
         * @returns {void}
         */
        onServersChanged(changedId) {
            if (changedId == null || String(changedId) !== String(this.serverId)) {
                return;
            }
            clearTimeout(this.reloadTimer);
            this.reloadTimer = setTimeout(() => {
                this.reloadTimer = null;
                this.loadAll({ silent: true });
            }, RELOAD_DEBOUNCE_MS);
        },

        /**
         * Retire a required workload so it no longer affects project status.
         * @param {string} key Workload key
         * @returns {void}
         */
        retireWorkload(key) {
            this.callServers("retireServerWorkload", this.serverId, key)
                .then(() => {
                    this.loadProjectEvents({ silent: true });
                })
                .catch(() => {});
        },

        /**
         * Reload project details and charts after rules are saved.
         * @returns {void}
         */
        onRulesSaved() {
            this.$root.toastSuccess(this.$t("Saved."));
            this.loadAll({ silent: true });
        },

        /**
         * Handle delete dialog toggle while blocking close during deletion.
         * @param {boolean} open Desired open state
         * @returns {void}
         */
        onDeleteDialogToggle(open) {
            if (!open && this.deleting) {
                return;
            }
            this.deleteDialogOpen = open;
        },

        /**
         * Delete the current project and return to the parent server's Projects tab.
         * @returns {void}
         */
        confirmDeleteProject() {
            this.deleting = true;
            this.callServers("deleteServerProject", this.serverId, this.projectId)
                .then(() => {
                    this.deleteDialogOpen = false;
                    this.$root.toastSuccess(this.$t("Deleted."));
                    this.$router.push(this.serverProjectsUrl);
                })
                .catch(() => {})
                .finally(() => {
                    this.deleting = false;
                });
        },
    },
};
</script>

<style scoped>
.ui-sproj {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
}

.ui-sproj :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-sproj :deep(.ui-page-header__crumbs) {
    margin-bottom: var(--space-1);
}

.ui-sproj :deep(.ui-page-header__row) {
    gap: var(--space-2) var(--space-4);
}

.ui-sproj__skeleton-head {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-sproj__error-panel {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-sproj__banner {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border-subtle);
    border-left: 3px solid var(--banner-accent, var(--text-tertiary));
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-sproj__banner--up {
    --banner-accent: var(--color-up);
}

.ui-sproj__banner--degraded {
    --banner-accent: var(--color-pending);
}

.ui-sproj__banner--down {
    --banner-accent: var(--color-down);
}

.ui-sproj__banner--maintenance {
    --banner-accent: var(--color-maintenance);
}

.ui-sproj__banner--unknown {
    --banner-accent: var(--text-tertiary);
}

.ui-sproj__banner-status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
}

.ui-sproj__reason {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
    overflow-wrap: anywhere;
}

.ui-sproj__since {
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-sproj__mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-sproj__banner-links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
}

.ui-sproj__link {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--color-accent-400);
    text-decoration: none;
}

.ui-sproj__link:hover {
    text-decoration: underline;
}

.ui-sproj__link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-sproj__banner-actions {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-left: auto;
}

.ui-sproj__chart-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
}

.ui-sproj__card {
    min-width: 0;
    padding: var(--space-3);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-sproj__section {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
}

.ui-sproj__section-title {
    margin: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

@media (max-width: 900px) {
    .ui-sproj__chart-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (max-width: 640px) {
    .ui-sproj__banner,
    .ui-sproj__card {
        padding: var(--space-3);
    }

    .ui-sproj__banner-actions {
        margin-left: 0;
        width: 100%;
    }
}
</style>
