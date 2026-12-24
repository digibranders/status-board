<template>
    <transition name="slide-fade" appear>
        <div class="ui-servers">
            <PageHeader :title="$t('Servers')" :subtitle="$t('serversSubtitle')">
                <template #actions>
                    <AppButton variant="primary" to="/servers/new">
                        <template #icon><font-awesome-icon icon="plus" /></template>
                        {{ $t("Add server") }}
                    </AppButton>
                </template>
            </PageHeader>

            <template v-if="loading">
                <Skeleton class="ui-servers__skeleton-strip" height="2.75rem" />
                <div class="ui-servers__tiles">
                    <Skeleton v-for="n in 3" :key="`tile-${n}`" height="5.75rem" />
                </div>
                <div class="ui-servers__grid">
                    <Skeleton v-for="n in 3" :key="`card-${n}`" height="15rem" />
                </div>
            </template>

            <div v-else-if="error" class="ui-servers__error" role="alert">
                <span class="ui-servers__error-text">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    {{ error }}
                </span>
                <AppButton size="sm" variant="secondary" @click="load()">
                    {{ $t("Try again") }}
                </AppButton>
            </div>

            <EmptyState
                v-else-if="fleet.servers.length === 0"
                icon="server"
                :title="$t('No servers yet')"
                :description="$t('noServersText')"
            >
                <AppButton variant="primary" to="/servers/new">
                    <template #icon><font-awesome-icon icon="plus" /></template>
                    {{ $t("Add server") }}
                </AppButton>
            </EmptyState>

            <template v-else>
                <div class="ui-servers__toolbar">
                    <AppInput
                        v-model="search"
                        type="search"
                        class="ui-servers__search"
                        :placeholder="$t('Search servers and projects')"
                        :aria-label="$t('Search servers and projects')"
                    >
                        <template #prefix>
                            <font-awesome-icon icon="search" aria-hidden="true" />
                        </template>
                    </AppInput>
                    <SegmentedControl
                        v-model="statusFilter"
                        class="ui-servers__filter"
                        :label="$t('Filter by status')"
                        :options="statusOptions"
                    />
                </div>

                <section
                    v-if="attentionItems.length === 0"
                    class="ui-servers__calm"
                    :aria-label="$t('Needs attention')"
                >
                    <font-awesome-icon icon="check-circle" class="ui-servers__calm-icon" aria-hidden="true" />
                    <span>{{ $t("Everything is running") }}</span>
                </section>

                <section
                    v-else
                    class="ui-servers__attention"
                    :aria-label="$t('Needs attention')"
                >
                    <ul class="ui-servers__attention-list">
                        <li
                            v-for="item in visibleAttention"
                            :key="attentionKey(item)"
                            class="ui-servers__attention-row"
                        >
                            <StatusPill :status="item.severity" />
                            <i18n-t
                                v-if="item.type === 'project'"
                                tag="span"
                                keypath="serverProjectOn"
                                class="ui-servers__attention-name"
                            >
                                <template #project>
                                    <router-link
                                        :to="attentionLink(item)"
                                        class="ui-servers__attention-name-link ui-servers__attention-project"
                                    >
                                        <ProjectIcon
                                            :url="item.iconUrl || null"
                                            :name="item.projectName"
                                            size="sm"
                                        />
                                        <span class="ui-servers__attention-project-name">{{ item.projectName }}</span>
                                    </router-link>
                                </template>
                                <template #server>
                                    <router-link
                                        :to="attentionServerLink(item)"
                                        class="ui-servers__attention-server-link"
                                        :aria-label="$t('serverOpenServerAria', { name: item.serverName })"
                                    >{{ item.serverName }}</router-link>
                                </template>
                            </i18n-t>
                            <router-link
                                v-else
                                :to="attentionServerLink(item)"
                                class="ui-servers__attention-name ui-servers__attention-name-link"
                            >{{ item.serverName }}</router-link>
                            <span v-if="item.reason" class="ui-servers__attention-reason">{{ item.reason }}</span>
                            <router-link
                                :to="attentionLink(item)"
                                class="ui-servers__attention-link"
                                :aria-label="attentionViewLabel(item)"
                            >
                                {{ $t("View") }}
                                <font-awesome-icon icon="chevron-right" aria-hidden="true" />
                            </router-link>
                        </li>
                    </ul>
                    <div v-if="attentionOverflow > 0" class="ui-servers__attention-more">
                        <AppButton
                            size="sm"
                            variant="ghost"
                            @click="showAllAttention = !showAllAttention"
                        >
                            {{ showAllAttention ? $t("Show less") : $t("serverShowMore", { count: attentionOverflow }) }}
                        </AppButton>
                    </div>
                </section>

                <div class="ui-servers__tiles">
                    <StatTile
                        :label="$t('Servers online')"
                        :value="onlineValue"
                        :tone="onlineTone"
                    />
                    <StatTile
                        :label="$t('Projects down')"
                        :value="fleet.totals.projectsDown"
                        :tone="fleet.totals.projectsDown > 0 ? 'down' : ''"
                    />
                    <StatTile
                        v-if="fleet.totals.hottest"
                        :label="$t('Hottest project')"
                        :hint="hottestHint"
                        class="ui-servers__tile-hottest"
                    >
                        <router-link :to="hottestLink" class="ui-servers__tile-link">
                            <ProjectIcon
                                :url="hottestIconUrl"
                                :name="fleet.totals.hottest.projectName"
                                size="md"
                            />
                            <span class="ui-servers__tile-link-text">{{ fleet.totals.hottest.projectName }}</span>
                        </router-link>
                    </StatTile>
                    <StatTile
                        v-else
                        :label="$t('Hottest project')"
                        :value="fleet.totals.quiet ? $t('All quiet') : $t('None yet')"
                        :hint="fleet.totals.quiet ? $t('serversQuietHint') : ''"
                        class="ui-servers__tile-hottest"
                    />
                    <!-- Phase 2: Pending security StatTile is hidden until posture checks land. -->
                </div>

                <EmptyState
                    v-if="filteredServers.length === 0"
                    icon="search"
                    :title="$t('Nothing matches')"
                    :description="$t('noServersMatchText')"
                >
                    <AppButton variant="secondary" @click="clearFilters">
                        {{ $t("Clear filters") }}
                    </AppButton>
                </EmptyState>

                <div v-else class="ui-servers__grid">
                    <ServerCard
                        v-for="server in filteredServers"
                        :key="server.id"
                        :server="server"
                    />
                </div>
            </template>
        </div>
    </transition>
