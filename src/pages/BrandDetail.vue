<template>
    <transition name="slide-fade" appear>
        <div class="ui-brand">
            <template v-if="initialLoading">
                <Skeleton height="3.5rem" />
                <div class="ui-brand__tiles">
                    <Skeleton v-for="n in 4" :key="`tile-${n}`" height="4.75rem" />
                </div>
                <Skeleton height="16rem" />
            </template>

            <EmptyState
                v-else-if="!brand"
                icon="folder"
                :title="$t('brandNotFoundTitle')"
                :description="$t('brandNotFoundText')"
            >
                <AppButton variant="primary" to="/projects">
                    {{ $t("Back to projects") }}
                </AppButton>
            </EmptyState>

            <template v-else>
                <PageHeader :title="displayName">
                    <template #breadcrumb>
                        <router-link to="/projects">{{ $t("Projects") }}</router-link>
                        <span aria-hidden="true">/</span>
                        <span>{{ displayName }}</span>
                    </template>
                    <template #leading>
                        <ProjectIcon :url="brand.iconUrl" :name="displayName" size="lg" />
                    </template>
                    <template #meta>
                        <span class="ui-brand__meta">{{ metaLine }}</span>
                    </template>
                    <template #actions>
                        <StatusPill :status="brand.status" />
                    </template>
                </PageHeader>

                <div v-if="sourceErrors.length > 0" class="ui-brand__alerts" role="alert">
                    <div v-for="errItem in sourceErrors" :key="errItem.key" class="ui-brand__alert">
                        <span class="ui-brand__alert-text">
                            <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                            <span>{{ errItem.message }}</span>
                        </span>
                        <AppButton size="sm" variant="secondary" @click="loadAll()">
                            {{ $t("Try again") }}
                        </AppButton>
                    </div>
                </div>

                <div class="ui-brand__tiles">
                    <StatTile :label="$t('Services')" :value="services.length" />
                    <StatTile
                        :label="$t('Needs attention')"
                        :value="brand.attentionCount"
                        :tone="brand.downCount > 0 ? 'down' : brand.attentionCount > 0 ? 'pending' : ''"
                    />
                    <StatTile
                        :label="$t('allProjectsUnresolvedIssues')"
                        :value="brand.unresolved"
                        :tone="brand.unresolved > 0 ? 'pending' : ''"
                    />
                    <StatTile :label="$t('brandServerUse')" :value="serverUseValue" />
                </div>

                <AppTabs :model-value="tab" :tabs="tabs" @update:model-value="setTab">
                    <TabsContent value="overview" class="ui-brand__panel">
                        <div class="ui-brand__table" role="table" :aria-label="$t('Services')">
                            <div class="ui-brand__row ui-brand__row--head" role="row">
                                <span role="columnheader">{{ $t("Service") }}</span>
                                <span role="columnheader">{{ $t("Status") }}</span>
                                <span role="columnheader">{{ $t("Uptime") }}</span>
                                <span role="columnheader">{{ $t("Errors") }}</span>
                                <span role="columnheader">{{ $t("Server") }}</span>
                                <span role="columnheader" class="ui-brand__sr">{{ $t("Actions") }}</span>
                            </div>

                            <div
                                v-for="row in services"
                                :key="row.key"
                                class="ui-brand__row"
                                role="row"
                            >
                                <span role="cell" class="ui-brand__cell ui-brand__cell--name">
                                    <router-link :to="rowLink(row)" class="ui-brand__link">{{ row.name }}</router-link>
                                    <span v-if="rowReason(row)" class="ui-brand__reason">{{ rowReason(row) }}</span>
                                </span>

                                <span role="cell" class="ui-brand__cell">
                                    <StatusPill :status="row.status" />
                                </span>

                                <span role="cell" class="ui-brand__cell ui-brand__mono">
                                    <router-link v-if="row.uptime && row.uptime.uptime24h !== null" :to="row.uptime.primaryTo">
                                        {{ formatUptime(row.uptime.uptime24h) }}
                                    </router-link>
                                    <span v-else class="ui-brand__none">{{ $t("None") }}</span>
                                </span>

                                <span role="cell" class="ui-brand__cell ui-brand__mono">
                                    <router-link
                                        v-if="row.errors"
                                        :to="row.errors.primaryTo"
                                        :class="{ 'ui-brand__warn': row.errors.unresolved > 0 }"
                                    >
                                        {{ $t("brandFactIssues", row.errors.unresolved) }}
                                    </router-link>
                                    <span v-else class="ui-brand__none">{{ $t("None") }}</span>
                                </span>

                                <span role="cell" class="ui-brand__cell ui-brand__mono">
                                    <router-link v-if="row.server" :to="row.server.primaryTo">
                                        {{ serverUseLabel(row.server) }}
                                    </router-link>
                                    <span v-else class="ui-brand__none">{{ $t("None") }}</span>
                                </span>

                                <span role="cell" class="ui-brand__cell ui-brand__cell--actions">
                                    <AppDropdownMenu v-if="$root.isAdmin" align="end">
                                        <template #trigger>
                                            <span>
                                                <AppButton
                                                    size="sm"
                                                    variant="ghost"
                                                    icon-only
                                                    :aria-label="`${$t('brandMoveService')}: ${row.name}`"
                                                    :title="$t('brandMoveService')"
                                                >
                                                    <template #icon>
                                                        <font-awesome-icon icon="ellipsis-h" aria-hidden="true" />
                                                    </template>
                                                </AppButton>
                                            </span>
                                        </template>
                                        <AppMenuItem
                                            v-for="other in otherBrands"
                                            :key="other.id"
                                            icon="folder"
                                            @select="moveRow(row, other.name)"
                                        >
                                            {{ $t("brandMoveTo", { name: other.name }) }}
                                        </AppMenuItem>
                                        <AppMenuItem icon="plus" @select="openNewBrand(row)">
                                            {{ $t("brandMoveToNew") }}
                                        </AppMenuItem>
                                        <AppMenuItem icon="times" @select="moveRow(row, '')">
                                            {{ $t("brandMoveToNone") }}
                                        </AppMenuItem>
                                        <AppMenuItem
                                            v-if="rowIsAssigned(row)"
                                            icon="undo"
                                            @select="resetRow(row)"
                                        >
                                            {{ $t("brandMoveReset") }}
                                        </AppMenuItem>
                                    </AppDropdownMenu>
                                </span>
                            </div>
                        </div>
                    </TabsContent>

                    <TabsContent v-if="canReport" value="report" class="ui-brand__panel">
                        <BrandReportSettings
                            :key="brand.id"
                            :brand="brand.name"
                            :monitor-ids="itemsOfKind('uptime').filter((it) => !it.isGroup).map((it) => it.id)"
                            :error-project-ids="itemsOfKind('errors').map((it) => it.id)"
                        />
                    </TabsContent>

                    <TabsContent
                        v-for="group in kindTabs"
                        :key="group.value"
                        :value="group.value"
                        class="ui-brand__panel"
                    >
                        <EmptyState
                            v-if="itemsOfKind(group.kind).length === 0"
                            :icon="group.icon"
                            :title="group.emptyTitle"
                            :description="group.emptyText"
                        />
                        <ul v-else class="ui-brand__list">
                            <li v-for="it in itemsOfKind(group.kind)" :key="it.key" class="ui-brand__list-item">
                                <span class="ui-brand__list-main">
                                    <a v-if="it.externalHref" :href="it.externalHref" class="ui-brand__link">{{ it.name }}</a>
                                    <router-link v-else :to="it.primaryTo" class="ui-brand__link">{{ it.name }}</router-link>
                                    <span class="ui-brand__reason">{{ itemDetail(it) }}</span>
                                </span>
                                <StatusPill :status="it.status" />
                            </li>
                        </ul>
                    </TabsContent>
                </AppTabs>

                <AppDialog :model-value="newBrandOpen" size="sm" @update:model-value="onNewBrandToggle">
                    <template #title>{{ $t("brandNewTitle") }}</template>
                    <template #description>{{ $t("brandNewText") }}</template>
                    <AppInput
                        v-model="newBrandName"
                        :placeholder="$t('brandNamePlaceholder')"
                        :aria-label="$t('brandNamePlaceholder')"
                        maxlength="60"
                        @keydown.enter.prevent="confirmNewBrand"
                    />
                    <template #footer>
                        <AppButton variant="secondary" @click="onNewBrandToggle(false)">
                            {{ $t("Cancel") }}
                        </AppButton>
                        <AppButton variant="primary" :disabled="!newBrandName.trim()" @click="confirmNewBrand">
                            {{ $t("brandCreate") }}
                        </AppButton>
                    </template>
                </AppDialog>
            </template>
        </div>
    </transition>
