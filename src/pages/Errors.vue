<template>
    <transition name="slide-fade" appear>
        <div>
            <PageHeader :title="$t('Errors')">
                <template #leading>
                    <StatusDot :state="issues.length > 0 && filter.status === 'unresolved' ? 'down' : 'up'" />
                </template>
                <template #meta>{{ loading ? "" : $t("errorsSummary", { count: issues.length }) }}</template>
                <template #actions>
                    <router-link to="/errors/projects">
                        <AppButton variant="secondary">
                            <template #icon><font-awesome-icon icon="cog" /></template>
                            {{ $t("Projects") }}
                        </AppButton>
                    </router-link>
                </template>
            </PageHeader>

            <div class="ui-errors__toolbar">
                <AppInput
                    v-model="filter.search"
                    type="text"
                    class="ui-errors__search"
                    :placeholder="$t('Search errors')"
                    :aria-label="$t('Search errors')"
                />
                <AppSelect v-model="filter.projectId" :options="projectOptions" :aria-label="$t('Project')" />
                <AppSelect v-model="filter.environment" :options="environmentOptions" :aria-label="$t('Environment')" />
                <AppSelect v-model="filter.hours" :options="timeOptions" :aria-label="$t('Date range')" />
                <SegmentedControl v-model="filter.status" :options="statusOptions" :label="$t('Status')" />
            </div>

            <AppCard>
                <div v-if="loading" class="ui-errors__skeleton">
                    <Skeleton v-for="n in 5" :key="n" height="3rem" />
                </div>

                <EmptyState
                    v-else-if="projects.length === 0"
                    icon="bug"
                    :title="$t('No error projects yet')"
                    :description="$t('noErrorProjectsText')"
                >
                    <router-link to="/errors/projects">
                        <AppButton variant="primary">{{ $t("Add a project") }}</AppButton>
                    </router-link>
                </EmptyState>

                <EmptyState
                    v-else-if="issues.length === 0"
                    icon="check"
                    :title="$t('No errors here')"
                    :description="$t('noErrorsText')"
                />

                <ul v-else class="ui-errors__list">
                    <li v-for="issue in issues" :key="issue.id">
                        <router-link :to="`/errors/${issue.id}`" class="ui-errors__row">
                            <div class="ui-errors__main">
                                <div class="ui-errors__title">{{ issue.title }}</div>
                                <div class="ui-errors__meta">
                                    <AppBadge :variant="levelVariant(issue.level)">{{ issue.level }}</AppBadge>
                                    <AppBadge v-if="issue.regressed" variant="pending">{{ $t("Regressed") }}</AppBadge>
                                    <AppBadge v-else-if="isNew(issue)" variant="accent">{{ $t("New") }}</AppBadge>
                                    <span>{{ issue.projectName }}</span>
                                    <span v-if="issue.environment">{{ issue.environment }}</span>
                                    <span class="ui-errors__culprit">{{ issue.culprit }}</span>
                                </div>
                            </div>
                            <div class="ui-errors__numbers">
                                <span>{{ $t("errorEventCount", { count: issue.count }) }}</span>
                                <span>{{ $t("errorUserCount", { count: issue.users }) }}</span>
                                <span :title="$root.datetime(issue.lastSeen)">{{ ago(issue.lastSeen) }}</span>
                            </div>
                        </router-link>
                    </li>
                </ul>
            </AppCard>
        </div>
    </transition>
</template>

<script>
import errors from "../mixins/errors";

const NEW_FOR_DAYS = 7;
const SEARCH_DELAY_MS = 250;

export default {
    mixins: [errors],
    data() {
        return {
            loading: true,
            projects: [],
            issues: [],
            environments: [],
            filter: {
                status: "unresolved",
                projectId: 0,
                environment: "all",
                hours: 0,
                search: "",
            },
        };
    },
    computed: {
        statusOptions() {
            return [
                { value: "unresolved", label: this.$t("Unresolved") },
                { value: "resolved", label: this.$t("Resolved") },
                { value: "ignored", label: this.$t("Ignored") },
                { value: "all", label: this.$t("All") },
            ];
        },
        projectOptions() {
            return [
                { value: 0, label: this.$t("All projects") },
                ...this.projects.map((project) => ({ value: project.id, label: project.name })),
            ];
        },
        environmentOptions() {
            // An empty value is not allowed in a select option, so "all" stands for no filter
            return [
                { value: "all", label: this.$t("All environments") },
                ...this.environments.map((name) => ({ value: name, label: name })),
            ];
        },
        timeOptions() {
            return [
                { value: 0, label: this.$t("Any time") },
                { value: 24, label: this.$t("Last 24 hours") },
                { value: 168, label: this.$t("Last 7 days") },
                { value: 720, label: this.$t("Last 30 days") },
            ];
        },
    },
    watch: {
        filter: {
            deep: true,
            handler() {
                clearTimeout(this.searchTimer);
                this.searchTimer = setTimeout(this.loadIssues, SEARCH_DELAY_MS);
            },
        },
    },
    mounted() {
        this.$root.emitter.on("errorsChanged", this.loadIssues);
        this.callErrors("getErrorProjects").then((res) => (this.projects = res.projects));
        this.loadIssues();
    },
    beforeUnmount() {
        clearTimeout(this.searchTimer);
        this.$root.emitter.off("errorsChanged", this.loadIssues);
    },
    methods: {
        /**
         * @returns {void}
         */
        loadIssues() {
            // Answers can arrive out of order while typing, only the newest request counts
            const request = (this.request = (this.request ?? 0) + 1);
            const environment = this.filter.environment === "all" ? "" : this.filter.environment;
            this.callErrors("getErrorIssues", { ...this.filter, environment })
                .then((res) => {
                    if (request === this.request) {
                        this.issues = res.issues;
                        this.environments = res.environments;
                    }
                })
                .finally(() => (this.loading = false));
        },
        isNew(issue) {
            return this.$root.toDayjs(issue.firstSeen).isAfter(this.$root.toDayjs().subtract(NEW_FOR_DAYS, "day"));
        },
        ago(time) {
            return this.$root.toDayjs(time).fromNow();
        },
    },
};
</script>

<style scoped>
.ui-errors__toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
}

.ui-errors__search {
    flex: 1 1 14rem;
    max-width: 22rem;
}

.ui-errors__skeleton {
    display: grid;
    gap: var(--space-3);
}

.ui-errors__list {
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-errors__list li + li {
    border-top: 1px solid var(--border-subtle);
}

.ui-errors__row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-3);
    padding: 0.75rem;
    color: var(--text-primary);
    text-decoration: none;
}

.ui-errors__row:hover {
    background-color: var(--surface-hover);
}

.ui-errors__main {
    flex: 1 1 20rem;
    min-width: 0;
}

.ui-errors__title {
    overflow: hidden;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-errors__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-top: 0.25rem;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-errors__culprit {
    overflow-wrap: anywhere;
    font-family: var(--font-mono);
    color: var(--text-tertiary);
}

.ui-errors__numbers {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    font-size: var(--text-size-body-sm);
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
}
</style>