</template>

<script>
import ProjectIcon from "../components/servers/ProjectIcon.vue";
import ServerCard from "../components/servers/ServerCard.vue";
import StatusPill from "../components/servers/StatusPill.vue";
import servers from "../mixins/servers";
import { fleetAttention, formatPercent } from "../util-servers";

const ATTENTION_CAP = 6;
const RELOAD_DEBOUNCE_MS = 500;

const STATUS_RANK = {
    down: 0,
    degraded: 1,
    up: 2,
    maintenance: 3,
    unknown: 4,
};

export default {
    name: "Servers",
    components: { ProjectIcon, ServerCard, StatusPill },
    mixins: [ servers ],
    data() {
        return {
            loading: true,
            loadedOnce: false,
            error: "",
            fleet: {
                servers: [],
                totals: {
                    online: 0,
                    total: 0,
                    projectsDown: 0,
                    hottest: null,
                    quiet: false,
                },
            },
            search: "",
            statusFilter: "all",
            showAllAttention: false,
            reloadTimer: null,
        };
    },
    computed: {
        /**
         * Ordered attention items derived from the current fleet snapshot.
         * @returns {Array<object>} Attention items list
         */
        attentionItems() {
            return fleetAttention(this.fleet);
        },

        /**
         * Attention rows visible before clicking "Show N more".
         * @returns {Array<object>} Visible attention items
         */
        visibleAttention() {
            return this.showAllAttention ? this.attentionItems : this.attentionItems.slice(0, ATTENTION_CAP);
        },

        /**
         * Number of attention items hidden beyond the cap.
         * @returns {number} Hidden row count
         */
        attentionOverflow() {
            return Math.max(0, this.attentionItems.length - ATTENTION_CAP);
        },

        /**
         * Formatted online ratio string (for example "3 of 4").
         * @returns {string} Online summary value
         */
        onlineValue() {
            return this.$t("serversOnlineValue", {
                online: this.fleet.totals.online,
                total: this.fleet.totals.total,
            });
        },

        /**
         * StatTile tone for online servers.
         * @returns {"up"|"down"} Tile tone
         */
        onlineTone() {
            return this.fleet.totals.online < this.fleet.totals.total ? "down" : "up";
        },

        /**
         * Route path to the hottest project page.
         * @returns {string} Project detail URL
         */
        hottestLink() {
            const h = this.fleet.totals.hottest;
            return h ? `/servers/${h.serverId}/projects/${h.projectId}` : "/servers";
        },

        /**
         * Icon URL for the hottest project tile, falling back to fleet.servers lookup.
         * @returns {string|null} Icon URL or null
         */
        hottestIconUrl() {
            const h = this.fleet.totals.hottest;
            if (!h) {
                return null;
            }
            if (h.iconUrl) {
                return h.iconUrl;
            }
            const srv = this.fleet.servers.find((s) => s && s.id === h.serverId);
            const proj = srv?.projects?.find((p) => p && p.id === h.projectId);
            return proj?.iconUrl || null;
        },

        /**
         * Hint text under the hottest project tile.
         * @returns {string} Localized hint line
         */
        hottestHint() {
            const h = this.fleet.totals.hottest;
            if (!h) {
                return "";
            }
            return this.$t("serversHottestHint", {
                cpu: formatPercent(h.cpuPercent),
                server: h.serverName,
            });
        },

        /**
         * Status filter options for the segmented control.
         * @returns {Array<{value: string, label: string}>} Filter options
         */
        statusOptions() {
            return [
                { value: "all", label: this.$t("All") },
                { value: "down", label: this.$t("Down") },
                { value: "degraded", label: this.$t("Degraded") },
                { value: "up", label: this.$t("Up") },
            ];
        },

        /**
         * Servers filtered by status and search text, sorted by severity then name.
         * @returns {Array<object>} Filtered and sorted servers
         */
        filteredServers() {
            const needle = this.search.trim().toLowerCase();
            const list = this.fleet.servers.filter((server) => {
                if (this.statusFilter !== "all" && server.status !== this.statusFilter) {
                    return false;
                }
                if (!needle) {
                    return true;
                }
                if (String(server.name || "").toLowerCase().includes(needle)) {
                    return true;
                }
                const projects = Array.isArray(server.projects) ? server.projects : [];
                return projects.some((project) => String(project.name || "").toLowerCase().includes(needle));
            });

            return list.slice().sort((a, b) => {
                const rankA = STATUS_RANK[a.status] ?? STATUS_RANK.unknown;
                const rankB = STATUS_RANK[b.status] ?? STATUS_RANK.unknown;
                if (rankA !== rankB) {
                    return rankA - rankB;
                }
                return String(a.name || "").localeCompare(String(b.name || ""));
            });
        },
    },
    mounted() {
        this.$root.emitter.on("serversChanged", this.scheduleLoad);
        this.load();
    },
    beforeUnmount() {
        this.$root.emitter.off("serversChanged", this.scheduleLoad);
        if (this.reloadTimer) {
            clearTimeout(this.reloadTimer);
            this.reloadTimer = null;
        }
    },
    methods: {
        /**
         * Fetch fleet data from the server and update the sidebar down badge.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep existing content visible while refreshing
         * @returns {Promise<void>} Resolves when the request settles
         */
        load({ silent = false } = {}) {
            if (!silent) {
                this.loading = true;
                this.error = "";
            }
            return this.callServersQuiet("getFleet", { kind: "servers" })
                .then((res) => {
                    const list = Array.isArray(res.servers) ? res.servers : [];
                    const totals = res.totals || {};
                    this.fleet = {
                        servers: list,
                        totals: {
                            online: Number.isFinite(totals.online) ? totals.online : 0,
                            total: Number.isFinite(totals.total) ? totals.total : list.length,
                            projectsDown: Number.isFinite(totals.projectsDown) ? totals.projectsDown : 0,
                            hottest: totals.hottest || null,
                            quiet: totals.quiet === true,
                        },
                    };
                    this.error = "";
                    this.loadedOnce = true;
                    this.updateDownCount(list);
                })
                .catch((err) => {
                    if (!silent || !this.loadedOnce) {
                        this.error = err?.message || this.$t("Failed to load servers");
                    }
                })
                .finally(() => {
                    this.loading = false;
                });
        },

        /**
         * Debounce background fleet reloads after a serversChanged push event.
         * @returns {void}
         */
        scheduleLoad() {
            if (this.reloadTimer) {
                clearTimeout(this.reloadTimer);
            }
            this.reloadTimer = setTimeout(() => {
                this.reloadTimer = null;
                this.load({ silent: true });
            }, RELOAD_DEBOUNCE_MS);
        },

        /**
         * Sync the global down counter shown on the sidebar Servers link.
         * Counts servers with status down plus projects with status down.
         * @param {Array<object>} list Servers from getFleet
         * @returns {void}
         */
        updateDownCount(list) {
            let count = 0;
            for (const server of list) {
                if (server.status === "down") {
                    count++;
                }
                const projects = Array.isArray(server.projects) ? server.projects : [];
                for (const project of projects) {
                    if (project.status === "down") {
                        count++;
                    }
                }
            }
            this.$root.serversDown = count;
        },

        /**
         * Build a unique v-for key for an attention item.
         * @param {object} item Attention entry
         * @returns {string} Stable key
         */
        attentionKey(item) {
            return item.type === "project"
                ? `p-${item.serverId}-${item.projectId}`
                : `s-${item.serverId}`;
        },

        /**
         * Format the primary plain-text label for an attention row.
         * @param {object} item Attention entry
         * @returns {string} Display text
         */
        attentionName(item) {
            if (item.type === "project") {
                return this.$t("serverProjectOn", {
                    project: item.projectName,
                    server: item.serverName,
                });
            }
            return item.serverName;
        },

        /**
         * Route path target for an attention row link.
         * @param {object} item Attention entry
         * @returns {string} Destination route
         */
        attentionLink(item) {
            return item.type === "project"
                ? `/servers/${item.serverId}/projects/${item.projectId}`
                : `/servers/${item.serverId}`;
        },

        /**
         * Route path target for the server referenced in an attention row.
         * @param {object} item Attention entry
         * @returns {string} Server detail route
         */
        attentionServerLink(item) {
            return `/servers/${item.serverId}`;
        },

        /**
         * Accessible label for an attention row's View link.
         * @param {object} item Attention entry
         * @returns {string} Localized aria-label string
         */
        attentionViewLabel(item) {
            return this.$t("serverAttentionViewAria", {
                name: this.attentionName(item),
            });
        },

        /**
         * Reset search text and status filter to show all servers.
         * @returns {void}
         */
        clearFilters() {
            this.search = "";
            this.statusFilter = "all";
        },
    },
};
</script>

