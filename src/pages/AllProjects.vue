<template>
    <transition name="slide-fade" appear>
        <div class="ui-brands">
            <PageHeader :title="$t('Projects')" :subtitle="$t('brandsSubtitle')">
                <template #actions>
                    <AppDropdownMenu v-if="$root.isAdmin" align="end">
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

            <div class="ui-brands__toolbar">
                <AppInput
                    v-model="search"
                    type="search"
                    class="ui-brands__search"
                    :placeholder="$t('brandsSearchPlaceholder')"
                    :aria-label="$t('brandsSearchPlaceholder')"
                >
                    <template #prefix>
                        <font-awesome-icon icon="search" aria-hidden="true" />
                    </template>
                </AppInput>

                <SegmentedControl
                    v-model="statusFilter"
                    :label="$t('Filter by status')"
                    :options="statusOptions"
                />
            </div>

            <div v-if="sourceErrors.length > 0" class="ui-brands__alerts" role="alert">
                <div v-for="errItem in sourceErrors" :key="errItem.key" class="ui-brands__alert">
                    <span class="ui-brands__alert-text">
                        <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                        <span>{{ errItem.message }}</span>
                    </span>
                    <AppButton size="sm" variant="secondary" @click="loadAll()">
                        {{ $t("Try again") }}
                    </AppButton>
                </div>
            </div>

            <template v-if="initialLoading">
                <div class="ui-brands__tiles">
                    <Skeleton v-for="n in 3" :key="`tile-${n}`" height="4.75rem" />
                </div>
                <div class="ui-brands__list">
                    <Skeleton v-for="n in 5" :key="`row-${n}`" height="4.5rem" />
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
                <div class="ui-brands__tiles">
                    <StatTile :label="$t('Brands')" :value="brandResult.brands.length" />
                    <StatTile
                        :label="$t('Needs attention')"
                        :value="attentionBrands"
                        :tone="downBrands > 0 ? 'down' : attentionBrands > 0 ? 'pending' : ''"
                    />
                    <StatTile
                        :label="$t('allProjectsUnresolvedIssues')"
                        :value="totalUnresolved"
                        :tone="totalUnresolved > 0 ? 'pending' : ''"
                    />
                </div>

                <EmptyState
                    v-if="visibleRows.length === 0"
                    icon="search"
                    :title="$t('Nothing matches')"
                    :description="$t('brandsNoMatchText')"
                >
                    <AppButton variant="secondary" @click="clearFilters">
                        {{ $t("Clear filters") }}
                    </AppButton>
                </EmptyState>

                <ul v-else class="ui-brands__list">
                    <li v-for="brand in visibleRows" :key="brand.id" class="ui-brands__item">
                        <router-link
                            :to="`/projects/brand/${brand.id}`"
                            class="ui-brand-row"
                            :class="{ 'ui-brand-row--muted': brand.id === ungroupedId }"
                        >
                            <span class="ui-brand-row__identity">
                                <ProjectIcon :url="brand.iconUrl" :name="brand.name" size="md" />
                                <span class="ui-brand-row__text">
                                    <span class="ui-brand-row__name">
                                        {{ brand.id === ungroupedId ? $t("Ungrouped") : brand.name }}
                                    </span>
                                    <span class="ui-brand-row__sub">{{ serviceCountLabel(brand) }}</span>
                                </span>
                            </span>

                            <span class="ui-brand-row__facts">
                                <span v-if="brand.counts.uptime > 0" class="ui-brand-row__fact">
                                    <font-awesome-icon icon="heartbeat" aria-hidden="true" />
                                    {{ $t("brandFactMonitors", brand.counts.uptime) }}
                                </span>
                                <span
                                    v-if="brand.counts.errors > 0"
                                    class="ui-brand-row__fact"
                                    :class="{ 'ui-brand-row__fact--warn': brand.unresolved > 0 }"
                                >
                                    <font-awesome-icon icon="bug" aria-hidden="true" />
                                    {{ $t("brandFactIssues", brand.unresolved) }}
                                </span>
                                <span v-if="brand.serverNames.length > 0" class="ui-brand-row__fact">
                                    <font-awesome-icon icon="server" aria-hidden="true" />
                                    {{ brand.serverNames.join(", ") }}
                                </span>
                                <span v-if="brand.counts.statusPage > 0" class="ui-brand-row__fact">
                                    <font-awesome-icon icon="stream" aria-hidden="true" />
                                    {{ $t("brandFactStatusPages", brand.counts.statusPage) }}
                                </span>
                            </span>

                            <span class="ui-brand-row__state">
                                <span v-if="brand.attentionCount > 0" class="ui-brand-row__problem">
                                    {{ problemLabel(brand) }}
                                </span>
                                <StatusPill :status="brand.status" />
                                <font-awesome-icon
                                    class="ui-brand-row__chevron"
                                    icon="chevron-right"
                                    aria-hidden="true"
                                />
                            </span>
                        </router-link>
                    </li>
                </ul>
            </template>
        </div>
    </transition>
</template>

<script>
import ProjectIcon from "../components/servers/ProjectIcon.vue";
import StatusPill from "../components/servers/StatusPill.vue";
import projectsSource from "../mixins/projects-source";
import { UNGROUPED_ID } from "../util-brands";

const PROBLEM_NAME_LIMIT = 2;

