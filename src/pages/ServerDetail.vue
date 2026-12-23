<template>
    <transition name="slide-fade" appear>
        <div class="ui-sdetail">
            <template v-if="pageLoading">
                <div class="ui-sdetail__skeleton-head">
                    <Skeleton width="8rem" height="0.875rem" />
                    <Skeleton width="18rem" height="1.75rem" />
                    <Skeleton width="28rem" height="1rem" />
                </div>
                <Skeleton width="100%" height="2.5rem" />
                <div class="ui-sdetail__chart-grid">
                    <Skeleton height="16rem" />
                    <Skeleton height="16rem" />
                </div>
                <div class="ui-sdetail__host-grid">
                    <Skeleton height="14rem" />
                    <Skeleton height="14rem" />
                    <Skeleton height="14rem" />
                </div>
            </template>

            <section v-else-if="pageError" class="ui-sdetail__error-panel" role="alert">
                <EmptyState
                    icon="server"
                    :title="pageNotFound ? $t('Server not found') : $t('Failed to load server')"
                    :description="pageError"
                >
                    <AppButton v-if="!pageNotFound" variant="secondary" @click="loadAll()">
                        {{ $t("Try again") }}
                    </AppButton>
                    <AppButton variant="primary" :to="listPath">
                        {{ runner ? $t("Back to machines") : $t("Back to servers") }}
                    </AppButton>
                </EmptyState>
            </section>

            <template v-else-if="server">
                <PageHeader :title="server.name">
                    <template #breadcrumb>
                        <template v-if="runner">
                            <router-link to="/runners">{{ $t("Runners") }}</router-link>
                            <span aria-hidden="true">/</span>
                            <router-link to="/runners/machines">{{ $t("Machines") }}</router-link>
                        </template>
                        <router-link v-else to="/servers">{{ $t("Servers") }}</router-link>
                        <span aria-hidden="true">/</span>
                        <span>{{ server.name }}</span>
                    </template>

                    <template #leading>
                        <StatusDot :state="dotState" />
                    </template>

                    <template #meta>
                        <div class="ui-sdetail__meta">
                            <span v-if="facts.os" class="ui-sdetail__meta-item ui-sdetail__mono">
                                {{ facts.os }}
                            </span>
                            <span v-if="facts.kernel" class="ui-sdetail__meta-item ui-sdetail__mono">
                                {{ facts.kernel }}
                            </span>
                            <span v-if="hasUptime" class="ui-sdetail__meta-item ui-sdetail__mono">
                                {{ $t("serverUptimeValue", { duration: formatDuration(facts.uptime_s) }) }}
                            </span>
                            <span v-if="server.agentVersion" class="ui-sdetail__meta-item ui-sdetail__mono">
                                {{ $t("serverAgentValue", { version: server.agentVersion }) }}
                            </span>
                            <AppBadge v-if="hasAgentUpdate" variant="pending">
                                <font-awesome-icon icon="arrow-alt-circle-up" aria-hidden="true" />
                                {{ $t("Update available") }}
                            </AppBadge>
                            <AppBadge v-if="facts.reboot_required" variant="pending">
                                <font-awesome-icon icon="exclamation-triangle" aria-hidden="true" />
                                {{ $t("Reboot required") }}
                            </AppBadge>
                            <span
                                v-if="server.lastSeen"
                                class="ui-sdetail__meta-item ui-sdetail__mono"
                                :title="fullLastSeen"
                            >
                                {{ $t("serverLastSeen", { time: ago(server.lastSeen) }) }}
                            </span>
                        </div>
                    </template>

                    <template #actions>
                        <StatusPill :status="server.status || 'unknown'" />
                        <RangePicker v-if="tab === 'overview'" :model-value="range" @update:model-value="setRange" />
                    </template>
                </PageHeader>

                <AppTabs
                    :model-value="tab"
                    :tabs="tabs"
                    @update:model-value="setTab"
                >
                    <TabsContent value="overview" class="ui-sdetail__panel">
                        <GithubConnection
                            v-if="runner && $root.canOpen('/runners/new')"
                            :server-id="serverId"
                        />
                        <section class="ui-sdetail__section">
                            <h2 class="ui-sdetail__section-title">{{ $t("Who is using this server") }}</h2>
                            <div class="ui-sdetail__chart-grid">
                                <div class="ui-sdetail__card">
                                    <StackedUsageChart
                                        :markers="markers"
                                        :title="$t('CPU')"
                                        :caption="$t('serverStackedCpuCaption')"
                                        :series="stackedCpu.series"
                                        :host="stackedCpu.host"
                                        :capacity="stackedCpu.capacity"
                                        metric="cpu"
                                        :loading="stackedCpu.loading"
                                        :error="stackedCpu.error"
                                        @retry="loadStacked('cpu')"
                                    />
                                </div>
                                <div class="ui-sdetail__card">
                                    <StackedUsageChart
                                        :markers="markers"
                                        :title="$t('Memory')"
                                        :caption="$t('serverStackedMemoryCaption')"
                                        :series="stackedMem.series"
                                        :host="stackedMem.host"
                                        :capacity="stackedMem.capacity"
                                        metric="mem"
                                        :loading="stackedMem.loading"
                                        :error="stackedMem.error"
                                        @retry="loadStacked('mem')"
                                    />
                                </div>
                            </div>
                        </section>

                        <MarkerList :markers="markers" />

                        <section class="ui-sdetail__section">
                            <h2 class="ui-sdetail__section-title">{{ $t("Host resources") }}</h2>
                            <div class="ui-sdetail__host-grid">
                                <div class="ui-sdetail__card">
                                    <UsageChart
                                        :markers="markers"
                                        :title="$t('Disk used')"
                                        :caption="$t('serverDiskUsedCaption')"
                                        reserve-caption
                                        :points="diskPoints"
                                        unit="percent"
                                        :max="100"
                                        :loading="hostSeries.loading"
                                        :error="hostSeries.error"
                                        @retry="loadHostSeries()"
                                    />
                                </div>
                                <div class="ui-sdetail__card">
                                    <UsageChart
                                        :markers="markers"
                                        :title="$t('Network in and out')"
                                        :caption="$t('serverNetworkCaption')"
                                        reserve-caption
                                        :points="networkPoints"
                                        unit="rate"
                                        :loading="hostSeries.loading"
                                        :error="hostSeries.error"
                                        @retry="loadHostSeries()"
                                    />
                                </div>
                                <div class="ui-sdetail__card">
                                    <UsageChart
                                        :markers="markers"
                                        :title="$t('Load')"
                                        :caption="loadCaption"
                                        reserve-caption
                                        :points="loadPoints"
                                        unit="number"
                                        :loading="hostSeries.loading"
                                        :error="hostSeries.error"
                                        @retry="loadHostSeries()"
                                    />
                                </div>
                            </div>
                        </section>
                    </TabsContent>

                    <TabsContent value="projects" class="ui-sdetail__panel">
                        <div class="ui-sdetail__projects-head">
                            <h2 class="ui-sdetail__section-title">{{ $t("Projects") }}</h2>
                            <AppButton v-if="$root.isAdmin" size="sm" variant="primary" @click="openCreateProject">
                                <template #icon><font-awesome-icon icon="plus" /></template>
                                {{ $t("Add project") }}
                            </AppButton>
                        </div>

                        <div v-if="projectsState.loading" class="ui-sdetail__project-grid">
                            <Skeleton v-for="n in 3" :key="`proj-skel-${n}`" height="13rem" />
                        </div>

                        <div v-else-if="projectsState.error" class="ui-sdetail__inline-error" role="alert">
                            <span class="ui-sdetail__inline-error-text">
                                <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                                {{ projectsState.error }}
                            </span>
                            <AppButton size="sm" variant="secondary" @click="loadProjects()">
                                {{ $t("Try again") }}
                            </AppButton>
                        </div>

                        <EmptyState
                            v-else-if="sortedProjects.length === 0"
                            icon="folder"
                            :title="$t('No projects yet. Everything is unassigned.')"
                            :description="$t('noServerProjectsText')"
                        >
                            <AppButton v-if="$root.isAdmin" variant="primary" @click="openCreateProject">
                                <template #icon><font-awesome-icon icon="plus" /></template>
                                {{ $t("Create a project from these") }}
                            </AppButton>
                        </EmptyState>

                        <div v-else class="ui-sdetail__project-grid">
                            <ProjectCard
                                v-for="project in sortedProjects"
                                :key="project.id"
                                :project="project"
                                :host-cpu="projectsState.hostCpu"
                                :server-id="server.id"
                            />

                            <article class="ui-sdetail__unassigned">
                                <header class="ui-sdetail__unassigned-head">
                                    <h3 class="ui-sdetail__unassigned-title">{{ $t("Unassigned") }}</h3>
                                    <AppBadge variant="neutral">
                                        <span class="ui-sdetail__mono">{{ unassignedCount }}</span>
                                        <span>{{ unassignedCountLabel }}</span>
                                    </AppBadge>
                                </header>

                                <div class="ui-sdetail__unassigned-spark">
                                    <Sparkline
                                        :points="unassignedSpark"
                                        :height="32"
                                        tone="neutral"
                                        :label="$t('CPU in the last 24 hours')"
                                    />
                                </div>

                                <dl class="ui-sdetail__unassigned-stats">
                                    <div class="ui-sdetail__unassigned-stat">
                                        <dt>{{ $t("CPU") }}</dt>
                                        <dd>
                                            <ShareLine
                                                :value="formatCores(projectsState.unassigned.cpu)"
                                                :server-pct="unassignedCpuServerPct"
                                                :used-pct="unassignedCpuUsedPct"
                                            />
                                        </dd>
                                    </div>
                                    <div class="ui-sdetail__unassigned-stat">
                                        <dt>{{ $t("Memory") }}</dt>
                                        <dd>
                                            <ShareLine
                                                :value="formatBytes(projectsState.unassigned.mem)"
                                                :server-pct="unassignedMemServerPct"
                                                :used-pct="unassignedMemUsedPct"
                                            />
                                        </dd>
                                    </div>
                                </dl>

                                <div v-if="$root.isAdmin" class="ui-sdetail__unassigned-actions">
                                    <AppButton
                                        size="sm"
                                        variant="secondary"
                                        @click="openCreateProject"
                                    >
                                        <template #icon><font-awesome-icon icon="plus" /></template>
                                        {{ $t("Create a project from these") }}
                                    </AppButton>
                                </div>
                            </article>
                        </div>
                    </TabsContent>

                    <TabsContent value="security" class="ui-sdetail__panel">
                        <div class="ui-sdetail__projects-head">
                            <h2 class="ui-sdetail__section-title">{{ $t("Security") }}</h2>
                            <AppButton size="sm" variant="secondary" :to="`/add?type=server-metric&server=${server.id}`">
                                <template #icon><font-awesome-icon icon="bell" /></template>
                                {{ $t("serverAddAlert") }}
                            </AppButton>
                        </div>
                        <ServerFindings :key="serverId" :server-id="serverId" />
                    </TabsContent>

                    <TabsContent value="software" class="ui-sdetail__panel">
                        <EmptyState
                            v-if="!hasAnySoftware"
                            icon="list"
                            :title="$t('No software information yet')"
                            :description="$t('noServerSoftwareText')"
                        />

                        <div v-else class="ui-sdetail__software-groups">
                            <section v-if="systemRows.length > 0" class="ui-sdetail__sw-group">
                                <h2 class="ui-sdetail__section-title">{{ $t("System") }}</h2>
                                <div class="ui-sdetail__sw-card">
                                    <div
                                        v-for="row in systemRows"
                                        :key="row.key"
                                        class="ui-sdetail__sw-row"
                                    >
                                        <span class="ui-sdetail__sw-name">{{ row.label }}</span>
                                        <span class="ui-sdetail__sw-value-wrap">
                                            <span class="ui-sdetail__sw-version ui-sdetail__mono">{{ row.value }}</span>
                                            <AppBadge v-if="row.updateAvailable" variant="pending">
                                                <font-awesome-icon icon="arrow-alt-circle-up" aria-hidden="true" />
                                                {{ $t("Update available") }}
                                            </AppBadge>
                                        </span>
                                    </div>
                                </div>
                            </section>

                            <section v-if="groupedSoftware.runtimes.length > 0" class="ui-sdetail__sw-group">
                                <h2 class="ui-sdetail__section-title">{{ $t("Runtimes") }}</h2>
                                <div class="ui-sdetail__sw-card">
                                    <div
                                        v-for="(item, idx) in groupedSoftware.runtimes"
                                        :key="`rt-${item.name}-${idx}`"
                                        class="ui-sdetail__sw-row"
                                    >
                                        <span class="ui-sdetail__sw-pkg ui-sdetail__mono">{{ item.name }}</span>
                                        <span class="ui-sdetail__sw-version ui-sdetail__mono">{{ item.version || "-" }}</span>
                                    </div>
                                </div>
                            </section>

                            <section v-if="groupedSoftware.containers.length > 0" class="ui-sdetail__sw-group">
                                <h2 class="ui-sdetail__section-title">{{ $t("Containers") }}</h2>
                                <div class="ui-sdetail__sw-card">
                                    <div
                                        v-for="(item, idx) in groupedSoftware.containers"
                                        :key="`ct-${item.name}-${idx}`"
                                        class="ui-sdetail__sw-row"
                                    >
                                        <span class="ui-sdetail__sw-pkg ui-sdetail__mono">{{ item.name }}</span>
                                        <span class="ui-sdetail__sw-version ui-sdetail__mono">{{ item.version || "-" }}</span>
                                    </div>
                                </div>
                            </section>
                        </div>
                    </TabsContent>

                    <TabsContent value="settings" class="ui-sdetail__panel">
                        <div class="ui-sdetail__settings">
                            <FormSection
                                :title="$t('Rename server')"
                                :help="$t('serverRenameHelp')"
                            >
                                <form class="ui-sdetail__form" novalidate @submit.prevent="submitRename">
                                    <AppInput
                                        v-model="renameInput"
                                        :label="$t('Server name')"
                                        :error="renameError"
                                        required
                                        autocomplete="off"
                                        @update:model-value="renameError = ''"
                                    />
                                    <div class="ui-sdetail__form-actions">
                                        <AppButton
                                            type="submit"
                                            variant="primary"
                                            :loading="renaming"
                                            :disabled="renameDisabled"
                                        >
                                            <template #icon><font-awesome-icon icon="save" /></template>
                                            {{ $t("Save") }}
                                        </AppButton>
                                    </div>
                                </form>
                            </FormSection>

                            <FormSection
                                :title="$t('Rotate agent token')"
                                :help="$t('serverRotateTokenHelp')"
                            >
                                <div class="ui-sdetail__setting-action">
                                    <p class="ui-sdetail__setting-note">{{ $t("serverRotateTokenNote") }}</p>
                                    <AppButton variant="danger" @click="openRotateDialog">
                                        <template #icon><font-awesome-icon icon="undo" /></template>
                                        {{ $t("Rotate token") }}
                                    </AppButton>
                                </div>
                            </FormSection>

                            <FormSection
                                :title="$t('Danger Zone')"
                                :help="$t('serverDeleteHelp')"
                            >
                                <div class="ui-sdetail__setting-action">
                                    <p class="ui-sdetail__setting-note">{{ $t("serverDeleteNote") }}</p>
                                    <AppButton variant="danger" @click="openDeleteDialog">
                                        <template #icon><font-awesome-icon icon="trash" /></template>
                                        {{ $t("Delete server") }}
                                    </AppButton>
                                </div>
                            </FormSection>
                        </div>
                    </TabsContent>
                </AppTabs>

                <AppDialog
                    :model-value="rotateDialogOpen"
                    size="md"
                    @update:model-value="onRotateDialogToggle"
                >
                    <template #title>
                        {{ rotatedToken ? $t("New agent token") : $t("Rotate agent token") }}
                    </template>
                    <template #description>
                        {{ rotatedToken ? $t("serverTokenOnceWarning") : $t("serverRotateConfirmText") }}
                    </template>

                    <div v-if="rotatedToken" class="ui-sdetail__token-box">
                        <div class="ui-sdetail__token-head">
                            <span class="ui-sdetail__token-label">{{ $t("Agent token") }}</span>
                            <AppButton size="sm" variant="secondary" @click="copyRotatedToken">
                                <template #icon>
                                    <font-awesome-icon :icon="tokenCopied ? 'check' : 'copy'" />
                                </template>
                                {{ tokenCopied ? $t("Copied") : $t("Copy token") }}
                            </AppButton>
                        </div>
                        <pre class="ui-sdetail__token-pre"><code>{{ rotatedToken }}</code></pre>
                        <p class="ui-sdetail__token-warn">
                            <font-awesome-icon icon="exclamation-triangle" aria-hidden="true" />
                            <span>{{ $t("serverTokenOnceWarning") }}</span>
                        </p>
                    </div>

                    <template #footer>
                        <template v-if="rotatedToken">
                            <AppButton variant="primary" @click="onRotateDialogToggle(false)">
                                {{ $t("Close") }}
                            </AppButton>
                        </template>
                        <template v-else>
                            <AppButton
                                variant="secondary"
                                :disabled="rotating"
                                @click="onRotateDialogToggle(false)"
                            >
                                {{ $t("Cancel") }}
                            </AppButton>
                            <AppButton
                                variant="danger"
                                :loading="rotating"
                                @click="confirmRotateToken"
                            >
                                {{ $t("Rotate token") }}
                            </AppButton>
                        </template>
                    </template>
                </AppDialog>

                <AppDialog
                    :model-value="deleteDialogOpen"
                    size="md"
                    @update:model-value="onDeleteDialogToggle"
                >
                    <template #title>{{ $t("Delete server") }}</template>
                    <template #description>
                        {{ $t("serverDeleteConfirmText", { name: server.name }) }}
                        <template v-if="server.ciRunCount > 0">
                            {{ $t(pluralKey(server.ciRunCount, "deleteRunsNoteOne", "deleteRunsNote"), { count: server.ciRunCount }) }}
                        </template>
                    </template>

                    <AppInput
                        v-model="deleteConfirmName"
                        :label="$t('Type server name to confirm')"
                        :placeholder="server.name"
                        autocomplete="off"
                    />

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
                            :disabled="!deleteMatches"
                            @click="confirmDeleteServer"
                        >
                            {{ $t("Delete") }}
                        </AppButton>
                    </template>
                </AppDialog>
                <RulesEditor
                    v-model="createDialogOpen"
                    :server-id="server.id"
                    :project="null"
                    @saved="onProjectSaved"
                />
            </template>
        </div>
    </transition>
