<template>
    <transition name="slide-fade" appear>
        <div class="ui-all-projects">
            <PageHeader :title="$t('Projects')">
                <template #actions>
                    <AppDropdownMenu align="end">
                        <template #trigger>
                            <span>
                                <AppButton variant="primary">
                                    <template #icon><font-awesome-icon icon="plus" /></template>
                                    {{ $t("Create") }}
                                </AppButton>
                            </span>
                        </template>
                        <AppMenuItem icon="server" @select="$router.push('/servers/new')">
                            {{ $t("Add server") }}
                        </AppMenuItem>
                        <AppMenuItem icon="bug" @select="$router.push('/errors/projects/new')">
                            {{ $t("Create error project") }}
                        </AppMenuItem>
                        <AppMenuItem icon="heartbeat" @select="$router.push('/add')">
                            {{ $t("Add New Monitor") }}
                        </AppMenuItem>
                        <AppMenuItem icon="stream" @select="$router.push('/add-status-page')">
                            {{ $t("New Status Page") }}
                        </AppMenuItem>
                    </AppDropdownMenu>
                </template>
            </PageHeader>

            <div class="ui-all-projects__toolbar">
                <AppInput
                    v-model="search"
                    type="search"
                    class="ui-all-projects__search"
                    :placeholder="$t('allProjectsSearchPlaceholder')"
                    :aria-label="$t('allProjectsSearchPlaceholder')"
                >
                    <template #prefix>
                        <font-awesome-icon icon="search" aria-hidden="true" />
                    </template>
                </AppInput>

                <SegmentedControl
                    v-model="kindFilter"
                    class="ui-all-projects__kind"
                    :label="$t('allProjectsFilterSource')"
                    :options="kindOptions"
                />

                <div class="ui-all-projects__selects">
                    <AppSelect
                        v-model="statusFilter"
                        class="ui-all-projects__select"
                        :options="statusOptions"
                        :aria-label="$t('Filter by status')"
                    />
                    <AppSelect
                        v-if="serverOptions.length > 1"
                        v-model="serverFilter"
                        class="ui-all-projects__select"
                        :options="serverOptions"
                        :aria-label="$t('allProjectsFilterServer')"
                    />
                </div>
            </div>

            <div v-if="sourceErrors.length > 0" class="ui-all-projects__alerts" role="alert">
                <div
                    v-for="errItem in sourceErrors"
                    :key="errItem.key"
                    class="ui-all-projects__alert"
                >
                    <span class="ui-all-projects__alert-text">
                        <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                        <span>{{ errItem.message }}</span>
                    </span>
                    <AppButton size="sm" variant="secondary" @click="loadAll()">
                        {{ $t("Try again") }}
                    </AppButton>
                </div>
            </div>

            <template v-if="initialLoading">
                <div class="ui-all-projects__tiles">
                    <Skeleton v-for="n in 4" :key="`ptile-${n}`" height="4.75rem" />
                </div>
                <div class="ui-all-projects__grid">
                    <Skeleton v-for="n in 6" :key="`pcard-${n}`" height="13rem" />
                </div>
            </template>

            <EmptyState
                v-else-if="allProjects.length === 0"
                icon="folder"
                :title="$t('allProjectsEmptyTitle')"
                :description="$t('allProjectsEmptyText')"
            >
                <AppButton variant="primary" to="/servers/new">
                    <template #icon><font-awesome-icon icon="plus" /></template>
                    {{ $t("Add server") }}
                </AppButton>
                <AppButton variant="secondary" to="/errors/projects/new">
                    {{ $t("Create error project") }}
                </AppButton>
                <AppButton variant="secondary" to="/add">
                    {{ $t("Add New Monitor") }}
                </AppButton>
            </EmptyState>

            <template v-else>
                <div class="ui-all-projects__tiles">
                    <StatTile :label="$t('allProjectsTotal')" :value="allProjects.length" />
                    <StatTile
                        :label="$t('Needs attention')"
                        :value="attentionCount"
                        :tone="downCount > 0 ? 'down' : attentionCount > 0 ? 'pending' : ''"
                    />
                    <StatTile
                        :label="$t('allProjectsUnresolvedIssues')"
                        :value="totalUnresolved"
                        :tone="totalUnresolved > 0 ? 'pending' : ''"
                    />
                    <StatTile
                        :label="$t('Servers online')"
                        :value="serversOnlineValue"
                        :tone="serversDownCount > 0 ? 'down' : ''"
                    />
                </div>

                <EmptyState
                    v-if="visibleProjects.length === 0"
                    icon="search"
                    :title="$t('Nothing matches')"
                    :description="$t('allProjectsNoMatchText')"
                >
                    <AppButton variant="secondary" @click="clearFilters">
                        {{ $t("Clear filters") }}
                    </AppButton>
                </EmptyState>

                <div v-else class="ui-all-projects__grid">
                    <article
                        v-for="item in visibleProjects"
                        :key="item.key"
                        class="ui-pcard"
                    >
                        <header class="ui-pcard__head">
                            <div class="ui-pcard__title-wrap">
                                <div class="ui-pcard__kind-row">
                                    <AppBadge variant="neutral">
                                        <font-awesome-icon :icon="kindIcon(item.kind)" aria-hidden="true" />
                                        <span>{{ kindLabel(item.kind) }}</span>
                                    </AppBadge>

                                    <router-link
                                        v-if="item.kind === 'server' && item.secondaryTo"
                                        :to="item.secondaryTo"
                                        class="ui-pcard__server-chip"
                                        :title="item.serverName"
                                    >
                                        <span
                                            class="ui-pcard__dot"
                                            :class="`ui-pcard__dot--${item.serverStatus}`"
                                            aria-hidden="true"
                                        />
                                        <span>{{ item.serverName }}</span>
                                    </router-link>

                                    <span
                                        v-if="item.kind === 'server' && item.serverStale"
                                        class="ui-pcard__stale"
                                    >
                                        {{ item.serverStatus === "down" ? $t("allProjectsServerOffline") : $t("allProjectsServerWaiting") }}
                                    </span>

                                    <span v-else-if="item.kind === 'uptime'" class="ui-pcard__subtag ui-pcard__mono">
                                        {{ item.isGroup ? $t("Group") : item.monitorType }}
                                    </span>

                                    <span v-else-if="item.kind === 'errors' && item.slug" class="ui-pcard__subtag ui-pcard__mono">
                                        {{ item.slug }}
                                    </span>

                                    <span v-else-if="item.kind === 'status-page'" class="ui-pcard__subtag ui-pcard__mono">
                                        /status/{{ item.slug }}
                                    </span>
                                </div>

                                <a
                                    v-if="item.externalHref"
                                    :href="item.externalHref"
                                    class="ui-pcard__name"
                                >
                                    <PlatformIcon v-if="item.kind === 'errors'" :id="item.platform" />
                                    <ProjectIcon
                                        v-else
                                        :url="cardIconUrl(item)"
                                        :name="item.name"
                                        size="md"
                                    />
                                    <span>{{ item.name }}</span>
                                </a>
                                <router-link
                                    v-else
                                    :to="item.primaryTo"
                                    class="ui-pcard__name"
                                >
                                    <PlatformIcon v-if="item.kind === 'errors'" :id="item.platform" />
                                    <ProjectIcon
                                        v-else
                                        :url="cardIconUrl(item)"
                                        :name="item.name"
                                        size="md"
                                    />
                                    <span>{{ item.name }}</span>
                                </router-link>
                            </div>

                            <div class="ui-pcard__head-actions">
                                <AppBadge v-if="item.kind === 'status-page'" :variant="item.published ? 'up' : 'neutral'">
                                    {{ item.published ? $t("Published") : $t("Draft") }}
                                </AppBadge>
                                <AppBadge v-else-if="item.status === 'paused'" variant="neutral">
                                    {{ $t("Paused") }}
                                </AppBadge>
                                <StatusPill v-else :status="item.status" />

                                <AppButton
                                    v-if="item.kind === 'errors' && item.settingsTo"
                                    size="sm"
                                    variant="ghost"
                                    icon-only
                                    :to="item.settingsTo"
                                    :aria-label="$t('Project settings')"
                                    :title="$t('Project settings')"
                                    class="ui-pcard__icon-btn"
                                >
                                    <template #icon><font-awesome-icon icon="cog" aria-hidden="true" /></template>
                                </AppButton>
                                <AppButton
                                    v-if="item.kind === 'uptime' && item.editTo"
                                    size="sm"
                                    variant="ghost"
                                    icon-only
                                    :to="item.editTo"
                                    :aria-label="$t('Edit')"
                                    :title="$t('Edit')"
                                    class="ui-pcard__icon-btn"
                                >
                                    <template #icon><font-awesome-icon icon="edit" aria-hidden="true" /></template>
                                </AppButton>
                                <AppButton
                                    v-if="item.kind === 'status-page' && item.editHref"
                                    tag="a"
                                    :href="item.editHref"
                                    size="sm"
                                    variant="ghost"
                                    icon-only
                                    :aria-label="$t('Edit')"
                                    :title="$t('Edit')"
                                    class="ui-pcard__icon-btn"
                                >
                                    <template #icon><font-awesome-icon icon="edit" aria-hidden="true" /></template>
                                </AppButton>

                                <AppButton
                                    v-if="item.externalHref"
                                    tag="a"
                                    :href="item.externalHref"
                                    size="sm"
                                    variant="secondary"
                                    icon-only
                                    :aria-label="`${$t('Open')} ${item.name}`"
                                    :title="$t('Open')"
                                    class="ui-pcard__open-btn"
                                >
                                    <template #icon>
                                        <font-awesome-icon
                                            class="ui-pcard__open-chevron"
                                            icon="chevron-right"
                                            aria-hidden="true"
                                        />
                                    </template>
                                </AppButton>
                                <AppButton
                                    v-else
                                    size="sm"
                                    variant="secondary"
                                    icon-only
                                    :to="item.primaryTo"
                                    :aria-label="`${primaryActionLabel(item)} ${item.name}`"
                                    :title="primaryActionLabel(item)"
                                    class="ui-pcard__open-btn"
                                >
                                    <template #icon>
                                        <font-awesome-icon
                                            class="ui-pcard__open-chevron"
                                            icon="chevron-right"
                                            aria-hidden="true"
                                        />
                                    </template>
                                </AppButton>
                            </div>
                        </header>

                        <p v-if="item.reason && item.status !== 'up'" class="ui-pcard__reason">
                            {{ item.reason }}
                        </p>
                        <p v-else-if="item.kind === 'status-page' && item.description" class="ui-pcard__reason">
                            {{ item.description }}
                        </p>

                        <!-- Server project metrics -->
                        <template v-if="item.kind === 'server'">
                            <template v-if="item.metricsAvailable">
                                <Sparkline
                                    v-if="item.spark.length > 0"
                                    :points="item.spark"
                                    :height="28"
                                    :tone="serverSparkTone(item)"
                                    :label="$t('CPU in the last 24 hours')"
                                />
                                <dl class="ui-pcard__stats">
                                    <div class="ui-pcard__stat">
                                        <dt>{{ $t("CPU") }}</dt>
                                        <dd class="ui-pcard__mono">{{ formatProjectCpu(item) }}</dd>
                                    </div>
                                    <div class="ui-pcard__stat">
                                        <dt>{{ $t("Memory") }}</dt>
                                        <dd class="ui-pcard__mono">{{ formatBytes(item.mem) }}</dd>
                                    </div>
                                    <div class="ui-pcard__stat">
                                        <dt>{{ $t("Share of host") }}</dt>
                                        <dd class="ui-pcard__mono">{{ formatShare(item) }}</dd>
                                    </div>
                                </dl>
                                <div v-if="item.restarts24h > 0 || item.oom24h > 0" class="ui-pcard__badges">
                                    <AppBadge v-if="item.restarts24h > 0" variant="pending">
                                        <span class="ui-pcard__mono">{{ item.restarts24h }}</span>
                                        <span>{{ $t("Restarts (24h)") }}</span>
                                    </AppBadge>
                                    <AppBadge v-if="item.oom24h > 0" variant="down">
                                        <span class="ui-pcard__mono">{{ item.oom24h }}</span>
                                        <span>{{ $t("OOM (24h)") }}</span>
                                    </AppBadge>
                                </div>
                            </template>
                            <p v-else class="ui-pcard__unavailable">
                                {{ $t("allProjectsMetricsUnavailable") }}
                            </p>
                        </template>

                        <!-- Error tracking project metrics -->
                        <template v-else-if="item.kind === 'errors'">
                            <ErrorSparkline
                                v-if="item.spark.length > 0"
                                :points="item.spark"
                                :label="$t('Events in the last 24 hours')"
                            />
                            <dl class="ui-pcard__stats">
                                <div class="ui-pcard__stat">
                                    <dt>{{ $t("Unresolved") }}</dt>
                                    <dd class="ui-pcard__mono">{{ item.unresolved }}</dd>
                                </div>
                                <div class="ui-pcard__stat">
                                    <dt>{{ $t("Events") }}</dt>
                                    <dd class="ui-pcard__mono">{{ item.events }}</dd>
                                </div>
                                <div class="ui-pcard__stat">
                                    <dt>{{ $t("Last event") }}</dt>
                                    <dd>{{ item.lastSeen ? ago(item.lastSeen) : $t("errorNoEventYet") }}</dd>
                                </div>
                            </dl>
                        </template>

                        <!-- Uptime monitor / group metrics -->
                        <template v-else-if="item.kind === 'uptime'">
                            <dl class="ui-pcard__stats">
                                <div v-if="item.isGroup" class="ui-pcard__stat">
                                    <dt>{{ $t("Monitor List") }}</dt>
                                    <dd class="ui-pcard__mono">{{ item.childUpCount }} / {{ item.childCount }}</dd>
                                </div>
                                <div class="ui-pcard__stat">
                                    <dt>{{ $t("Uptime (24h)") }}</dt>
                                    <dd class="ui-pcard__mono">
                                        {{ item.uptime24h !== null ? formatPercent(item.uptime24h) : "--" }}
                                    </dd>
                                </div>
                                <div v-if="!item.isGroup" class="ui-pcard__stat">
                                    <dt>{{ $t("Avg. Ping") }}</dt>
                                    <dd class="ui-pcard__mono">
                                        {{ item.avgPing !== null ? `${item.avgPing} ms` : "--" }}
                                    </dd>
                                </div>
                            </dl>
                        </template>

                        <!-- Associated links across subsystems -->
                        <div v-if="hasCrossLinks(item)" class="ui-pcard__links">
                            <router-link
                                v-if="item.monitorId"
                                :to="`/dashboard/${item.monitorId}`"
                                class="ui-pcard__link"
                            >
                                <font-awesome-icon icon="heartbeat" aria-hidden="true" />
                                <span>{{ item.monitorName || $t("Uptime monitor") }}</span>
                            </router-link>
                            <router-link
                                v-if="item.errorProjectId"
                                :to="`/errors?project=${item.errorProjectId}`"
                                class="ui-pcard__link"
                            >
                                <font-awesome-icon icon="bug" aria-hidden="true" />
                                <span>{{ item.errorProjectName || $t("Errors") }}</span>
                            </router-link>
                            <router-link
                                v-for="srv in item.linkedServers"
                                :key="`ls-${srv.serverId}-${srv.projectId}`"
                                :to="`/servers/${srv.serverId}/projects/${srv.projectId}`"
                                class="ui-pcard__link"
                            >
                                <ProjectIcon
                                    :url="srv.iconUrl || null"
                                    :name="srv.projectName"
                                    size="sm"
                                />
                                <span>{{ srv.serverName }} / {{ srv.projectName }}</span>
                            </router-link>
                            <router-link
                                v-for="ep in item.linkedErrorProjects || []"
                                :key="`lep-${ep.id}`"
                                :to="`/errors?project=${ep.id}`"
                                class="ui-pcard__link"
                            >
                                <font-awesome-icon icon="bug" aria-hidden="true" />
                                <span>{{ ep.name }}</span>
                            </router-link>
                            <router-link
                                v-if="item.kind === 'errors' && item.setupTo"
                                :to="item.setupTo"
                                class="ui-pcard__link"
                            >
                                <font-awesome-icon icon="file" aria-hidden="true" />
                                <span>{{ $t("Setup guide") }}</span>
                            </router-link>
                        </div>
                    </article>
                </div>
            </template>
        </div>
    </transition>
