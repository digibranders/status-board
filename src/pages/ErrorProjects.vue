<template>
    <transition name="slide-fade" appear>
        <div>
            <PageHeader :title="$t('Error projects')" :subtitle="$t('errorProjectsSubtitle')">
                <template #breadcrumb>
                    <router-link to="/errors">{{ $t("Errors") }}</router-link>
                </template>
                <template #actions>
                    <router-link to="/errors/projects/new">
                        <AppButton variant="primary">
                            <template #icon><font-awesome-icon icon="plus" /></template>
                            {{ $t("Create project") }}
                        </AppButton>
                    </router-link>
                </template>
            </PageHeader>

            <div v-if="loading" class="ui-eprojs">
                <Skeleton v-for="n in 3" :key="n" height="11rem" />
            </div>

            <EmptyState
                v-else-if="projects.length === 0"
                icon="bug"
                :title="$t('No error projects yet')"
                :description="$t('noErrorProjectsText')"
            />

            <template v-else>
                <AppInput
                    v-model="search"
                    type="text"
                    class="ui-eprojs__search"
                    :placeholder="$t('Search projects')"
                    :aria-label="$t('Search projects')"
                />
                <div class="ui-eprojs">
                    <article v-for="project in visible" :key="project.id" class="ui-eprojs__card">
                        <header>
                            <PlatformIcon :id="project.platform" />
                            <div class="ui-eprojs__name">
                                <router-link :to="`/errors?project=${project.id}`">{{ project.name }}</router-link>
                                <span>
                                    {{
                                        $t("errorProjectCounts", { issues: project.unresolved, events: project.events })
                                    }}
                                </span>
                            </div>
                            <router-link
                                :to="`/errors/projects/${project.id}/settings`"
                                class="ui-eprojs__gear"
                                :aria-label="$t('Project settings')"
                                :title="$t('Project settings')"
                            >
                                <font-awesome-icon icon="cog" />
                            </router-link>
                        </header>

                        <Sparkline :points="project.trend" :label="$t('Events in the last 24 hours')" />

                        <footer>
                            <span v-if="project.lastSeen" :title="$root.datetime(project.lastSeen)">
                                {{ $t("errorLastEvent", { time: ago(project.lastSeen) }) }}
                            </span>
                            <span v-else>{{ $t("errorNoEventYet") }}</span>
                            <router-link :to="`/errors/projects/${project.id}/setup`">
                                <AppButton size="sm" :variant="project.lastSeen ? 'ghost' : 'primary'">
                                    {{ project.lastSeen ? $t("Setup guide") : $t("Finish setup") }}
                                </AppButton>
                            </router-link>
                        </footer>
                    </article>
                </div>
            </template>
        </div>
    </transition>
</template>

<script>
import PlatformIcon from "../components/errors/PlatformIcon.vue";
import Sparkline from "../components/errors/Sparkline.vue";
import errors from "../mixins/errors";

export default {
    components: { PlatformIcon, Sparkline },
    mixins: [errors],
    data() {
        return {
            loading: true,
            projects: [],
            search: "",
        };
    },
    computed: {
        visible() {
            const needle = this.search.trim().toLowerCase();
            return this.projects.filter((project) => project.name.toLowerCase().includes(needle));
        },
    },
    mounted() {
        this.$root.emitter.on("errorsChanged", this.load);
        this.load();
    },
    beforeUnmount() {
        this.$root.emitter.off("errorsChanged", this.load);
    },
    methods: {
        load() {
            this.callErrors("getErrorProjects")
                .then((res) => (this.projects = res.projects))
                .finally(() => (this.loading = false));
        },
    },
};
</script>

<style scoped>
.ui-eprojs__search {
    max-width: 22rem;
    margin-bottom: var(--space-4);
}

.ui-eprojs {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
    gap: var(--space-4);
}

.ui-eprojs__card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: 1rem;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-eprojs__card header,
.ui-eprojs__card footer {
    display: flex;
    align-items: center;
    gap: var(--space-3);
}

.ui-eprojs__name {
    display: grid;
    flex: 1;
    min-width: 0;
}

.ui-eprojs__name :deep(a) {
    overflow: hidden;
    font-weight: 600;
    color: var(--text-primary);
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-eprojs__name span,
.ui-eprojs__card footer {
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-eprojs__card footer {
    justify-content: space-between;
}

.ui-eprojs__gear {
    padding: 0.25rem;
    color: var(--text-tertiary);
}

.ui-eprojs__gear:hover {
    color: var(--text-primary);
}
</style>
