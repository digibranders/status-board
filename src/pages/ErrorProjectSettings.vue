<template>
    <transition name="slide-fade" appear>
        <div class="ui-eset">
            <Skeleton v-if="!project" height="12rem" />

            <template v-else>
                <PageHeader :title="project.name">
                    <template #breadcrumb>
                        <router-link to="/errors/projects">{{ $t("Projects") }}</router-link>
                        <span>/</span>
                        <span>{{ $t("Project settings") }}</span>
                    </template>
                    <template #actions>
                        <AppButton variant="secondary" :to="`/errors/projects/${project.id}/setup`">{{ $t("Setup guide") }}</AppButton>
                    </template>
                </PageHeader>

                <form class="ui-eset__section" @submit.prevent="save">
                    <h2>{{ $t("General and alerts") }}</h2>
                    <AppSelect v-model="form.platform" :label="$t('Platform')" :options="platformOptions" />
                    <ProjectFields :form="form" />
                    <p class="ui-eset__note">{{ $t("errorSlugIs", { slug: project.slug }) }}</p>
                    <div class="ui-eset__actions">
                        <AppButton variant="primary" type="submit">{{ $t("Save") }}</AppButton>
                    </div>
                </form>

                <ProjectRules class="ui-eset__section" :project-id="project.id" />

                <section class="ui-eset__section">
                    <h2>{{ $t("Client key (DSN)") }}</h2>
                    <p class="ui-eset__note">{{ $t("errorDsnHelp") }}</p>
                    <CodeBlock :code="projectSetup(project).dsn" title="DSN" />
                    <div class="ui-eset__actions">
                        <AppButton variant="secondary" @click="$refs.confirmKey.show()">
                            {{ $t("Reset DSN key") }}
                        </AppButton>
                    </div>
                </section>

                <section id="upload" class="ui-eset__section">
                    <h2>{{ $t("Source map upload") }}</h2>
                    <p class="ui-eset__note">{{ $t("errorTokenHelp") }}</p>
                    <template v-if="token">
                        <p class="ui-eset__note">{{ $t("errorTokenOnce") }}</p>
                        <CodeBlock :code="token" :title="$t('Upload token')" />
                    </template>
                    <div class="ui-eset__actions">
                        <AppButton
                            variant="secondary"
                            @click="project.hasToken ? $refs.confirmToken.show() : makeToken()"
                        >
                            {{ project.hasToken ? $t("Replace upload token") : $t("Create upload token") }}
                        </AppButton>
                    </div>
                </section>

                <section class="ui-eset__section ui-eset__section--danger">
                    <h2>{{ $t("Delete project") }}</h2>
                    <p class="ui-eset__note">{{ $t("deleteErrorProjectMsg") }}</p>
                    <div class="ui-eset__actions">
                        <AppButton variant="danger" @click="$refs.confirmDelete.show()">
                            {{ $t("Delete project") }}
                        </AppButton>
                    </div>
                </section>

                <Confirm ref="confirmKey" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="resetKey">
                    {{ $t("resetErrorKeyMsg") }}
                </Confirm>
                <Confirm ref="confirmToken" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="makeToken">
                    {{ $t("replaceErrorTokenMsg") }}
                </Confirm>
                <Confirm
                    ref="confirmDelete"
                    btn-style="btn-danger"
                    :yes-text="$t('Yes')"
                    :no-text="$t('No')"
                    @yes="remove"
                >
                    {{ $t("deleteErrorProjectMsg") }}
                </Confirm>
            </template>
        </div>
    </transition>
</template>

<script>
import Confirm from "../components/Confirm.vue";
import CodeBlock from "../components/errors/CodeBlock.vue";
import ProjectFields from "../components/errors/ProjectFields.vue";
import ProjectRules from "../components/errors/ProjectRules.vue";
import errors from "../mixins/errors";
import { PLATFORMS } from "../util-error-platforms";

export default {
    components: { Confirm, CodeBlock, ProjectFields, ProjectRules },
    mixins: [errors],
    data() {
        return {
            project: null,
            form: null,
            token: "",
        };
    },
    computed: {
        platformOptions() {
            return PLATFORMS.map((platform) => ({ value: platform.id, label: platform.name }));
        },
    },
    mounted() {
        this.load();
    },
    methods: {
        load() {
            this.callErrors("getErrorProject", Number(this.$route.params.projectId))
                .then((res) => {
                    const project = res.project;
                    this.project = project;
                    this.form = {
                        name: project.name,
                        platform: project.platform || "other",
                        githubRepo: project.githubRepo,
                        monitorId: project.monitorId ?? 0,
                        alertMode: project.alertMode,
                        notificationIds: [...project.notificationIds],
                    };
                })
                .catch(() => this.$router.push("/errors/projects"));
        },
        save() {
            this.callErrors("saveErrorProject", this.project.id, this.form).then(() => {
                this.$root.toastSuccess(this.$t("Saved."));
                this.load();
            });
        },
        resetKey() {
            this.callErrors("resetErrorProjectKey", this.project.id).then(this.load);
        },
        makeToken() {
            this.callErrors("createErrorUploadToken", this.project.id).then((res) => {
                this.token = res.token;
                this.load();
            });
        },
        remove() {
            this.callErrors("deleteErrorProject", this.project.id).then(() => this.$router.push("/errors/projects"));
        },
    },
};
</script>

<style scoped>
.ui-eset {
    max-width: 62rem;
}

.ui-eset__section {
    display: grid;
    gap: var(--space-4);
    margin-bottom: var(--space-4);
    padding: 1.25rem;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-eset__section--danger {
    border-color: color-mix(in srgb, var(--color-down) 40%, transparent);
}

.ui-eset h2 {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-eset__note {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-eset__actions {
    display: flex;
    justify-content: flex-end;
}
</style>