</template>

<script>
import PlatformIcon from "../components/errors/PlatformIcon.vue";
import ErrorSparkline from "../components/errors/Sparkline.vue";
import ProjectIcon from "../components/servers/ProjectIcon.vue";
import Sparkline from "../components/servers/Sparkline.vue";
import StatusPill from "../components/servers/StatusPill.vue";
import { getResBaseURL } from "../util-frontend";
import { buildAllProjects, filterAllProjects, sortAllProjects } from "../util-projects";
import { formatBytes, formatPercent, serverTone, shareOfHost } from "../util-servers";

const RELOAD_DEBOUNCE_MS = 400;
const SOCKET_TIMEOUT_MS = 8000;

export default {
    name: "AllProjects",
    components: {
        ErrorSparkline,
        PlatformIcon,
        ProjectIcon,
        Sparkline,
        StatusPill,
    },
    data() {
        return {
            fleetLoading: true,
            errorsLoading: true,
            fleetError: "",
            errorsError: "",
            failedServerNames: [],
            fleetServers: [],
            serverDetailsById: new Map(),
            errorProjects: [],
            search: "",
            kindFilter: "all",
            statusFilter: "all",
            serverFilter: "all",
            reloadTimer: null,
        };
    },
    computed: {
        /**
         * True only while both initial remote fetches are still in flight.
         * @returns {boolean} Loading flag
         */
        initialLoading() {
            return (this.fleetLoading && this.errorsLoading) || !this.$root.statusPageListLoaded;
        },

        /**
         * Unified project list and server options built from live product sources.
         * @returns {{projects: Array<object>, servers: Array<object>}} Built aggregate data
         */
        built() {
            return buildAllProjects({
                fleetServers: this.fleetServers,
                serverDetailsById: this.serverDetailsById,
                errorProjects: this.errorProjects,
                monitorList: this.$root.monitorList,
                heartbeatList: this.$root.heartbeatList,
                uptimeList: this.$root.uptimeList,
                avgPingList: this.$root.avgPingList,
                statusPageList: this.$root.statusPageList,
            });
        },

        /**
         * All deduplicated projects across the product.
         * @returns {Array<object>} Unified projects
         */
        allProjects() {
            return this.built.projects;
        },

        /**
         * Filtered and sorted projects matching the active toolbar controls.
         * @returns {Array<object>} Visible projects
         */
        visibleProjects() {
            const filtered = filterAllProjects(this.allProjects, {
                search: this.search,
                kind: this.kindFilter,
                serverId: this.serverFilter,
                status: this.statusFilter,
            });
            return sortAllProjects(filtered);
        },

        /**
         * Options for the source SegmentedControl.
         * @returns {Array<{value: string, label: string}>} Source filter options
         */
        kindOptions() {
            return [
                { value: "all", label: this.$t("All") },
                { value: "server", label: this.$t("Servers") },
                { value: "errors", label: this.$t("Errors") },
                { value: "uptime", label: this.$t("Uptime") },
                { value: "status-page", label: this.$t("Status Pages") },
            ];
        },

        /**
         * Options for the status AppSelect.
         * @returns {Array<{value: string, label: string}>} Status filter options
         */
        statusOptions() {
            return [
                { value: "all", label: this.$t("allProjectsAllStatuses") },
                { value: "down", label: this.$t("Down") },
                { value: "degraded", label: this.$t("Degraded") },
                { value: "up", label: this.$t("Up") },
                { value: "maintenance", label: this.$t("Maintenance") },
                { value: "unknown", label: this.$t("allProjectsInactive") },
            ];
        },

        /**
         * Options for the server AppSelect, keyed strictly by numeric server ID.
         * Duplicate server names are disambiguated with `#id`.
         * @returns {Array<{value: string, label: string}>} Server filter options
         */
        serverOptions() {
            const nameCounts = new Map();
            for (const s of this.built.servers) {
                nameCounts.set(s.name, (nameCounts.get(s.name) || 0) + 1);
            }
            const opts = [ { value: "all", label: this.$t("allProjectsAllServers") } ];
            for (const s of this.built.servers) {
                const label = nameCounts.get(s.name) > 1 ? `${s.name} (#${s.id})` : s.name;
                opts.push({ value: String(s.id), label });
            }
            return opts;
        },

        /**
         * Per-source error banners rendered without hiding healthy sources.
         * @returns {Array<{key: string, message: string}>} Active source error messages
         */
        sourceErrors() {
            const list = [];
            if (this.fleetError) {
                list.push({
                    key: "fleet",
                    message: this.$t("allProjectsFleetFailed", { msg: this.fleetError }),
                });
            }
            if (this.errorsError) {
                list.push({
                    key: "errors",
                    message: this.$t("allProjectsErrorsFailed", { msg: this.errorsError }),
                });
            }
            if (this.failedServerNames.length > 0) {
                list.push({
                    key: "partial-servers",
                    message: this.$t("allProjectsServerMetricsPartial", {
                        servers: this.failedServerNames.join(", "),
                    }),
                });
            }
            return list;
        },

        downCount() {
            return this.allProjects.filter((p) => p.status === "down").length;
        },

        attentionCount() {
            return this.allProjects.filter((p) => p.status === "down" || p.status === "degraded").length;
        },

        totalUnresolved() {
            return this.errorProjects.reduce((sum, ep) => sum + Number(ep.unresolved ?? 0), 0);
        },

        serversDownCount() {
            return this.built.servers.filter((s) => s.status === "down").length;
        },

        serversOnlineValue() {
            const total = this.built.servers.length;
            if (total === 0) {
                return "0 / 0";
            }
            const online = this.built.servers.filter((s) => s.status === "up").length;
            return `${online} / ${total}`;
        },
    },
    mounted() {
        this.$root.emitter.on("serversChanged", this.scheduleReload);
        this.$root.emitter.on("errorsChanged", this.scheduleReload);
        this.loadAll();
    },
    beforeUnmount() {
        this.$root.emitter.off("serversChanged", this.scheduleReload);
        this.$root.emitter.off("errorsChanged", this.scheduleReload);
        clearTimeout(this.reloadTimer);
    },
    methods: {
        formatBytes,
        formatPercent,

        /**
         * Emit a socket request with a timeout so unavailable backends fail cleanly.
         * @param {string} event Socket event name
         * @param {...unknown} args Arguments
         * @returns {Promise<object>} Server reply
         */
        emitRequest(event, ...args) {
            return new Promise((resolve, reject) => {
                const socket = this.$root.getSocket();
                if (!socket) {
                    reject(new Error("Socket unavailable"));
                    return;
                }
                let settled = false;
                const timer = setTimeout(() => {
                    if (!settled) {
                        settled = true;
                        reject(new Error("Request timed out"));
                    }
                }, SOCKET_TIMEOUT_MS);

                socket.emit(event, ...args, (res) => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    clearTimeout(timer);
                    if (res?.ok) {
                        resolve(res);
                    } else {
                        reject(new Error(res?.msg || "Request failed"));
                    }
                });
            });
        },

        /**
         * Load fleet, per-server project details, and error projects independently.
         * @returns {void}
         */
        loadAll() {
            this.loadServers();
            this.loadErrorProjects();
        },

        /**
         * Load fleet servers and fan out getServerProjects for resource details.
         * @returns {Promise<void>}
         */
        async loadServers() {
            this.fleetLoading = true;
            this.fleetError = "";
            this.failedServerNames = [];
            try {
                const fleetRes = await this.emitRequest("getFleet");
                const servers = Array.isArray(fleetRes.servers) ? fleetRes.servers : [];
                this.fleetServers = servers;

                const results = await Promise.allSettled(
                    servers.map((srv) => this.emitRequest("getServerProjects", srv.id))
                );
                const nextMap = new Map();
                const failedNames = [];
                results.forEach((res, idx) => {
                    const srv = servers[idx];
                    if (res.status === "fulfilled") {
                        nextMap.set(srv.id, res.value);
                    } else {
                        failedNames.push(srv.name || `#${srv.id}`);
                    }
                });
                this.serverDetailsById = nextMap;
                this.failedServerNames = failedNames;
            } catch (err) {
                this.fleetError = err.message || "Failed to load servers";
            } finally {
                this.fleetLoading = false;
            }
        },

        /**
         * Load error tracking projects independently.
         * @returns {Promise<void>}
         */
        async loadErrorProjects() {
            this.errorsLoading = true;
            this.errorsError = "";
            try {
                const res = await this.emitRequest("getErrorProjects");
                this.errorProjects = Array.isArray(res.projects) ? res.projects : [];
            } catch (err) {
                this.errorsError = err.message || "Failed to load error projects";
            } finally {
                this.errorsLoading = false;
            }
        },

        /**
         * Debounce live push refreshes when servers or errors change.
         * @returns {void}
         */
        scheduleReload() {
            clearTimeout(this.reloadTimer);
            this.reloadTimer = setTimeout(() => {
                this.loadAll();
            }, RELOAD_DEBOUNCE_MS);
        },

        /**
         * Reset all active search and filter controls.
         * @returns {void}
         */
        clearFilters() {
            this.search = "";
            this.kindFilter = "all";
            this.statusFilter = "all";
            this.serverFilter = "all";
        },

        /**
         * Relative timestamp label matching error and server pages.
         * @param {string|number} time Stored timestamp
         * @returns {string} Relative time text
         */
        ago(time) {
            if (!time) {
                return "";
            }
            if (typeof time === "number") {
                const ms = Math.abs(time) < 1e12 ? time * 1000 : time;
                return this.$root.toDayjs(new Date(ms)).fromNow();
            }
            return this.$root.toDayjs(time).fromNow();
        },

        kindIcon(kind) {
            switch (kind) {
                case "server":
                    return "server";
                case "errors":
                    return "bug";
                case "uptime":
                    return "heartbeat";
                case "status-page":
                    return "stream";
                default:
                    return "folder";
            }
        },

        kindLabel(kind) {
            switch (kind) {
                case "server":
                    return this.$t("Server");
                case "errors":
                    return this.$t("Errors");
                case "uptime":
                    return this.$t("Uptime");
                case "status-page":
                    return this.$t("Status Page");
                default:
                    return "";
            }
        },

        primaryActionLabel(item) {
            if (item.kind === "errors") {
                return this.$t("View issues");
            }
            if (item.kind === "uptime") {
                return this.$t("Open monitor");
            }
            return this.$t("serverOpenProjectLabel");
        },

        serverSparkTone(item) {
            if (item.status === "down") {
                return "down";
            }
            if (item.status === "degraded") {
                return "warn";
            }
            const share = shareOfHost(item.cpu, item.hostCpu);
            const tone = serverTone(share);
            return tone === "ok" ? "neutral" : tone;
        },

        formatProjectCpu(item) {
            const value = item.cpu;
            if (!Number.isFinite(value) || value <= 0) {
                return this.$t("serverCores", { count: "0" });
            }
            const cores = value / 1000;
            const formatted = cores < 1 ? cores.toFixed(2) : cores.toFixed(1);
            if (formatted === "1.0") {
                return this.$t("serverCoresOne", { count: "1" });
            }
            return this.$t("serverCores", { count: formatted });
        },

        formatShare(item) {
            if (!Number.isFinite(item.hostCpu) || item.hostCpu <= 0) {
                return "--";
            }
            return formatPercent(shareOfHost(item.cpu, item.hostCpu));
        },

        hasCrossLinks(item) {
            return Boolean(
                item.monitorId ||
                item.errorProjectId ||
                (item.kind === "errors" && item.setupTo) ||
                (item.linkedServers && item.linkedServers.length > 0) ||
                (item.linkedErrorProjects && item.linkedErrorProjects.length > 0)
            );
        },

        /**
         * Resolve the icon URL passed to ProjectIcon for a unified project card.
         * @param {object} item Unified project entry
         * @returns {string|null} Resolved icon URL or null for fallback badge
         */
        cardIconUrl(item) {
            if (!item) {
                return null;
            }
            if (item.kind === "server") {
                return item.iconUrl || null;
            }
            if (item.kind === "status-page" && item.icon) {
                const raw = String(item.icon).trim();
                if (!raw) {
                    return null;
                }
                if (raw === "/icon.svg" || /^https?:\/\/|^data:/i.test(raw)) {
                    return raw;
                }
                return getResBaseURL() + raw;
            }
            return null;
        },
    },
};
</script>

