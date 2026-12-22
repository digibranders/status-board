<template>
    <transition name="slide-fade" appear>
        <div>
            <PageHeader :title="$t('Releases')">
                <template #breadcrumb>
                    <router-link to="/errors">{{ $t("Errors") }}</router-link>
                    <span>/</span>
                    <span>{{ $t("Releases") }}</span>
                </template>
                <template #actions>
                    <AppSelect v-model="projectId" :options="projectOptions" :aria-label="$t('Project')" />
                </template>
            </PageHeader>

            <Skeleton v-if="loading" height="14rem" />
            <EmptyState
                v-else-if="releases.length === 0"
                icon="info-circle"
                :title="$t('No releases yet')"
                :description="$t('noReleasesText')"
            />
            <div v-else class="ui-releases">
                <table>
                    <thead>
                        <tr>
                            <th>{{ $t("Version") }}</th>
                            <th>{{ $t("Project") }}</th>
                            <th>{{ $t("Deployed") }}</th>
                            <th class="ui-releases__num">{{ $t("New issues") }}</th>
                            <th class="ui-releases__num">{{ $t("Open issues") }}</th>
                            <th>{{ $t("Commit") }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="release in releases" :key="release.id">
                            <td class="ui-releases__version" :title="release.version">{{ short(release.version) }}</td>
                            <td>{{ release.projectName }}</td>
                            <td :title="$root.datetime(release.deployedAt ?? release.firstSeen)">
                                {{ ago(release.deployedAt ?? release.firstSeen) }}
                            </td>
                            <td class="ui-releases__num">
                                <router-link
                                    v-if="release.newIssues > 0"
                                    :to="{
                                        path: '/errors',
                                        query: {
                                            status: 'all',
                                            projectId: release.projectId,
                                            release: release.version,
                                        },
                                    }"
                                >
                                    {{ release.newIssues }}
                                </router-link>
                                <template v-else>0</template>
                            </td>
                            <td class="ui-releases__num">{{ release.openIssues }}</td>
                            <td>
                                <a v-if="release.commitUrl" :href="release.commitUrl" target="_blank" rel="noopener">
                                    {{ release.commit.slice(0, 8) }}
                                </a>
                                <template v-else>{{ release.commit.slice(0, 8) }}</template>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    </transition>
</template>

<script>
import errors from "../mixins/errors";

export default {
    mixins: [errors],
    data() {
        return {
            loading: true,
            projects: [],
            releases: [],
            projectId: 0,
        };
    },
    computed: {
        projectOptions() {
            return [
                { value: 0, label: this.$t("All projects") },
                ...this.projects.map((project) => ({ value: project.id, label: project.name })),
            ];
        },
    },
    watch: {
        projectId() {
            this.load();
        },
    },
    mounted() {
        this.callErrors("getErrorProjects").then((res) => (this.projects = res.projects));
        this.load();
    },
    methods: {
        load() {
            this.callErrors("getErrorReleases", this.projectId)
                .then((res) => (this.releases = res.releases))
                .finally(() => (this.loading = false));
        },
        short(version) {
            return /^[0-9a-f]{40}$/.test(version) ? version.slice(0, 8) : version;
        },
    },
};
</script>

<style scoped>
.ui-releases {
    overflow-x: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-releases table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--text-size-body-sm);
}

.ui-releases th {
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid var(--border-default);
    font-size: var(--text-size-caption);
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
    color: var(--text-tertiary);
}

.ui-releases td {
    padding: 0.625rem 0.75rem;
}

.ui-releases tbody tr:hover {
    background-color: var(--surface-hover);
}

.ui-releases .ui-releases__num {
    text-align: right;
    font-variant-numeric: tabular-nums;
}

.ui-releases__version {
    font-family: var(--font-mono);
    overflow-wrap: anywhere;
}
</style>