export default {
    name: "AllProjects",
    components: {
        ProjectIcon,
        StatusPill,
    },
    mixins: [ projectsSource ],
    data() {
        return {
            search: "",
            statusFilter: "all",
            ungroupedId: UNGROUPED_ID,
        };
    },
    computed: {
        /**
         * Options for the status SegmentedControl.
         * @returns {Array<{value: string, label: string}>} Filter options
         */
        statusOptions() {
            return [
                { value: "all", label: this.$t("All") },
                { value: "attention", label: this.$t("Needs attention") },
            ];
        },

        /**
         * Brands then the ungrouped bucket, filtered by search and status.
         * @returns {Array<object>} Rows to show
         */
        visibleRows() {
            const { brands, ungrouped } = this.brandResult;
            const rows = ungrouped ? [ ...brands, ungrouped ] : brands;
            const needle = this.search.trim().toLowerCase();
            return rows.filter((brand) => {
                if (this.statusFilter === "attention" && brand.attentionCount === 0) {
                    return false;
                }
                if (!needle) {
                    return true;
                }
                return (
                    brand.name.toLowerCase().includes(needle) ||
                    brand.items.some((it) => String(it.name || "").toLowerCase().includes(needle))
                );
            });
        },

        attentionBrands() {
            return this.brandResult.brands.filter((b) => b.attentionCount > 0).length;
        },

        downBrands() {
            return this.brandResult.brands.filter((b) => b.downCount > 0).length;
        },

        totalUnresolved() {
            return this.errorProjects.reduce((sum, ep) => sum + Number(ep.unresolved ?? 0), 0);
        },
    },
    methods: {
        /**
         * Reset the search and status filter.
         * @returns {void}
         */
        clearFilters() {
            this.search = "";
            this.statusFilter = "all";
        },

        /**
         * "5 services" style label for a brand row.
         * @param {object} brand Brand
         * @returns {string} Label
         */
        serviceCountLabel(brand) {
            return this.$t("brandServices", brand.items.length);
        },

        /**
         * Short line naming what is wrong inside a brand.
         * @param {object} brand Brand
         * @returns {string} Text such as "Platform, Console and 2 more"
         */
        problemLabel(brand) {
            const names = brand.items
                .filter((it) => it.status === "down" || it.status === "degraded")
                .map((it) => it.name);
            const shown = [ ...new Set(names) ].slice(0, PROBLEM_NAME_LIMIT).join(", ");
            const rest = names.length - PROBLEM_NAME_LIMIT;
            return rest > 0 ? this.$t("brandProblemMore", { names: shown, count: rest }) : shown;
        },
    },
};
</script>

<style scoped>
.ui-brands {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
}

.ui-brands :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-brands__toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
}

.ui-brands__search {
    flex: 1 1 15rem;
    max-width: 22rem;
}

.ui-brands__alerts {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-brands__alert {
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

.ui-brands__alert-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
}

.ui-brands__tiles {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-3);
}

.ui-brands__tiles :deep(.ui-tile__value) {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

/* One bordered list, rows split by hairlines: a brand row is a destination, not a card */
.ui-brands__list {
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

.ui-brands__item + .ui-brands__item {
    border-top: 1px solid var(--border-subtle);
}

.ui-brand-row {
    display: grid;
    grid-template-columns: minmax(11rem, 1fr) minmax(0, 1.5fr) 20rem;
    align-items: center;
    gap: var(--space-3) var(--space-4);
    padding: var(--space-3) var(--space-4);
    color: inherit;
    text-decoration: none;
    transition: background-color var(--duration-fast) var(--ease-out);
}

.ui-brand-row:hover,
.ui-brand-row:focus-visible {
    background-color: color-mix(in srgb, var(--color-accent-500) 5%, var(--surface-raised));
}

.ui-brand-row:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: -2px;
}

.ui-brand-row--muted .ui-brand-row__name {
    color: var(--text-secondary);
}

.ui-brand-row__identity {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
}

.ui-brand-row__text {
    display: flex;
    flex-direction: column;
    min-width: 0;
}

.ui-brand-row__name {
    overflow: hidden;
    font-weight: 600;
    color: var(--text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-brand-row__sub {
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-brand-row__facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    min-width: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-brand-row__fact {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
}

.ui-brand-row__fact :deep(svg) {
    color: var(--text-tertiary);
}

.ui-brand-row__fact--warn {
    color: var(--color-pending);
}

.ui-brand-row__fact--warn :deep(svg) {
    color: inherit;
}

.ui-brand-row__state {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-3);
    min-width: 0;
}

.ui-brand-row__problem {
    max-width: 14rem;
    overflow: hidden;
    font-size: var(--text-size-caption);
    color: var(--color-down);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-brand-row__chevron {
    color: var(--text-tertiary);
    font-size: var(--text-size-caption);
}

@media (max-width: 900px) {
    .ui-brand-row {
        grid-template-columns: minmax(0, 1fr) auto;
    }

    .ui-brand-row__facts {
        grid-column: 1 / -1;
        grid-row: 2;
    }
}

@media (max-width: 640px) {
    .ui-brands__tiles {
        grid-template-columns: 1fr;
    }

    .ui-brand-row__problem {
        display: none;
    }
}

@media (prefers-reduced-motion: reduce) {
    .ui-brand-row {
        transition: none;
    }
}
</style>