<style scoped>
.ui-all-projects {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
}

.ui-all-projects :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-all-projects__toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
}

.ui-all-projects__search {
    flex: 1 1 15rem;
    max-width: 22rem;
}

.ui-all-projects__kind {
    flex-shrink: 0;
}

.ui-all-projects__selects {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-left: auto;
}

.ui-all-projects__select {
    min-width: 9.5rem;
}

.ui-all-projects__alerts {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-all-projects__alert {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-3);
    border: 1px solid color-mix(in srgb, var(--color-pending) 40%, transparent);
    border-radius: var(--radius-panel);
    background-color: color-mix(in srgb, var(--color-pending) 8%, var(--surface-raised));
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
}

.ui-all-projects__alert-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
}

.ui-all-projects__tiles {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-3);
}

.ui-all-projects__tiles :deep(.ui-tile__value) {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-all-projects__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(21rem, 1fr));
    gap: var(--space-3);
}

.ui-pcard {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-pcard__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-pcard__head-actions {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    flex-shrink: 0;
}

.ui-pcard__icon-btn,
.ui-pcard__open-btn {
    width: 1.5rem;
    height: 1.5rem;
    padding: 0;
}

.ui-pcard__open-chevron {
    flex-shrink: 0;
    font-size: 0.65rem;
    color: var(--text-tertiary);
    transition: color var(--duration-fast) var(--ease-out), transform var(--duration-fast) var(--ease-out);
}

.ui-pcard__open-btn:hover .ui-pcard__open-chevron,
.ui-pcard__open-btn:focus-visible .ui-pcard__open-chevron {
    color: var(--color-accent-400);
    transform: translateX(1px);
}

.ui-pcard__title-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    min-width: 0;
    flex: 1;
}