</template>

<script>
import { TabsContent } from "reka-ui";
import BrandReportSettings from "../components/BrandReportSettings.vue";
import ProjectIcon from "../components/servers/ProjectIcon.vue";
import StatusPill from "../components/servers/StatusPill.vue";
import projectsSource from "../mixins/projects-source";
import { UNGROUPED_ID, buildServices } from "../util-brands";
import { formatBytes, formatPercent, shareOfHost } from "../util-servers";

const TAB_VALUES = [ "overview", "monitors", "errors", "servers", "status-pages", "report" ];

export default {
    name: "BrandDetail",
    components: {
        BrandReportSettings,
        ProjectIcon,
        StatusPill,
        TabsContent,
    },
    mixins: [ projectsSource ],
    data() {
        return {
            newBrandOpen: false,
            newBrandName: "",
            newBrandRow: null,
        };
    },
    computed: {
        /**
         * The brand this route points at.
         * @returns {object|null} Brand or the ungrouped bucket, null when it does not exist
         */
        brand() {
            const id = String(this.$route.params.brandId || "");
            if (id === UNGROUPED_ID) {
                return this.brandResult.ungrouped;
            }
            return this.brandResult.brands.find((b) => b.id === id) || null;
        },

        displayName() {
            return this.brand.id === UNGROUPED_ID ? this.$t("Ungrouped") : this.brand.name;
        },

        /**
         * One row per service in the brand, worst first.
         * @returns {Array<object>} Service rows
         */
        services() {
            return this.brand ? buildServices(this.brand) : [];
        },

        /**
         * Every brand except the current one, for the move menu.
         * @returns {Array<object>} Brands
         */
        otherBrands() {
            return this.brandResult.brands.filter((b) => b.id !== this.brand?.id);
        },

        metaLine() {
            const parts = [];
            const counts = this.brand.counts;
            if (counts.uptime > 0) {
                parts.push(this.$t("brandFactMonitors", counts.uptime));
            }
            if (counts.errors > 0) {
                parts.push(this.$t("brandFactErrorProjects", counts.errors));
            }
            if (this.brand.serverNames.length > 0) {
                parts.push(this.brand.serverNames.join(", "));
            }
            if (counts.statusPage > 0) {
                parts.push(this.$t("brandFactStatusPages", counts.statusPage));
            }
            return parts.join(", ");
        },

        /**
         * Memory this brand uses across servers.
         * @returns {string} Text such as "1.5 GB", or "--" when no server reports it
         */
        serverUseValue() {
            const servers = this.brand.items.filter((it) => it.kind === "server" && it.metricsAvailable);
            if (servers.length === 0) {
                return "--";
            }
            return formatBytes(servers.reduce((sum, it) => sum + (Number.isFinite(it.mem) ? it.mem : 0), 0));
        },

        tab() {
            const wanted = String(this.$route.query.tab || "");
            return TAB_VALUES.includes(wanted) ? wanted : "overview";
        },

        canReport() {
            return Boolean(this.brand) && this.brand.id !== UNGROUPED_ID;
        },

        tabs() {
            const counts = this.brand?.counts || {};
            return [
                { value: "overview", label: this.$t("Overview"), icon: "folder-open" },
                { value: "monitors", label: `${this.$t("Monitor List")} ${counts.uptime || 0}`, icon: "heartbeat" },
                { value: "errors", label: `${this.$t("Errors")} ${counts.errors || 0}`, icon: "bug" },
                { value: "servers", label: `${this.$t("Servers")} ${counts.server || 0}`, icon: "server" },
                { value: "status-pages", label: `${this.$t("Status Pages")} ${counts.statusPage || 0}`, icon: "stream" },
                ...(this.canReport ? [{ value: "report", label: this.$t("Client report"), icon: "file" }] : []),
            ];
        },

        kindTabs() {
            return [
                {
                    value: "monitors",
                    kind: "uptime",
                    icon: "heartbeat",
                    emptyTitle: this.$t("brandNoMonitorsTitle"),
                    emptyText: this.$t("brandNoMonitorsText"),
                },
                {
                    value: "errors",
                    kind: "errors",
                    icon: "bug",
                    emptyTitle: this.$t("brandNoErrorsTitle"),
                    emptyText: this.$t("brandNoErrorsText"),
                },
                {
                    value: "servers",
                    kind: "server",
                    icon: "server",
                    emptyTitle: this.$t("brandNoServersTitle"),
                    emptyText: this.$t("brandNoServersText"),
                },
                {
                    value: "status-pages",
                    kind: "status-page",
                    icon: "stream",
                    emptyTitle: this.$t("brandNoPagesTitle"),
                    emptyText: this.$t("brandNoPagesText"),
                },
            ];
        },
    },
    methods: {
        /**
         * Keep the active tab in the URL so a reload or shared link opens the same tab.
         * @param {string} value Tab value
         * @returns {void}
         */
        setTab(value) {
            if (value === this.tab) {
                return;
            }
            this.$router.replace({ query: { ...this.$route.query, tab: value } });
        },

        itemsOfKind(kind) {
            return this.brand.items.filter((it) => it.kind === kind);
        },

        /**
         * Where clicking a service name goes: its monitor, then server project, then errors.
         * @param {object} row Service row
         * @returns {string} Route path
         */
        rowLink(row) {
            return (row.uptime || row.server || row.errors || row.items[0]).primaryTo || "/projects";
        },

        rowReason(row) {
            const bad = row.items.find((it) => it.reason && (it.status === "down" || it.status === "degraded"));
            return bad ? bad.reason : "";
        },

        formatUptime(value) {
            return Number.isFinite(value) ? formatPercent(value) : "--";
        },

        /**
         * Server column text: share of the host CPU and the server name.
         * @param {object} item Server project item
         * @returns {string} Label
         */
        serverUseLabel(item) {
            if (!item.metricsAvailable || !Number.isFinite(item.hostCpu) || item.hostCpu <= 0) {
                return item.serverName;
            }
            return `${formatPercent(shareOfHost(item.cpu, item.hostCpu))} ${item.serverName}`;
        },

        itemDetail(item) {
            if (item.kind === "server") {
                return this.serverUseLabel(item);
            }
            if (item.kind === "errors") {
                return `${this.$t("brandFactIssues", item.unresolved)}${item.platform ? `, ${item.platform}` : ""}`;
            }
            if (item.kind === "uptime") {
                return item.isGroup ? this.$t("Group") : item.monitorType;
            }
            return `/status/${item.slug}`;
        },

        rowIsAssigned(row) {
            return row.items.some((it) => Object.prototype.hasOwnProperty.call(this.brandConfig.assignments, it.key));
        },

        /**
         * Move every item of a service row to a brand, or out of all brands with "".
         * @param {object} row Service row
         * @param {string} brandName Target brand name
         * @returns {Promise<void>}
         */
        async moveRow(row, brandName) {
            const assignments = { ...this.brandConfig.assignments };
            for (const it of row.items) {
                assignments[it.key] = brandName;
            }
            await this.saveBrandConfig({ ...this.brandConfig, assignments });
        },

        async resetRow(row) {
            const assignments = { ...this.brandConfig.assignments };
            for (const it of row.items) {
                delete assignments[it.key];
            }
            await this.saveBrandConfig({ ...this.brandConfig, assignments });
        },

        openNewBrand(row) {
            this.newBrandRow = row;
            this.newBrandName = "";
            this.newBrandOpen = true;
        },

        onNewBrandToggle(open) {
            this.newBrandOpen = open;
            if (!open) {
                this.newBrandRow = null;
            }
        },

        async confirmNewBrand() {
            const name = this.newBrandName.trim();
            if (!name || !this.newBrandRow) {
                return;
            }
            const row = this.newBrandRow;
            this.onNewBrandToggle(false);
            await this.moveRow(row, name);
        },
    },
};
</script>

