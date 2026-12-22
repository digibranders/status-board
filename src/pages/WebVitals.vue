<template>
    <transition name="slide-fade" appear>
        <div class="ui-vitals">
            <PageHeader :title="$t('Page speed')">
                <template #breadcrumb>
                    <router-link to="/errors">{{ $t("Errors") }}</router-link>
                    <span>/</span>
                    <span>{{ $t("Page speed") }}</span>
                </template>
                <template #actions>
                    <AppSelect
                        v-if="projects?.length > 0"
                        v-model="projectId"
                        :options="projects.map(({ id, name }) => ({ value: id, label: name }))"
                        :aria-label="$t('Project')"
                    />
                    <SegmentedControl v-model="days" :options="ranges" :label="$t('Time range')" />
                </template>
            </PageHeader>

            <p v-if="error" class="ui-vitals__error" role="alert">
                {{ error }}
                <AppButton size="sm" variant="secondary" @click="load">{{ $t("Try again") }}</AppButton>
            </p>
            <EmptyState
                v-else-if="projects?.length === 0"
                icon="tachometer-alt"
                :title="$t('No error projects yet')"
                :description="$t('vitalsNoProject')"
            />
            <Skeleton v-else-if="!data" height="14rem" />
            <template v-else>
                <EmptyState
                    v-if="data.pages.length === 0"
                    icon="tachometer-alt"
                    :title="$t('vitalsEmpty')"
                    :description="$t('vitalsEmptyText')"
                />
                <template v-else>
                    <div class="ui-vitals__tiles">
                        <StatTile v-for="metric in metrics" :key="metric" :label="$t(`vital-${metric}`)">
                            {{ show(metric, data.total[metric]) }}
                            <template #hint>
                                <VitalRating :rating="data.total[metric]?.rating" />
                                {{ $t(`vitalHelp-${metric}`) }}
                            </template>
                        </StatTile>
                    </div>
                    <p id="vitals-pages" class="ui-vitals__help">{{ $t("vitalsTable") }}</p>
                    <div class="ui-vitals__table">
                        <table aria-describedby="vitals-pages">
                            <thead>
                                <tr>
                                    <th scope="col">{{ $t("Page") }}</th>
                                    <th scope="col" class="ui-vitals__num">{{ $t("Visits") }}</th>
                                    <th v-for="metric in metrics" :key="metric" scope="col">
                                        {{ metric.toUpperCase() }}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="page in data.pages.slice(0, shown)" :key="page.path">
                                    <td class="ui-vitals__path">{{ page.path }}</td>
                                    <td class="ui-vitals__num">{{ page.visits }}</td>
                                    <td v-for="metric in metrics" :key="metric">
                                        <span class="ui-vitals__value">{{ show(metric, page[metric]) }}</span>
                                        <VitalRating :rating="page[metric]?.rating" />
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                    <AppButton v-if="data.pages.length > shown" size="sm" variant="secondary" @click="shown += 25">
                        {{ $t("Show more") }}
                    </AppButton>
                    <details v-if="data.daily.length > 1">
                        <summary>{{ $t("vitalsDaily") }}</summary>
                        <div class="ui-vitals__table">
                            <table>
                                <thead>
                                    <tr>
                                        <th scope="col">{{ $t("Date") }}</th>
                                        <th v-for="metric in metrics" :key="metric" scope="col">
                                            {{ metric.toUpperCase() }}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr v-for="day in data.daily.toReversed()" :key="day.ts">
                                        <td>{{ new Date(day.ts * 1000).toISOString().slice(0, 10) }}</td>
                                        <td v-for="metric in metrics" :key="metric">
                                            <span class="ui-vitals__value">{{ show(metric, day[metric]) }}</span>
                                            <VitalRating :rating="day[metric]?.rating" />
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </details>
                </template>

                <details v-if="snippet" :open="data.pages.length === 0">
                    <summary>{{ $t("vitalsSetup") }}</summary>
                    <p>{{ $t("vitalsSetupHelp") }}</p>
                    <CodeBlock :code="snippet" title="HTML" />
                </details>
            </template>
        </div>
    </transition>
</template>

<script>
import CodeBlock from "../components/errors/CodeBlock.vue";
import VitalRating from "../components/errors/VitalRating.vue";
import errors from "../mixins/errors";

export default {
    components: { CodeBlock, VitalRating },
    mixins: [errors],
    data() {
        return {
            projects: null,
            projectId: null,
            days: 7,
            data: null,
            error: "",
            shown: 25,
        };
    },
    computed: {
        ranges() {
            return [1, 7, 30, 90].map((days) => ({ value: days, label: days === 1 ? "24h" : `${days}d` }));
        },
        snippet() {
            const project = this.projects?.find(({ id }) => id === this.projectId);
            if (!project) {
                return "";
            }
            const src = `${this.errorBaseUrl.origin}/web-vitals.js`;
            return (
                `<script src="${src}" data-project="${project.id}" data-key="${project.publicKey}" defer></` + "script>"
            );
        },
    },
    watch: {
        projectId() {
            this.data = null;
            this.load();
        },
        days() {
            this.load();
        },
    },
    created() {
        this.metrics = ["lcp", "inp", "cls"];
    },
    mounted() {
        this.load();
    },
    methods: {
        async load() {
            this.error = "";
            this.shown = 25;
            const { projectId, days } = this;
            try {
                if (!this.projects) {
                    this.projects = (await this.callErrors("getErrorProjects")).projects;
                    // The watcher loads the numbers
                    this.projectId = this.projects[0]?.id ?? null;
                    return;
                }
                const res = await this.callErrors("getWebVitals", projectId, days);
                // Something else may have been picked meanwhile
                if (projectId === this.projectId && days === this.days) {
                    this.data = res;
                }
            } catch (e) {
                this.error = e.message;
            }
        },
        show(metric, summary) {
            if (!summary) {
                return this.$t("No data");
            }
            if (metric === "cls") {
                return summary.p75.toFixed(2);
            }
            return metric === "lcp" ? `${(summary.p75 / 1000).toFixed(1)} s` : `${Math.round(summary.p75)} ms`;
        },
    },
};
</script>

<style scoped>
.ui-vitals__tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: var(--space-3);
    margin-bottom: var(--space-4);
}

.ui-vitals__table {
    margin-bottom: var(--space-3);
    overflow-x: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-vitals__table table {
    width: 100%;
    font-size: var(--text-size-body-sm);
    font-variant-numeric: tabular-nums;
}

.ui-vitals__table th,
.ui-vitals__table td {
    padding: var(--space-2) var(--space-3);
    text-align: left;
    white-space: nowrap;
}

.ui-vitals__table th {
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-vitals__table tbody tr {
    border-top: 1px solid var(--border-subtle);
}

.ui-vitals__table .ui-vitals__num {
    text-align: right;
}

.ui-vitals__table .ui-vitals__path {
    min-width: 12rem;
    white-space: normal;
    overflow-wrap: anywhere;
}

.ui-vitals__value {
    margin-right: var(--space-2);
}

.ui-vitals summary {
    padding: var(--space-2) 0;
    color: var(--text-secondary);
    cursor: pointer;
}

.ui-vitals__help {
    margin: 0 0 var(--space-2);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-vitals details p {
    max-width: 65ch;
    color: var(--text-secondary);
}

.ui-vitals__error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}
</style>