<style scoped>
.ui-servers {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
}

.ui-servers :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-servers :deep(.ui-page-header__row) {
    gap: var(--space-2) var(--space-4);
}

.ui-servers__skeleton-strip {
    width: 100%;
}

.ui-servers__error {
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

.ui-servers__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-servers__calm {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-servers__calm-icon {
    color: var(--color-up);
    flex-shrink: 0;
}

.ui-servers__attention {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    overflow: hidden;
}

.ui-servers__attention-list {
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-servers__attention-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-size-body-sm);
    transition: background-color var(--duration-fast) var(--ease-out);
}

.ui-servers__attention-row:hover {
    background-color: var(--surface-hover);
}

.ui-servers__attention-row:last-child {
    border-bottom: 0;
}

.ui-servers__attention-name {
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-servers__attention-name-link,
.ui-servers__attention-server-link {
    color: var(--text-primary);
    text-decoration: none;
    overflow-wrap: anywhere;
}

.ui-servers__attention-name-link {
    font-weight: 600;
}

.ui-servers__attention-server-link {
    font-weight: 500;
}

.ui-servers__attention-project {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    vertical-align: middle;
}

.ui-servers__attention-name-link:hover,
.ui-servers__attention-server-link:hover {
    color: var(--color-accent-400);
    text-decoration: underline;
    text-underline-offset: 2px;
}

.ui-servers__attention-project:hover {
    text-decoration: none;
}

.ui-servers__attention-project:hover .ui-servers__attention-project-name {
    text-decoration: underline;
    text-underline-offset: 2px;
}

.ui-servers__attention-reason {
    flex: 1 1 12rem;
    min-width: 0;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-servers__attention-link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    margin-left: auto;
    font-weight: 500;
    color: var(--color-accent-400);
    text-decoration: none;
    white-space: nowrap;
}

.ui-servers__attention-link:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
}

.ui-servers__attention-name-link:focus-visible,
.ui-servers__attention-server-link:focus-visible,
.ui-servers__attention-link:focus-visible,
.ui-servers__tile-link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-servers__attention-more {
    display: flex;
    justify-content: flex-start;
    padding: var(--space-2) var(--space-3);
    border-top: 1px solid var(--border-subtle);
}

.ui-servers__tiles {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-3);
}

