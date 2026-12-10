<template>
    <transition name="slide-fade" appear>
        <div>
            <PageHeader :title="$t('Error projects')" :subtitle="$t('errorProjectsSubtitle')">
                <template #breadcrumb>
                    <router-link to="/errors">{{ $t("Errors") }}</router-link>
                </template>
                <template #actions>
                    <AppButton variant="primary" @click="open()">{{ $t("Add a project") }}</AppButton>
                </template>
            </PageHeader>

            <Skeleton v-if="loading" height="10rem" />

            <EmptyState
                v-else-if="projects.length === 0"
                icon="bug"
                :title="$t('No error projects yet')"
                :description="$t('noErrorProjectsText')"
            />

            <AppCard v-for="project in projects" :key="project.id" class="ui-eproj">
                <template #header>{{ project.name }}</template>
                <p class="ui-eproj__meta">
                    {{ $t("errorsSummary", { count: project.unresolved }) }}
                    <span v-if="project.notificationIds.length === 0">{{ $t("errorNoChannels") }}</span>
                </p>

                <label class="ui-eproj__label" :for="`dsn-${project.id}`">DSN</label>
                <CopyableInput :id="`dsn-${project.id}`" :model-value="dsn(project)" disabled />

                <details class="ui-eproj__setup">
                    <summary>{{ $t("Source map upload") }}</summary>
                    <p>{{ $t("errorUploadHelp") }}</p>
                    <pre>{{ uploadSettings(project) }}</pre>
                    <template v-if="tokens[project.id]">
                        <p>{{ $t("errorTokenOnce") }}</p>
                        <CopyableInput :model-value="tokens[project.id]" disabled />
                    </template>
                    <AppButton
                        size="sm"
                        variant="secondary"
                        @click="project.hasToken ? askToken(project) : makeToken(project)"
                    >
                        {{ project.hasToken ? $t("Replace upload token") : $t("Create upload token") }}
                    </AppButton>
                </details>

                <div class="ui-eproj__actions">
                    <AppButton size="sm" variant="secondary" @click="askKey(project)">
                        {{ $t("Reset DSN key") }}
                    </AppButton>
                    <AppButton size="sm" variant="secondary" @click="open(project)">{{ $t("Edit") }}</AppButton>
                    <AppButton size="sm" variant="danger" @click="askDelete(project)">{{ $t("Delete") }}</AppButton>
                </div>
            </AppCard>

            <AppDialog v-model="editing">
                <template #title>{{ form.id ? $t("Edit project") : $t("Add a project") }}</template>
                <form id="error-project-form" class="ui-eproj__form" @submit.prevent="save">
                    <AppInput v-model="form.name" type="text" :label="$t('Name')" required />
                    <AppSelect v-model="form.monitorId" :label="$t('Linked monitor')" :options="monitorOptions" />
                    <fieldset class="ui-eproj__channels">
                        <legend>{{ $t("Alert channels") }}</legend>
                        <p v-if="$root.notificationList.length === 0">
                            <router-link to="/settings/notifications">{{ $t("errorAddChannelFirst") }}</router-link>
                        </p>
                        <label v-for="channel in $root.notificationList" :key="channel.id">
                            <input v-model="form.notificationIds" type="checkbox" :value="channel.id" />
                            {{ channel.name }}
                        </label>
                    </fieldset>
                </form>
                <template #footer>
                    <AppButton variant="secondary" @click="editing = false">{{ $t("Cancel") }}</AppButton>
                    <AppButton variant="primary" type="submit" form="error-project-form">{{ $t("Save") }}</AppButton>
                </template>
            </AppDialog>

            <Confirm ref="confirmDelete" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="remove">
                {{ $t("deleteErrorProjectMsg") }}
            </Confirm>
            <Confirm ref="confirmKey" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="resetKey">
                {{ $t("resetErrorKeyMsg") }}
            </Confirm>
            <Confirm ref="confirmToken" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="makeToken(selected)">
                {{ $t("replaceErrorTokenMsg") }}
            </Confirm>
        </div>
    </transition>
</template>

<script>
import Confirm from "../components/Confirm.vue";
import CopyableInput from "../components/CopyableInput.vue";
import errors from "../mixins/errors";

export default {
    components: { Confirm, CopyableInput },
    mixins: [errors],
    data() {
        return {
            loading: true,
            projects: [],
            tokens: {},
            editing: false,
            selected: null,
            form: { id: null, name: "", monitorId: 0, notificationIds: [] },
        };
    },
    computed: {
        monitorOptions() {
            return [
                { value: 0, label: this.$t("None") },
                ...Object.values(this.$root.monitorList).map((monitor) => ({
                    value: monitor.id,
                    label: monitor.pathName,
                })),
            ];
        },
        baseUrl() {
            return new URL(this.$root.info.primaryBaseURL || window.location.origin);
        },
    },
    mounted() {
        this.load();
    },
    methods: {
        load() {
            this.callErrors("getErrorProjects")
                .then((res) => (this.projects = res.projects))
                .finally(() => (this.loading = false));
        },
        dsn(project) {
            const { protocol, host, pathname } = this.baseUrl;
            return `${protocol}//${project.publicKey}@${host}${pathname.replace(/\/+$/, "")}/${project.id}`;
        },
        uploadSettings(project) {
            return [
                `SENTRY_URL=${this.baseUrl.origin}`,
                "SENTRY_ORG=status-board",
                `SENTRY_PROJECT=${project.slug}`,
                "SENTRY_AUTH_TOKEN=<upload token>",
            ].join("\n");
        },
        open(project = null) {
            const defaults = this.$root.notificationList.filter((channel) => channel.isDefault).map((c) => c.id);
            this.form = {
                id: project?.id ?? null,
                name: project?.name ?? "",
                monitorId: project?.monitorId ?? 0,
                notificationIds: project ? [...project.notificationIds] : defaults,
            };
            this.editing = true;
        },
        save() {
            const { id, ...input } = this.form;
            const call = id
                ? this.callErrors("saveErrorProject", id, input)
                : this.callErrors("addErrorProject", input);
            call.then(() => {
                this.editing = false;
                this.load();
            });
        },
        askDelete(project) {
            this.selected = project;
            this.$refs.confirmDelete.show();
        },
        askKey(project) {
            this.selected = project;
            this.$refs.confirmKey.show();
        },
        resetKey() {
            this.callErrors("resetErrorProjectKey", this.selected.id).then(this.load);
        },
        askToken(project) {
            this.selected = project;
            this.$refs.confirmToken.show();
        },
        makeToken(project) {
            this.callErrors("createErrorUploadToken", project.id).then((res) => {
                this.tokens = { ...this.tokens, [project.id]: res.token };
                this.load();
            });
        },
        remove() {
            this.callErrors("deleteErrorProject", this.selected.id).then(this.load);
        },
    },
};
</script>

<style scoped>
.ui-eproj {
    margin-bottom: var(--space-4);
}

.ui-eproj__meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: 0 0 var(--space-3);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-eproj__label {
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-eproj__setup {
    margin-top: var(--space-3);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-eproj__setup summary {
    cursor: pointer;
    color: var(--text-primary);
}

.ui-eproj__setup pre {
    padding: 0.75rem;
    border-radius: var(--radius-control);
    background-color: var(--surface-base);
    font-family: var(--font-mono);
    color: var(--text-primary);
}

.ui-eproj__actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
    margin-top: var(--space-4);
}

.ui-eproj__form {
    display: grid;
    gap: var(--space-4);
}

.ui-eproj__channels {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: 0;
    font-size: var(--text-size-body-sm);
}

.ui-eproj__channels legend {
    float: none;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}
</style>
