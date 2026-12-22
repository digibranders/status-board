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
                        <template v-if="runner">
                            <router-link to="/runners">{{ $t("Runners") }}</router-link>
                            <span aria-hidden="true">/</span>
                            <router-link to="/runners/machines">{{ $t("Machines") }}</router-link>
                        </template>
                        <router-link v-else to="/servers">{{ $t("Servers") }}</router-link>
                        <span aria-hidden="true">/</span>
                        <router-link :to="serverDetailUrl">{{ serverName || `#${serverId}` }}</router-link>
                        <span aria-hidden="true">/</span>
                        <span>{{ project.name }}</span>
                    </template>

                    <template #meta>
                        <span class="ui-sproj__shares">
                            <span class="ui-sproj__share-item">
                                <span class="ui-sproj__share-label">{{ $t("CPU") }}</span>
                                <ShareLine
                                    :value="projectCpuLabel"
                                    :server-pct="projectCpuServerPct"
                                    :used-pct="projectCpuUsedPct"
                                />
                            </span>
                            <span class="ui-sproj__share-item">
                                <span class="ui-sproj__share-label">{{ $t("Memory") }}</span>
                                <ShareLine
                                    :value="projectMemLabel"
                                    :server-pct="projectMemServerPct"
                                    :used-pct="projectMemUsedPct"
                                />
                            </span>
                        </span>
                    </template>

                    <template #actions>
                        <RangePicker :model-value="range" @update:model-value="setRange" />
                    </template>
                </PageHeader>

                <section class="ui-sproj__banner">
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

                        <div v-if="$root.isAdmin" class="ui-sproj__banner-actions">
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
                            :markers="markers"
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
                            :markers="markers"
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
                            :markers="markers"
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
                            :markers="markers"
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

                <AppsPanel
                    :apps="eventsState.apps"
                    :other="eventsState.other"
                    :selected-app-id="activeAppFilter"
                    :server-id="serverId"
                    :project-id="projectId"
                    :loading="eventsState.loading"
                    :error="eventsState.error"
                    @select="setAppFilter"
                    @edit-rules="editorOpen = true"
                    @retry="loadProjectEvents()"
                />

                <MarkerList :markers="markers" />

                <section v-if="hasApps" class="ui-sproj__section">
                    <h2 class="ui-sproj__section-title">{{ $t("Resources by app") }}</h2>
                    <div class="ui-sproj__chart-grid">
                        <div class="ui-sproj__card">
                            <StackedUsageChart
                                :markers="markers"
                                :title="$t('CPU')"
                                :caption="$t('serverStackedAppCpuCaption')"
                                :series="stackedAppCpu.series"
                                :host="stackedAppCpu.host"
                                :capacity="stackedAppCpu.capacity"
                                :host-label="$t('Project total')"
                                metric="cpu"
                                :loading="stackedAppCpu.loading"
                                :error="stackedAppCpu.error"
                                @retry="loadStackedApp('cpu')"
                            />
                        </div>
                        <div class="ui-sproj__card">
                            <StackedUsageChart
                                :markers="markers"
                                :title="$t('Memory')"
                                :caption="$t('serverStackedAppMemoryCaption')"
                                :series="stackedAppMem.series"
                                :host="stackedAppMem.host"
                                :capacity="stackedAppMem.capacity"
                                :host-label="$t('Project total')"
                                metric="mem"
                                :loading="stackedAppMem.loading"
                                :error="stackedAppMem.error"
                                @retry="loadStackedApp('mem')"
                            />
                        </div>
                    </div>
                </section>

                <div v-if="activeAppFilter !== null" class="ui-sproj__filter-bar">
                    <span class="ui-sproj__filter-chip">
                        <span>{{ $t("serverShowingApp", { name: activeAppFilterLabel }) }}</span>
                        <button
                            type="button"
                            class="ui-sproj__filter-clear"
                            :aria-label="$t('serverClearAppFilterAria')"
                            @click="setAppFilter(null)"
                        >
                            <font-awesome-icon icon="times" aria-hidden="true" />
                        </button>
                    </span>
                </div>

                <section class="ui-sproj__section">
                    <h2 class="ui-sproj__section-title">{{ $t("Events") }}</h2>
                    <EventTimeline
                        :events="filteredEvents"
                        :app-names="appNamesMap"
                        :loading="eventsState.loading"
                        :error="eventsState.error"
                        @retry="loadProjectEvents()"
                    />
                </section>

                <section class="ui-sproj__section">
                    <h2 class="ui-sproj__section-title">{{ $t("Workloads") }}</h2>
                    <WorkloadTable
                        :workloads="filteredWorkloads"
                        :loading="eventsState.loading"
                        :error="eventsState.error"
                        @retire="retireWorkload"
                        @retry="loadProjectEvents()"
                    />
                </section>

                <RulesEditor
                    v-model="editorOpen"
                    :server-id="serverId"
                    :project="editorProject"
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
import AppsPanel from "../components/servers/AppsPanel.vue";
import EventTimeline from "../components/servers/EventTimeline.vue";
import ProjectIcon from "../components/servers/ProjectIcon.vue";
import RangePicker from "../components/servers/RangePicker.vue";
import RulesEditor from "../components/servers/RulesEditor.vue";
import ShareLine from "../components/servers/ShareLine.vue";
import StackedUsageChart from "../components/servers/StackedUsageChart.vue";
import StatusPill from "../components/servers/StatusPill.vue";
import UsageChart from "../components/servers/UsageChart.vue";
import MarkerList from "../components/MarkerList.vue";
import { loadMarkers } from "../util-chart-markers";
import WorkloadTable from "../components/servers/WorkloadTable.vue";
import servers from "../mixins/servers";
import {
    appName,
    filterByApp,
    formatBytes,
    seriesColor,
    summarise,
} from "../util-servers";