</template>

<script>
import { TabsContent } from "reka-ui";
import GithubConnection from "../components/runners/GithubConnection.vue";
import ProjectCard from "../components/servers/ProjectCard.vue";
import RangePicker from "../components/servers/RangePicker.vue";
import RulesEditor from "../components/servers/RulesEditor.vue";
import ShareLine from "../components/servers/ShareLine.vue";
import Sparkline from "../components/servers/Sparkline.vue";
import StackedUsageChart from "../components/servers/StackedUsageChart.vue";
import StatusPill from "../components/servers/StatusPill.vue";
import UsageChart from "../components/servers/UsageChart.vue";
import MarkerList from "../components/MarkerList.vue";
import ServerFindings from "../components/servers/ServerFindings.vue";
import servers from "../mixins/servers";
import { loadMarkers } from "../util-chart-markers";
import { pluralKey } from "../util-runners";
import {
    formatBytes,
    formatDuration,
    groupSoftware,
    seriesColor,
    sortProjects,
} from "../util-servers";

const VALID_RANGES = [ "1h", "6h", "24h", "7d", "30d", "1y" ];
const VALID_TABS = [ "overview", "projects", "security", "software", "settings" ];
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
 * Validate a tab query string, defaulting to overview.
 * @param {unknown} value Route query value
 * @returns {string} Valid tab key
 */