.ui-servers__tiles :deep(.ui-tile__value) {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-servers__tile-link {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    max-width: 100%;
    font-family: var(--font-sans);
    color: var(--text-primary);
    text-decoration: none;
}

.ui-servers__tile-link-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-servers__tile-link:hover {
    color: var(--color-accent-400);
}

.ui-servers__toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-servers__search {
    flex: 1 1 16rem;
    max-width: 24rem;
}

.ui-servers__filter {
    flex-shrink: 0;
}

.ui-servers__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(20rem, 1fr));
    gap: var(--space-3);
}

@media (max-width: 640px) {
    .ui-servers__calm,
    .ui-servers__attention {
        order: 0;
    }

    .ui-servers__tiles {
        order: 1;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--space-3);
    }

    .ui-servers__tile-hottest {
        grid-column: 1 / -1;
    }

    .ui-servers__toolbar {
        order: 2;
        flex-direction: column;
        align-items: stretch;
    }

    .ui-servers__grid,
    .ui-servers :deep(.ui-empty) {
        order: 3;
    }

    .ui-servers__search {
        flex: 1 1 auto;
        max-width: none;
    }

    .ui-servers__filter {
        width: 100%;
        justify-content: space-between;
    }

    .ui-servers__filter :deep(.ui-seg__item) {
        flex: 1 1 0;
        text-align: center;
        padding-inline: var(--space-2);
    }

    .ui-servers__grid {
        grid-template-columns: minmax(0, 1fr);
    }

    .ui-servers__attention-reason {
        flex-basis: 100%;
    }

    .ui-servers__attention-link {
        margin-left: 0;
    }
}

@media (prefers-reduced-motion: reduce) {
    .ui-servers__attention-row {
        transition: none;
    }
}
</style>