const VALID_RANGES = [ "1h", "6h", "24h", "7d", "30d", "1y" ];
const CHART_KEYS = [ "cpu", "mem", "io", "net" ];
const RELOAD_DEBOUNCE_MS = 500;

/**
 * Safely parse the ?app route query value into a positive app id, "other", or null.
 * @param {unknown} value Route query value
 * @returns {number|"other"|null} Parsed app filter or null when invalid
 */
function parseAppQuery(value) {
    if (value === "other") {
        return "other";
    }
    if (typeof value === "string" && /^\d+$/.test(value)) {
        const parsed = Number(value);
        return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
    }
    return null;
}

/**
 * Create an initial per-chart state record for StackedUsageChart.
 * @returns {{loading: boolean, error: string, series: Array<object>, host: Array<object>, capacity: object|null, reqId: number}} Stacked chart state
 */
function makeStackedState() {
    return {
        loading: true,
        error: "",
        series: [],
        host: [],
        capacity: null,
        reqId: 0,
    };
}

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
        AppsPanel,
        EventTimeline,
        MarkerList,
        ProjectIcon,
        RangePicker,
        RulesEditor,
        ShareLine,
        StackedUsageChart,
        StatusPill,
        UsageChart,
        WorkloadTable,
    },
    mixins: [ servers ],
    data() {
        return {
            markers: [],
            pageLoading: true,
            pageError: "",
            pageNotFound: false,
            serverName: "",
            // True when the parent machine is a runner, which has its pages under /runners
            runner: false,
            serverReqId: 0,
            project: null,
            reloadTimer: null,

            eventsState: {
                loading: true,
                error: "",
                apps: [],
                other: null,
                events: [],
                workloads: [],
                reqId: 0,
            },

            stackedAppCpu: makeStackedState(),
            stackedAppMem: makeStackedState(),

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
         * True when the project currently defines at least one app.
         * @returns {boolean} Whether apps exist
         */
        hasApps() {
            return Array.isArray(this.eventsState.apps) && this.eventsState.apps.length > 0;
        },

        /**
         * Project object augmented with its current apps list for RulesEditor.
         * @returns {object|null} Project with apps array, or null when unloaded
         */
        editorProject() {
            if (!this.project) {
                return null;
            }
            return {
                ...this.project,
                apps: this.eventsState.apps,
            };
        },

        /**
         * Validated app filter from the ?app route query, ignoring invalid or unknown values.
         * @returns {number|"other"|null} Active app filter
         */
        activeAppFilter() {
            const parsed = parseAppQuery(this.$route.query.app);
            if (parsed === null) {
                return null;
            }
            if (this.eventsState.loading) {
                return parsed;
            }
            if (parsed === "other") {
                return this.eventsState.other ? "other" : null;
            }
            return this.eventsState.apps.some((app) => app && app.id === parsed) ? parsed : null;
        },

        /**
         * Display label for the active app filter chip.
         * @returns {string} App name or localized "Other"
         */
        activeAppFilterLabel() {
            if (this.activeAppFilter === "other") {
                return this.$t("Other");
            }
            return appName(this.eventsState.apps, this.activeAppFilter);
        },

        /**
         * Map of appId to app name passed to EventTimeline.
         * @returns {Record<number, string>} Map of app id to display name
         */
        appNamesMap() {
            const map = {};
            for (const app of this.eventsState.apps) {
                if (app && app.id !== null && app.id !== undefined && typeof app.name === "string") {
                    map[app.id] = app.name;
                }
            }
            return map;
        },

        /**
         * Events filtered by the active app selection.
         * @returns {Array<object>} Filtered events
         */
        filteredEvents() {
            return filterByApp(this.eventsState.events, this.activeAppFilter);
        },

        /**
         * Workloads filtered by the active app selection.
         * @returns {Array<object>} Filtered workloads
         */
        filteredWorkloads() {
            return filterByApp(this.eventsState.workloads, this.activeAppFilter);
        },

        /**
         * Route path back to the parent server detail page.
         * @returns {string} Server detail URL
         */
        serverDetailUrl() {
            return `${this.runner ? "/runners/machines" : "/servers"}/${this.serverId}`;
        },

        /**
         * Route path back to the parent server Projects tab.
         * @returns {string} Server projects URL
         */
        serverProjectsUrl() {
            return `${this.serverDetailUrl}?tab=projects`;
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
         * Latest project CPU value in millicores from project metadata or chart series.
         * @returns {number|null} CPU millicores or null
         */
        projectCpuValue() {
            if (Number.isFinite(this.project?.cpu)) {
                return this.project.cpu;
            }
            const summary = summarise(this.cpuPoints);
            return summary ? summary.latest : null;
        },

        /**
         * Formatted project CPU usage label for the header ShareLine.
         * @returns {string} Core count string or empty string
         */
        projectCpuLabel() {
            if (this.projectCpuValue === null) {
                return "";
            }
            if (this.projectCpuValue <= 0) {
                return this.$t("serverCores", { count: "0" });
            }
            const cores = this.projectCpuValue / 1000;
            const formatted = cores < 1 ? cores.toFixed(2) : cores.toFixed(1);
            if (formatted === "1.0") {
                return this.$t("serverCoresOne", { count: "1" });
            }
            return this.$t("serverCores", { count: formatted });
        },

        /**
         * Latest project memory value in bytes from project metadata or chart series.
         * @returns {number|null} Memory bytes or null
         */
        projectMemValue() {
            if (Number.isFinite(this.project?.mem)) {
                return this.project.mem;
            }
            const summary = summarise(this.memPoints);
            return summary ? summary.latest : null;
        },

        /**
         * Formatted project memory usage label for the header ShareLine.
         * @returns {string} Byte string or empty string
         */
        projectMemLabel() {
            return this.projectMemValue === null ? "" : formatBytes(this.projectMemValue);
        },

        /**
         * Project CPU percent of total server capacity, or null.
         * @returns {number|null} CPU percent of server
         */
        projectCpuServerPct() {
            const val = this.project?.cpuServerPct;
            return Number.isFinite(val) ? val : null;
        },

        /**
         * Project CPU percent of currently used host CPU, or null.
         * @returns {number|null} CPU percent of used
         */
        projectCpuUsedPct() {
            const val = this.project?.cpuUsedPct;
            return Number.isFinite(val) ? val : null;
        },

        /**
         * Project memory percent of total server capacity, or null.
         * @returns {number|null} Memory percent of server
         */
        projectMemServerPct() {
            const val = this.project?.memServerPct;
            return Number.isFinite(val) ? val : null;
        },

        /**
         * Project memory percent of currently used host memory, or null.
         * @returns {number|null} Memory percent of used
         */
        projectMemUsedPct() {
            const val = this.project?.memUsedPct;
            return Number.isFinite(val) ? val : null;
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
                if (this.hasApps) {
                    this.loadStackedApp("cpu");
                    this.loadStackedApp("mem");
                }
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
         * Update or clear the ?app filter in the route query while preserving other query keys.
         * @param {number|"other"|null} nextApp Selected app id, "other", or null to clear
         * @returns {void}
         */
        setAppFilter(nextApp) {
            const nextQuery = { ...this.$route.query };
            if (nextApp === null || nextApp === undefined) {
                if (!Object.prototype.hasOwnProperty.call(nextQuery, "app")) {
                    return;
                }
                delete nextQuery.app;
            } else {
                const value = nextApp === "other" ? "other" : String(nextApp);
                if (nextQuery.app === value) {
                    return;
                }
                nextQuery.app = value;
            }
            this.$router.replace({ query: nextQuery });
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
                    if (this.hasApps) {
                        this.loadStackedApp("cpu", { silent });
                        this.loadStackedApp("mem", { silent });
                    }
                }
            });
        },

        /**
         * Fetch the parent server name for the breadcrumb trail.
         * @returns {void}
         */
        loadServerName() {
            const reqId = ++this.serverReqId;
            this.callServersQuiet("getServer", this.serverId)
                .then((res) => {
                    if (reqId !== this.serverReqId) {
                        return;
                    }
                    this.serverName = res.server?.name || "";
                    this.runner = res.server?.runnerName != null;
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
            return this.callServersQuiet("getServerProjectEvents", this.serverId, this.projectId)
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
                    this.eventsState.apps = Array.isArray(res.apps) ? res.apps : [];
                    this.eventsState.other = res.other && typeof res.other === "object" ? res.other : null;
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
            loadMarkers(this, { serverId: this.serverId });
            const ids = {};
            for (const key of CHART_KEYS) {
                ids[key] = ++this.charts[key].reqId;
                if (!silent) {
                    this.charts[key].loading = true;
                    this.charts[key].error = "";
                }
            }
            this.callServersQuiet("getServerSeries", this.serverId, {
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
            this.callServersQuiet("getServerSeries", this.serverId, {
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
         * Fetch stacked per-app usage series for CPU or Memory.
         * @param {"cpu"|"mem"} metric Metric name
         * @param {object} options Load options
         * @param {boolean} options.silent Keep existing data visible during refresh
         * @returns {Promise<void>} Resolves when the request settles
         */
        loadStackedApp(metric, { silent = false } = {}) {
            const target = metric === "mem" ? this.stackedAppMem : this.stackedAppCpu;
            const reqId = ++target.reqId;
            if (!silent) {
                target.loading = true;
                target.error = "";
            }
            return this.callServersQuiet("getServerStacked", this.serverId, {
                range: this.range,
                metric,
                by: "app",
                projectId: this.projectId,
            })
                .then((res) => {
                    if (reqId !== target.reqId) {
                        return;
                    }
                    const rawSeries = Array.isArray(res.series) ? res.series : [];
                    target.series = rawSeries.map((entry, index) => ({
                        scope: entry?.scope,
                        name: entry?.name || "",
                        iconUrl: null,
                        color: entry?.scope === -2 || entry?.name === "Other"
                            ? seriesColor(-1)
                            : seriesColor(index),
                        points: Array.isArray(entry?.points) ? entry.points : [],
                    }));
                    target.host = Array.isArray(res.host) ? res.host : [];
                    target.capacity = res.capacity && typeof res.capacity === "object" ? res.capacity : null;
                    target.error = "";
                })
                .catch((err) => {
                    if (reqId !== target.reqId) {
                        return;
                    }
                    if (!silent) {
                        target.error = err?.message || this.$t("Failed to load chart data");
                    }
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

.ui-sproj :deep(.ui-page-header__main) {
    flex: 1 1 20rem;
    min-width: min(20rem, 100%);
}

.ui-sproj :deep(.ui-page-header__meta) {
    overflow: visible;
}

.ui-sproj__shares {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--space-2) var(--space-5);
    margin-top: var(--space-1);
    overflow: visible;
}

.ui-sproj__share-item {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: flex-start;
    gap: var(--space-2);
    overflow: visible;
}

.ui-sproj__share-label {
    flex-shrink: 0;
    font-size: var(--text-size-caption);
    font-weight: 500;
    line-height: 1.35;
    padding-top: 0.125rem;
    color: var(--text-tertiary);
    white-space: nowrap;
}

.ui-sproj__share-item :deep(.ui-share-line) {
    flex: 0 0 auto;
    overflow: visible;
}

.ui-sproj__share-item :deep(.ui-share-line__primary),
.ui-sproj__share-item :deep(.ui-share-line__secondary) {
    flex-wrap: nowrap;
    white-space: nowrap;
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
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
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

.ui-sproj__filter-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}

.ui-sproj__filter-chip {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0.25rem 0.625rem;
    border: 1px solid color-mix(in srgb, var(--color-accent-500) 40%, transparent);
    border-radius: var(--radius-pill);
    background-color: color-mix(in srgb, var(--color-accent-500) 12%, var(--surface-raised));
    font-size: var(--text-size-caption);
    font-weight: 500;
    color: var(--text-primary);
}

.ui-sproj__filter-clear {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.125rem;
    height: 1.125rem;
    padding: 0;
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    transition: color var(--duration-fast) var(--ease-out), background-color var(--duration-fast) var(--ease-out);
}

.ui-sproj__filter-clear:hover {
    color: var(--text-primary);
    background-color: var(--surface-hover);
}

.ui-sproj__filter-clear:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
    .ui-sproj__filter-clear {
        transition: none;
    }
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
