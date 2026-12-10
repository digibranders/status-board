<template>
    <transition name="slide-fade" appear>
        <div>
            <PageHeader :title="$t('Issues')">
                <template #meta>{{ loading ? "" : $t("errorsSummary", { count: issues.length }) }}</template>
                <template #actions>
                    <router-link to="/errors/projects">
                        <AppButton variant="secondary">{{ $t("Projects") }}</AppButton>
                    </router-link>
                    <router-link to="/errors/projects/new">
                        <AppButton variant="primary">
                            <template #icon><font-awesome-icon icon="plus" /></template>
                            {{ $t("Create project") }}
                        </AppButton>
                    </router-link>
                </template>
            </PageHeader>

            <div class="ui-errors__toolbar">
                <AppSelect v-model="filter.projectId" :options="projectOptions" :aria-label="$t('Project')" />
                <AppSelect v-model="filter.environment" :options="environmentOptions" :aria-label="$t('Environment')" />
                <AppSelect v-model="filter.hours" :options="timeOptions" :aria-label="$t('Date range')" />
                <AppInput
                    v-model="filter.search"
                    type="text"
                    class="ui-errors__search"
                    :placeholder="$t('Search errors')"
                    :aria-label="$t('Search errors')"
                />
                <AppSelect v-model="filter.sort" :options="sortOptions" :aria-label="$t('Sort by')" />
            </div>

            <div class="ui-errors__toolbar">
                <SegmentedControl v-model="filter.status" :options="statusOptions" :label="$t('Status')" />
                <div v-if="selected.length > 0" class="ui-errors__bulk" role="toolbar">
                    <span>{{ $t("errorSelected", { count: selected.length }) }}</span>
                    <AppButton size="sm" variant="primary" @click="bulk('resolved')">{{ $t("Resolve") }}</AppButton>
                    <AppButton size="sm" variant="secondary" @click="bulk('ignored')">{{ $t("Ignore") }}</AppButton>
                    <AppButton size="sm" variant="secondary" @click="bulk('unresolved')">{{ $t("Reopen") }}</AppButton>
                    <AppButton size="sm" variant="danger" @click="$refs.confirmDelete.show()">
                        {{ $t("Delete") }}
                    </AppButton>
                </div>
            </div>

            <div class="ui-errors__panel">
                <div v-if="loading" class="ui-errors__skeleton">
                    <Skeleton v-for="n in 6" :key="n" height="3.5rem" />
                </div>

                <EmptyState
                    v-else-if="projects.length === 0"
                    icon="bug"
                    :title="$t('No error projects yet')"
                    :description="$t('noErrorProjectsText')"
                >
                    <router-link to="/errors/projects/new">
                        <AppButton variant="primary">{{ $t("Create project") }}</AppButton>
                    </router-link>
                </EmptyState>

                <EmptyState
                    v-else-if="issues.length === 0"
                    icon="check"
                    :title="$t('No errors here')"
                    :description="$t('noErrorsText')"
                />

                <table v-else class="ui-errors__table">
                    <thead>
                        <tr>
                            <th class="ui-errors__check">
                                <AppCheckbox
                                    :model-value="selected.length === issues.length"
                                    :aria-label="$t('Select all')"
                                    @update:model-value="selectAll"
                                />
                            </th>
                            <th>{{ $t("Issue") }}</th>
                            <th class="ui-errors__trend">
                                <span>{{ $t("Trend") }}</span>
                                <button
                                    v-for="span in ['24h', '14d']"
                                    :key="span"
                                    type="button"
                                    :class="{ 'ui-errors__span--on': filter.trend === span }"
                                    @click="filter.trend = span"
                                >
                                    {{ span }}
                                </button>
                            </th>
                            <th class="ui-errors__num">{{ $t("Events") }}</th>
                            <th class="ui-errors__num">{{ $t("Users") }}</th>
                            <th class="ui-errors__when">{{ $t("Last seen") }}</th>
                            <th class="ui-errors__when">{{ $t("Age") }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="issue in issues"
                            :key="issue.id"
                            :class="{ 'ui-errors__picked': selected.includes(issue.id) }"
                        >
                            <td class="ui-errors__check">
                                <AppCheckbox
                                    :model-value="selected.includes(issue.id)"
                                    :aria-label="issue.title"
                                    @update:model-value="select(issue.id, $event)"
                                />
                            </td>
                            <td class="ui-errors__issue">
                                <router-link :to="`/errors/${issue.id}`">
                                    <span
                                        class="ui-errors__level"
                                        :class="`ui-errors__level--${levelVariant(issue.level)}`"
                                        :title="issue.level"
                                    />
                                    <span class="ui-errors__type">{{ issue.type }}</span>
                                    <span class="ui-errors__value">{{ issue.value }}</span>
                                </router-link>
                                <div class="ui-errors__meta">
                                    <PlatformIcon :id="issue.projectPlatform" />
                                    <span>{{ issue.projectName }}</span>
                                    <AppBadge v-if="!issue.handled" variant="down">{{ $t("Unhandled") }}</AppBadge>
                                    <AppBadge v-if="issue.regressed" variant="pending">{{ $t("Regressed") }}</AppBadge>
                                    <AppBadge v-else-if="isNew(issue)" variant="accent">{{ $t("New") }}</AppBadge>
                                    <span v-if="issue.environment">{{ issue.environment }}</span>
                                    <span class="ui-errors__culprit">{{ issue.culprit }}</span>
                                </div>
                            </td>
                            <td class="ui-errors__trend">
                                <Sparkline
                                    :points="issue.trend"
                                    :label="$t('errorTrendLabel', { span: filter.trend })"
                                />
                            </td>
                            <td class="ui-errors__num">{{ issue.count }}</td>
                            <td class="ui-errors__num">{{ issue.users }}</td>
                            <td class="ui-errors__when" :title="$root.datetime(issue.lastSeen)">
                                {{ ago(issue.lastSeen) }}
                            </td>
                            <td class="ui-errors__when" :title="$root.datetime(issue.firstSeen)">
                                {{ age(issue.firstSeen) }}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <Confirm
                ref="confirmDelete"
                btn-style="btn-danger"
                :yes-text="$t('Yes')"
                :no-text="$t('No')"
                @yes="bulk('delete')"
            >
                {{ $t("deleteErrorIssueMsg") }}
            </Confirm>
        </div>
    </transition>
</template>

<script>
import Confirm from "../components/Confirm.vue";
import PlatformIcon from "../components/errors/PlatformIcon.vue";
import Sparkline from "../components/errors/Sparkline.vue";
import errors from "../mixins/errors";

const NEW_FOR_DAYS = 7;
const SEARCH_DELAY_MS = 250;

export default {
    components: { Confirm, PlatformIcon, Sparkline },
    mixins: [errors],
    data() {
        return {
            loading: true,
            projects: [],
            issues: [],
            environments: [],
            selected: [],
            filter: {
                status: "unresolved",
                projectId: Number(this.$route.query.project) || 0,
                environment: "all",
                hours: 0,
                sort: "lastSeen",
                trend: "24h",
                search: "",
            },
        };
    },
    computed: {
        statusOptions() {
            return ["unresolved", "resolved", "ignored", "all"].map((value) => ({
                value,
                label: this.$t(value === "all" ? "All" : value.charAt(0).toUpperCase() + value.slice(1)),
            }));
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
        sortOptions() {
            return [
                { value: "lastSeen", label: this.$t("Last seen") },
                { value: "firstSeen", label: this.$t("First seen") },
                { value: "events", label: this.$t("Most events") },
                { value: "users", label: this.$t("Most users") },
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
        loadIssues() {
            // Answers can arrive out of order while typing, only the newest request counts
            const request = (this.request = (this.request ?? 0) + 1);
            const environment = this.filter.environment === "all" ? "" : this.filter.environment;
            this.callErrors("getErrorIssues", { ...this.filter, environment })
                .then((res) => {
                    if (request === this.request) {
                        this.issues = res.issues;
                        this.environments = res.environments;
                        // An issue that left the list must not stay selected and be acted on unseen
                        this.selected = this.selected.filter((id) => res.issues.some((issue) => issue.id === id));
                    }
                })
                .finally(() => (this.loading = false));
        },
        select(id, on) {
            this.selected = on ? [...this.selected, id] : this.selected.filter((existing) => existing !== id);
        },
        selectAll(checked) {
            this.selected = checked ? this.issues.map((issue) => issue.id) : [];
        },
        bulk(action) {
            this.callErrors("updateErrorIssues", this.selected, action).then(() => {
                this.selected = [];
                this.loadIssues();
            });
        },
        isNew(issue) {
            return this.$root.toDayjs(issue.firstSeen).isAfter(this.$root.toDayjs().subtract(NEW_FOR_DAYS, "day"));
        },
        age(time) {
            return this.$root.toDayjs(time).fromNow(true);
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
    margin-bottom: var(--space-3);
}

.ui-errors__search {
    flex: 1 1 14rem;
}

.ui-errors__bulk {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-left: auto;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-errors__panel {
    overflow-x: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-errors__skeleton {
    display: grid;
    gap: var(--space-3);
    padding: 1rem;
}

.ui-errors__table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    font-size: var(--text-size-body-sm);
}

.ui-errors__table th {
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid var(--border-default);
    font-size: var(--text-size-caption);
    font-weight: 600;
    text-align: left;
    color: var(--text-tertiary);
}

.ui-errors__table td {
    padding: 0.625rem 0.75rem;
    border-bottom: 1px solid var(--border-subtle);
    vertical-align: middle;
}

.ui-errors__table tbody tr:last-child td {
    border-bottom: 0;
}

.ui-errors__table tbody tr:hover,
.ui-errors__picked {
    background-color: var(--surface-hover);
}

.ui-errors__table .ui-errors__check {
    width: 2.5rem;
}

.ui-errors__table .ui-errors__trend {
    width: 11rem;
}

.ui-errors__trend button {
    margin-left: 0.5rem;
    padding: 0;
    border: 0;
    background: none;
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
    cursor: pointer;
}

.ui-errors__trend button.ui-errors__span--on {
    color: var(--text-primary);
    font-weight: 600;
}

.ui-errors__table .ui-errors__num {
    width: 5rem;
    text-align: right;
    font-variant-numeric: tabular-nums;
}

.ui-errors__table .ui-errors__when {
    width: 8rem;
    text-align: right;
    white-space: nowrap;
    color: var(--text-secondary);
}

.ui-errors__issue :deep(a) {
    display: block;
    overflow: hidden;
    color: var(--text-primary);
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-errors__level {
    display: inline-block;
    width: 0.1875rem;
    height: 0.875rem;
    margin-right: 0.5rem;
    vertical-align: text-bottom;
    border-radius: 2px;
    background-color: var(--text-tertiary);
}

.ui-errors__level--down {
    background-color: var(--color-down);
}

.ui-errors__level--pending {
    background-color: var(--color-pending);
}

.ui-errors__type {
    margin-right: 0.75ch;
    font-weight: 600;
}

.ui-errors__value {
    color: var(--text-secondary);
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

.ui-errors__meta :deep(.ui-platform) {
    width: 1.25rem;
    height: 1.25rem;
    font-size: 0.5625rem;
}

.ui-errors__culprit {
    overflow-wrap: anywhere;
    font-family: var(--font-mono);
    color: var(--text-tertiary);
}

@media (max-width: 900px) {
    .ui-errors__table .ui-errors__trend,
    .ui-errors__table .ui-errors__when,
    .ui-errors__table .ui-errors__num + .ui-errors__num {
        display: none;
    }
}
</style>