function normalizeTab(value) {
    return typeof value === "string" && VALID_TABS.includes(value) ? value : "overview";
}

export default {
    name: "ServerDetail",
    components: {
        TabsContent,
        GithubConnection,
        MarkerList,
        ProjectCard,
        RangePicker,
        RulesEditor,
        ServerFindings,
        ShareLine,
        Sparkline,
        StackedUsageChart,
        StatusPill,
        UsageChart,
    },
    mixins: [ servers ],
    props: {
        /** True under /runners/machines/:id, where the page is a runner machine */
        runner: {
            type: Boolean,
            default: false,
        },
    },
    data() {
        return {
            markers: [],
            pageLoading: true,
            pageError: "",
            pageNotFound: false,
            server: null,
            serverReqId: 0,
            reloadTimer: null,
            copyTimer: null,

            stackedCpu: {
                loading: true,
                error: "",
                series: [],
                host: [],
                capacity: null,
                reqId: 0,
            },
            stackedMem: {
                loading: true,
                error: "",
                series: [],
                host: [],
                capacity: null,
                reqId: 0,
            },
            hostSeries: {
                loading: true,
                error: "",
                points: [],
                reqId: 0,
            },
            projectsState: {
                loading: true,
                error: "",
                projects: [],
                unassigned: {
                    cpu: 0,
                    mem: 0,
                    spark: [],
                    workloadCount: 0,
                },
                hostCpu: 0,
                hostCpuCount: 0,
                reqId: 0,
            },

            renameInput: "",
            renameError: "",
            renaming: false,

            rotateDialogOpen: false,
            rotating: false,
            rotatedToken: "",
            tokenCopied: false,

            deleteDialogOpen: false,
            deleteConfirmName: "",
            deleting: false,

            createDialogOpen: false,
        };
    },
    computed: {
        /**
         * Numeric server identifier from the current route.
         * @returns {number} Server id
         */
        serverId() {
            return Number(this.$route.params.id);
        },

        /**
         * Where the list of machines or servers lives.
         * @returns {string} List route
         */
        listPath() {
            return this.runner ? "/runners/machines" : "/servers";
        },

        /**
         * Active time range persisted in the route query.
         * @returns {string} One of 1h, 6h, 24h, 7d, 30d, 1y
         */
        range() {
            return normalizeRange(this.$route.query.range);
        },

        /**
         * Active tab key persisted in the route query.
         * @returns {string} One of overview, projects, security, software, settings
         */
        tab() {
            const tab = normalizeTab(this.$route.query.tab);
            return this.runner && tab === "projects" ? "overview" : tab;
        },

        /**
         * Tab configuration passed to AppTabs.
         * @returns {Array<{value: string, label: string, icon: string}>} Tab definitions
         */
        tabs() {
            return [
                { value: "overview", label: this.$t("Overview"), icon: "tachometer-alt" },
                // A runner machine runs jobs for repos, it hosts no projects to group
                ...(this.runner ? [] : [{ value: "projects", label: this.$t("Projects"), icon: "folder" }]),
                { value: "security", label: this.$t("Security"), icon: "exclamation-triangle" },
                { value: "software", label: this.$t("Software"), icon: "list" },
                ...(this.$root.isAdmin ? [{ value: "settings", label: this.$t("Settings"), icon: "cog" }] : []),
            ];
        },

        /**
         * Guarded host facts object from the server payload.
         * @returns {object} Server facts dictionary
         */
        facts() {
            return this.server && this.server.facts ? this.server.facts : {};
        },

        /**
         * StatusDot state mapped from server status (degraded uses pending color).
         * @returns {"up"|"down"|"pending"|"maintenance"|"unknown"} Dot state name
         */
        dotState() {
            const status = this.server?.status;
            if (status === "degraded") {
                return "pending";
            }
            if ([ "up", "down", "pending", "maintenance", "unknown" ].includes(status)) {
                return status;
            }
            return "unknown";
        },

        /**
         * True when uptime seconds are present as a finite number.
         * @returns {boolean} Whether to display uptime
         */
        hasUptime() {
            return Number.isFinite(this.facts.uptime_s);
        },

        /**
         * True when the installed agent version differs from latestAgentVersion.
         * @returns {boolean} Whether an update badge should show
         */
        hasAgentUpdate() {
            if (!this.server || !this.server.agentVersion || !this.server.latestAgentVersion) {
                return false;
            }
            return this.server.agentVersion !== this.server.latestAgentVersion;
        },

        /**
         * Full formatted timestamp for the last-seen tooltip.
         * @returns {string} Full timestamp text
         */
        fullLastSeen() {
            const value = this.server?.lastSeen;
            if (!value) {
                return "";
            }
            if (typeof value === "number") {
                return this.$root.unixToDateTime(value);
            }
            return this.$root.datetime(value);
        },

        /**
         * Host disk usage percentage points derived from diskUsed / diskTotal.
         * @returns {Array<{ts: number, value: number|null}>} Percentage chart points
         */
        diskPoints() {
            return this.hostSeries.points.map((point) => {
                const used = point?.diskUsed;
                const total = point?.diskTotal;
                if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) {
                    return { ts: point.ts, value: null };
                }
                return {
                    ts: point.ts,
                    value: Math.max(0, Math.min(100, (used / total) * 100)),
                };
            });
        },

        /**
         * Combined network receive + transmit rate points.
         * @returns {Array<{ts: number, value: number|null}>} Rate chart points
         */
        networkPoints() {
            return this.hostSeries.points.map((point) => {
                const rx = Number.isFinite(point?.netRx) ? point.netRx : null;
                const tx = Number.isFinite(point?.netTx) ? point.netTx : null;
                if (rx === null && tx === null) {
                    return { ts: point.ts, value: null };
                }
                return {
                    ts: point.ts,
                    value: (rx || 0) + (tx || 0),
                };
            });
        },

        /**
         * Host 1-minute load average points.
         * @returns {Array<{ts: number, value: number|null}>} Load chart points
         */
        loadPoints() {
            return this.hostSeries.points.map((point) => ({
                ts: point.ts,
                value: Number.isFinite(point?.load1) ? point.load1 : null,
            }));
        },

        /**
         * Plain-language caption for the host load chart.
         * @returns {string} Localized load caption
         */
        loadCaption() {
            const count = this.facts.cpu_count;
            if (Number.isFinite(count) && count > 0) {
                if (count === 1) {
                    return this.$t("serverLoadCaptionOneCore");
                }
                return this.$t("serverLoadCaptionWithCores", { n: count });
            }
            return this.$t("serverLoadCaption");
        },

        /**
         * Projects sorted by share of host CPU descending, then by name.
         * @returns {Array<object>} Sorted project list
         */
        sortedProjects() {
            return sortProjects(this.projectsState.projects, this.projectsState.hostCpu);
        },

        /**
         * Unassigned workload count.
         * @returns {number} Workload count
         */
        unassignedCount() {
            return Number.isFinite(this.projectsState.unassigned?.workloadCount)
                ? this.projectsState.unassigned.workloadCount
                : 0;
        },

        /**
         * Singular or plural label for unassigned workload count.
         * @returns {string} Localized label
         */
        unassignedCountLabel() {
            return this.unassignedCount === 1
                ? this.$t("workload")
                : this.$t("workloads");
        },

        /**
         * Guarded 24h CPU sparkline points for the Unassigned card.
         * @returns {number[]} Sparkline points
         */
        unassignedSpark() {
            return Array.isArray(this.projectsState.unassigned?.spark)
                ? this.projectsState.unassigned.spark
                : [];
        },

        /**
         * Unassigned CPU percent of total server capacity, or null.
         * @returns {number|null} CPU percent of server
         */
        unassignedCpuServerPct() {
            const val = this.projectsState.unassigned?.cpuServerPct;
            return Number.isFinite(val) ? val : null;
        },

        /**
         * Unassigned CPU percent of currently used host CPU, or null.
         * @returns {number|null} CPU percent of used
         */
        unassignedCpuUsedPct() {
            const val = this.projectsState.unassigned?.cpuUsedPct;
            return Number.isFinite(val) ? val : null;
        },

        /**
         * Unassigned memory percent of total server capacity, or null.
         * @returns {number|null} Memory percent of server
         */
        unassignedMemServerPct() {
            const val = this.projectsState.unassigned?.memServerPct;
            return Number.isFinite(val) ? val : null;
        },

        /**
         * Unassigned memory percent of currently used host memory, or null.
         * @returns {number|null} Memory percent of used
         */
        unassignedMemUsedPct() {
            const val = this.projectsState.unassigned?.memUsedPct;
            return Number.isFinite(val) ? val : null;
        },

        /**
         * System facts and agent version rows for the Software tab.
         * @returns {Array<{key: string, label: string, value: string, updateAvailable?: boolean}>} System rows
         */
        systemRows() {
            const rows = [];
            if (this.facts.os) {
                rows.push({ key: "os", label: this.$t("OS"), value: String(this.facts.os) });
            }
            if (this.facts.kernel) {
                rows.push({ key: "kernel", label: this.$t("Kernel"), value: String(this.facts.kernel) });
            }
            if (this.facts.arch) {
                rows.push({ key: "arch", label: this.$t("Architecture"), value: String(this.facts.arch) });
            }
            if (Number.isFinite(this.facts.cpu_count)) {
                rows.push({ key: "cpu_count", label: this.$t("CPU count"), value: String(this.facts.cpu_count) });
            }
            if (Number.isFinite(this.facts.mem_total)) {
                rows.push({ key: "mem_total", label: this.$t("Memory"), value: formatBytes(this.facts.mem_total) });
            }
            if (this.facts.hostname) {
                rows.push({ key: "hostname", label: this.$t("Hostname"), value: String(this.facts.hostname) });
            }
            if (this.server?.agentVersion) {
                rows.push({
                    key: "agent",
                    label: this.$t("Agent"),
                    value: String(this.server.agentVersion),
                    updateAvailable: this.hasAgentUpdate,
                });
            }
            return rows;
        },

        /**
         * Software entries grouped into runtimes and containers.
         * @returns {{runtimes: Array<object>, containers: Array<object>}} Grouped software
         */
        groupedSoftware() {
            return groupSoftware(this.server?.software);
        },

        /**
         * True when at least one Software tab group has items.
         * @returns {boolean} Whether any software rows exist
         */
        hasAnySoftware() {
            return (
                this.systemRows.length > 0 ||
                this.groupedSoftware.runtimes.length > 0 ||
                this.groupedSoftware.containers.length > 0
            );
        },

        /**
         * True when the rename input is unchanged or empty.
         * @returns {boolean} Whether Save should be disabled
         */
        renameDisabled() {
            const trimmed = this.renameInput.trim();
            return !trimmed || trimmed === this.server?.name;
        },

        /**
         * True when the typed delete confirmation matches the server name exactly.
         * @returns {boolean} Whether Delete can proceed
         */
        deleteMatches() {
            return Boolean(this.server) && this.deleteConfirmName === this.server.name;
        },
    },
    watch: {
        "$route.params.id"() {
            this.loadAll();
        },
        runner() {
            // The page was reused after the redirect between /servers and /runners/machines
            this.loadAll();
        },
        range() {
            if (this.server) {
                this.loadOverviewSeries();
            }
        },
        "$route.query.create"(val) {
            if (val === "1") {
                this.openCreateProject();
            }
        },
    },
    mounted() {
        this.$root.emitter.on("serversChanged", this.onServersChanged);
        if (this.$route.query.create === "1") {
            this.createDialogOpen = true;
            this.clearCreateQuery();
        }
        this.loadAll();
    },
    beforeUnmount() {
        this.$root.emitter.off("serversChanged", this.onServersChanged);
        clearTimeout(this.reloadTimer);
        clearTimeout(this.copyTimer);
    },
    methods: {
        formatBytes,
        formatDuration,
        pluralKey,

        /**
         * Format CPU millicores as a compact core count label.
         * @param {number} millicores CPU usage in millicores
         * @returns {string} Localized core count string
         */
        formatCores(millicores) {
            if (!Number.isFinite(millicores) || millicores <= 0) {
                return this.$t("serverCores", { count: "0" });
            }
            const cores = millicores / 1000;
            const formatted = cores < 1 ? cores.toFixed(2) : cores.toFixed(1);
            if (formatted === "1.0") {
                return this.$t("serverCoresOne", { count: "1" });
            }
            return this.$t("serverCores", { count: formatted });
        },

        /**
         * Update the active time range in the route query.
         * @param {string} nextRange Range key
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
         * Update the active tab in the route query.
         * @param {string} nextTab Tab key
         * @returns {void}
         */
        setTab(nextTab) {
            const normalized = normalizeTab(nextTab);
            if (normalized === this.tab && this.$route.query.tab === normalized) {
                return;
            }
            this.$router.replace({
                query: {
                    ...this.$route.query,
                    tab: normalized,
                },
            });
        },

        /**
         * Load server details, overview series, and projects.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep existing UI visible during background refresh
         * @returns {Promise<void>} Resolves when the server request settles
         */
        loadAll({ silent = false } = {}) {
            return this.loadServer({ silent }).then((ok) => {
                if (ok) {
                    this.loadOverviewSeries({ silent });
                    this.loadProjects({ silent });
                }
            });
        },

        /**
         * Fetch the server record and metadata via getServer.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep current content during refresh
         * @returns {Promise<boolean>} True if loaded successfully and not stale
         */
        loadServer({ silent = false } = {}) {
            const reqId = ++this.serverReqId;
            if (!silent) {
                this.pageLoading = true;
                this.pageError = "";
                this.pageNotFound = false;
            }
            let redirecting = false;
            return this.callServersQuiet("getServer", this.serverId)
                .then((res) => {
                    if (reqId !== this.serverReqId) {
                        return false;
                    }
                    if (!res.server) {
                        this.server = null;
                        this.pageNotFound = true;
                        this.pageError = this.$t("serverNotFoundText");
                        return false;
                    }
                    // A runner machine lives under /runners and a plain server under /servers
                    const isRunner = res.server.runnerName != null;
                    if (isRunner !== this.runner) {
                        // Show nothing of the wrong kind: the skeleton stays up until the new route loads
                        redirecting = true;
                        this.$router.replace({
                            path: `${isRunner ? "/runners/machines" : "/servers"}/${this.serverId}`,
                            query: this.$route.query,
                        }).then((failure) => {
                            // A guard refused the move: show the page where it is
                            if (failure && reqId === this.serverReqId) {
                                this.server = res.server;
                                this.pageLoading = false;
                            }
                        });
                        return false;
                    }
                    const previousName = this.server?.name;
                    this.server = res.server;
                    if (!silent || this.renameInput === previousName || !this.renameInput) {
                        this.renameInput = res.server.name || "";
                    }
                    this.pageError = "";
                    this.pageNotFound = false;
                    return true;
                })
                .catch((err) => {
                    if (reqId !== this.serverReqId) {
                        return false;
                    }
                    if (!silent || !this.server) {
                        const msg = err?.message || this.$t("Failed to load server");
                        this.pageError = msg;
                        this.pageNotFound = /not found/i.test(msg);
                    }
                    return false;
                })
                .finally(() => {
                    if (reqId === this.serverReqId && !redirecting) {
                        this.pageLoading = false;
                    }
                });
        },

        /**
         * Fetch all charts displayed on the Overview tab.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep existing chart data during refresh
         * @returns {void}
         */
        loadOverviewSeries({ silent = false } = {}) {
            this.loadStacked("cpu", { silent });
            this.loadStacked("mem", { silent });
            this.loadHostSeries({ silent });
            loadMarkers(this, { serverId: this.serverId });
        },

        /**
         * Fetch stacked project usage series for CPU or Memory.
         * @param {"cpu"|"mem"} metric Metric name
         * @param {object} options Load options
         * @param {boolean} options.silent Keep existing data visible during refresh
         * @returns {Promise<void>} Resolves when the request settles
         */
        loadStacked(metric, { silent = false } = {}) {
            const target = metric === "mem" ? this.stackedMem : this.stackedCpu;
            const reqId = ++target.reqId;
            if (!silent) {
                target.loading = true;
                target.error = "";
            }
            return this.callServersQuiet("getServerStacked", this.serverId, {
                range: this.range,
                metric,
            })
                .then((res) => {
                    if (reqId !== target.reqId) {
                        return;
                    }
                    const rawSeries = Array.isArray(res.series) ? res.series : [];
                    target.series = rawSeries.map((entry, index) => ({
                        scope: entry?.scope,
                        name: entry?.name || "",
                        iconUrl: entry?.iconUrl || null,
                        color: entry?.name === "Other" ? seriesColor(-1) : seriesColor(index),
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
         * Fetch host-level series (scope 0) for Disk, Network, and Load charts.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep existing data visible during refresh
         * @returns {Promise<void>} Resolves when the request settles
         */
        loadHostSeries({ silent = false } = {}) {
            const reqId = ++this.hostSeries.reqId;
            if (!silent) {
                this.hostSeries.loading = true;
                this.hostSeries.error = "";
            }
            return this.callServersQuiet("getServerSeries", this.serverId, {
                scope: 0,
                range: this.range,
            })
                .then((res) => {
                    if (reqId !== this.hostSeries.reqId) {
                        return;
                    }
                    this.hostSeries.points = Array.isArray(res.points) ? res.points : [];
                    this.hostSeries.error = "";
                })
                .catch((err) => {
                    if (reqId !== this.hostSeries.reqId) {
                        return;
                    }
                    if (!silent) {
                        this.hostSeries.error = err?.message || this.$t("Failed to load chart data");
                    }
                })
                .finally(() => {
                    if (reqId === this.hostSeries.reqId) {
                        this.hostSeries.loading = false;
                    }
                });
        },

        /**
         * Fetch project cards and unassigned summary for the Projects tab.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep existing cards visible during refresh
         * @returns {Promise<void>} Resolves when the request settles
         */
        loadProjects({ silent = false } = {}) {
            const reqId = ++this.projectsState.reqId;
            if (!silent) {
                this.projectsState.loading = true;
                this.projectsState.error = "";
            }
            return this.callServersQuiet("getServerProjects", this.serverId)
                .then((res) => {
                    if (reqId !== this.projectsState.reqId) {
                        return;
                    }
                    this.projectsState.projects = Array.isArray(res.projects) ? res.projects : [];
                    this.projectsState.unassigned = res.unassigned || {
                        cpu: 0,
                        mem: 0,
                        spark: [],
                        workloadCount: 0,
                    };
                    this.projectsState.hostCpu = Number.isFinite(res.hostCpu) ? res.hostCpu : 0;
                    this.projectsState.hostCpuCount = Number.isFinite(res.hostCpuCount) ? res.hostCpuCount : 0;
                    this.projectsState.error = "";
                })
                .catch((err) => {
                    if (reqId !== this.projectsState.reqId) {
                        return;
                    }
                    if (!silent) {
                        this.projectsState.error = err?.message || this.$t("Failed to load projects");
                    }
                })
                .finally(() => {
                    if (reqId === this.projectsState.reqId) {
                        this.projectsState.loading = false;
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
         * Validate and persist a new server name.
         * @returns {void}
         */
        submitRename() {
            const trimmed = this.renameInput.trim();
            if (!trimmed) {
                this.renameError = this.$t("serverNameRequired");
                return;
            }
            if (trimmed.length > 100) {
                this.renameError = this.$t("serverNameTooLong");
                return;
            }
            if (trimmed === this.server?.name) {
                return;
            }

            this.renameError = "";
            this.renaming = true;
            this.callServers("renameServer", this.serverId, trimmed)
                .then(() => {
                    this.server = {
                        ...this.server,
                        name: trimmed,
                    };
                    this.renameInput = trimmed;
                    this.$root.toastSuccess(this.$t("Saved."));
                })
                .catch(() => {})
                .finally(() => {
                    this.renaming = false;
                });
        },

        /**
         * Open the rotate-token confirmation dialog.
         * @returns {void}
         */
        openRotateDialog() {
            this.rotatedToken = "";
            this.tokenCopied = false;
            this.rotateDialogOpen = true;
        },

        /**
         * Handle rotate-token dialog open/close and wipe the token once dismissed.
         * @param {boolean} open Desired open state
         * @returns {void}
         */
        onRotateDialogToggle(open) {
            if (!open && this.rotating) {
                return;
            }
            this.rotateDialogOpen = open;
            if (!open) {
                this.rotatedToken = "";
                this.tokenCopied = false;
                clearTimeout(this.copyTimer);
            }
        },

        /**
         * Confirm token rotation and display the returned token once in the dialog.
         * @returns {void}
         */
        confirmRotateToken() {
            this.rotating = true;
            this.callServers("rotateServerToken", this.serverId)
                .then((res) => {
                    this.rotatedToken = res.token || "";
                })
                .catch(() => {})
                .finally(() => {
                    this.rotating = false;
                });
        },

        /**
         * Copy the newly rotated token to the clipboard.
         * @returns {void}
         */
        copyRotatedToken() {
            this.copyText(this.rotatedToken)
                .then(() => {
                    this.tokenCopied = true;
                    clearTimeout(this.copyTimer);
                    this.copyTimer = setTimeout(() => {
                        this.tokenCopied = false;
                    }, 2000);
                })
                .catch(() => {});
        },

        /**
         * Open the typed-name delete confirmation dialog.
         * @returns {void}
         */
        openDeleteDialog() {
            this.deleteConfirmName = "";
            this.deleteDialogOpen = true;
        },

        /**
         * Handle delete dialog open/close and clear the confirmation input.
         * @param {boolean} open Desired open state
         * @returns {void}
         */
        onDeleteDialogToggle(open) {
            if (!open && this.deleting) {
                return;
            }
            this.deleteDialogOpen = open;
            if (!open) {
                this.deleteConfirmName = "";
            }
        },

        /**
         * Open the RulesEditor dialog in create mode and strip ?create=1 from the URL.
         * @returns {void}
         */
        openCreateProject() {
            this.createDialogOpen = true;
            this.clearCreateQuery();
        },

        /**
         * Remove the create query parameter so refreshes do not reopen the dialog.
         * @returns {void}
         */
        clearCreateQuery() {
            if (this.$route.query.create === undefined) {
                return;
            }
            const nextQuery = { ...this.$route.query };
            delete nextQuery.create;
            this.$router.replace({ query: nextQuery });
        },

        /**
         * Refresh projects and stacked overview charts after a new project is created.
         * @returns {void}
         */
        onProjectSaved() {
            this.$root.toastSuccess(this.$t("Saved."));
            this.loadProjects();
            this.loadOverviewSeries({ silent: true });
        },

        /**
         * Delete the server after exact name confirmation and return to the list it came from.
         * @returns {void}
         */
        confirmDeleteServer() {
            if (!this.deleteMatches) {
                return;
            }
            this.deleting = true;
            this.callServers("deleteServer", this.serverId)
                .then(() => {
                    this.deleteDialogOpen = false;
                    this.$root.toastSuccess(this.$t("Deleted."));
                    this.$router.push(this.listPath);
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
.ui-sdetail {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
}

.ui-sdetail :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-sdetail :deep(.ui-page-header__crumbs) {
    margin-bottom: var(--space-1);
}

.ui-sdetail :deep(.ui-page-header__row) {
    gap: var(--space-2) var(--space-4);
}

.ui-sdetail :deep(.ui-tabs__panels) {
    padding-top: var(--space-3);
}

.ui-sdetail__skeleton-head {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-sdetail__error-panel {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-sdetail__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-sdetail__meta-item {
    overflow-wrap: anywhere;
}

.ui-sdetail__mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-sdetail__panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
}

.ui-sdetail__section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
}

.ui-sdetail__section-title {
    margin: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-sdetail__chart-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
}

.ui-sdetail__host-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-3);
}

.ui-sdetail__card {
    min-width: 0;
    padding: var(--space-3);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-sdetail__inline-error {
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

.ui-sdetail__inline-error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-sdetail__projects-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-sdetail__project-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(19rem, 1fr));
    gap: var(--space-4);
}

.ui-sdetail__unassigned {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
    padding: var(--space-4);
    border: 1px dashed var(--border-default);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-sdetail__unassigned-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-sdetail__unassigned-title {
    margin: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-sdetail__unassigned-spark {
    padding-top: var(--space-1);
}

.ui-sdetail__unassigned-stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
    margin: 0;
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-subtle);
}

.ui-sdetail__unassigned-stat {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
}

.ui-sdetail__unassigned-stat dt {
    font-size: var(--text-size-caption);
    font-weight: 500;
    color: var(--text-tertiary);
}

.ui-sdetail__unassigned-stat dd {
    margin: 0;
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-primary);
}

.ui-sdetail__unassigned-actions {
    margin-top: auto;
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-subtle);
}

.ui-sdetail__software-groups {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
}

.ui-sdetail__sw-group {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-sdetail__sw-card {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    overflow: hidden;
}

.ui-sdetail__sw-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-size-body-sm);
}

.ui-sdetail__sw-row:last-child {
    border-bottom: 0;
}

.ui-sdetail__sw-name {
    color: var(--text-secondary);
}

.ui-sdetail__sw-pkg {
    color: var(--text-primary);
    overflow-wrap: anywhere;
}

.ui-sdetail__sw-value-wrap {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
}

.ui-sdetail__sw-version {
    color: var(--text-primary);
    overflow-wrap: anywhere;
}

.ui-sdetail__settings {
    display: flex;
    flex-direction: column;
}

.ui-sdetail__form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 28rem;
}

.ui-sdetail__form-actions {
    display: flex;
    justify-content: flex-start;
}

.ui-sdetail__setting-action {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-3);
}

.ui-sdetail__setting-note {
    margin: 0;
    font-size: var(--text-size-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);
}

.ui-sdetail__token-box {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
}

.ui-sdetail__token-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-sdetail__token-label {
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-sdetail__token-pre {
    max-width: 100%;
    margin: 0;
    padding: var(--space-3);
    overflow-x: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-control);
    background-color: var(--surface-base);
    font-family: var(--font-mono);
    font-size: var(--text-size-body-sm);
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
    white-space: pre;
}

.ui-sdetail__token-warn {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-size-caption);
    color: var(--color-pending);
}

@media (max-width: 1024px) {
    .ui-sdetail__chart-grid,
    .ui-sdetail__host-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (max-width: 640px) {
    .ui-sdetail__card,
    .ui-sdetail__unassigned {
        padding: var(--space-3);
    }

    .ui-sdetail__project-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