.ui-pcard__kind-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}

.ui-pcard__server-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.125rem 0.5rem;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-pill);
    background-color: var(--surface-base);
    font-size: var(--text-size-caption);
    font-weight: 500;
    color: var(--text-secondary);
    text-decoration: none;
    max-width: 100%;
}

.ui-pcard__server-chip:hover {
    color: var(--text-primary);
    border-color: var(--border-default);
}

.ui-pcard__dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background-color: var(--text-tertiary);
    flex-shrink: 0;
}

.ui-pcard__dot--up {
    background-color: var(--color-up);
}

.ui-pcard__dot--down {
    background-color: var(--color-down);
}

.ui-pcard__stale {
    font-size: var(--text-size-caption);
    color: var(--color-pending);
}

.ui-pcard__subtag {
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-pcard__name {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    line-height: 1.3;
    color: var(--text-primary);
    text-decoration: none;
}

.ui-pcard__name span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-pcard__name:hover {
    color: var(--color-accent-400);
}

.ui-pcard__name:focus-visible,
.ui-pcard__server-chip:focus-visible,
.ui-pcard__link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-pcard__reason,
.ui-pcard__unavailable {
    margin: 0;
    font-size: var(--text-size-caption);
    line-height: 1.4;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-pcard__unavailable {
    color: var(--text-tertiary);
    font-style: italic;
}

.ui-pcard__mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-pcard__stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-subtle);
}