<style scoped>
.ui-brand {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
}

.ui-brand :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-brand__meta {
    color: var(--text-secondary);
}

.ui-brand__alerts {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-brand__alert {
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

.ui-brand__alert-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
}

.ui-brand__tiles {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-3);
}

.ui-brand__tiles :deep(.ui-tile__value) {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-brand__panel {
    padding-top: var(--space-3);
}

.ui-brand__table,
.ui-brand__list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    overflow: hidden;
}

.ui-brand__row {
    display: grid;
    grid-template-columns: minmax(10rem, 2fr) 7.5rem 5.5rem 6.5rem minmax(7rem, 1.2fr) 2.5rem;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
}

.ui-brand__row + .ui-brand__row,
.ui-brand__list-item + .ui-brand__list-item {
    border-top: 1px solid var(--border-subtle);
}

.ui-brand__row--head {
    padding-block: var(--space-2);
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
    background-color: color-mix(in srgb, var(--text-primary) 3%, var(--surface-raised));
}

.ui-brand__cell {
    min-width: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-brand__cell--name {
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.ui-brand__cell--actions {
    display: flex;
    justify-content: flex-end;
}

.ui-brand__cell a:not(.ui-brand__link) {
    color: var(--text-primary);
    text-decoration: none;
}

.ui-brand__cell a:not(.ui-brand__link):hover {
    color: var(--color-accent-400);
}

.ui-brand__link {
    overflow: hidden;
    font-weight: 600;
    color: var(--text-primary);
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-brand__link:hover {
    color: var(--color-accent-400);
}

.ui-brand__reason {
    overflow: hidden;
    font-size: var(--text-size-caption);
    font-weight: 400;
    color: var(--color-down);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-brand__list-main .ui-brand__reason {
    color: var(--text-tertiary);
}

.ui-brand__mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-brand__none {
    color: var(--text-tertiary);
}

.ui-brand__warn {
    color: var(--color-pending) !important;
}

.ui-brand__sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
}

.ui-brand__list-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
}

.ui-brand__list-main {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

@media (max-width: 900px) {
    .ui-brand__tiles {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .ui-brand__row {
        grid-template-columns: minmax(0, 1fr) auto;
    }

    .ui-brand__row--head {
        display: none;
    }

    .ui-brand__row .ui-brand__cell:nth-child(n + 3):not(.ui-brand__cell--actions) {
        display: none;
    }
}
</style>