.ui-pcard__stat {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
}

.ui-pcard__stat dt {
    font-size: var(--text-size-caption);
    font-weight: 500;
    color: var(--text-tertiary);
}

.ui-pcard__stat dd {
    margin: 0;
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-pcard__badges {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
}

.ui-pcard__links {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-subtle);
}

.ui-pcard__link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    font-size: var(--text-size-caption);
    font-weight: 500;
    color: var(--color-accent-400);
    text-decoration: none;
}

.ui-pcard__link:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
}

@media (max-width: 900px) {
    .ui-all-projects__tiles {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .ui-all-projects__selects {
        margin-left: 0;
        width: 100%;
    }
}

@media (max-width: 640px) {
    .ui-all-projects__toolbar {
        flex-direction: column;
        align-items: stretch;
    }

    .ui-all-projects__search {
        max-width: none;
    }

    .ui-all-projects__kind {
        width: 100%;
        overflow-x: auto;
    }

    .ui-all-projects__select {
        flex: 1 1 0;
    }

    .ui-all-projects__grid {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (prefers-reduced-motion: reduce) {
    .ui-pcard__open-chevron {
        transition: none;
    }

    .ui-pcard__open-btn:hover .ui-pcard__open-chevron,
    .ui-pcard__open-btn:focus-visible .ui-pcard__open-chevron {
        transform: none;
    }
}
</style>
