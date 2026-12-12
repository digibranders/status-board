<template>
    <transition name="slide-fade" appear>
        <div class="ui-esetup">
            <Skeleton v-if="!project" height="12rem" />

            <template v-else>
                <PageHeader :title="$t('errorSetupTitle', { platform: platform.name })">
                    <template #breadcrumb>
                        <router-link to="/errors/projects">{{ $t("Projects") }}</router-link>
                        <span>/</span>
                        <span>{{ project.name }}</span>
                    </template>
                    <template #actions>
                        <AppButton variant="secondary" :to="`/errors/projects/${project.id}/settings`">{{ $t("Project settings") }}</AppButton>
                    </template>
                </PageHeader>

                <div class="ui-esetup__status" :class="{ 'ui-esetup__status--done': project.lastSeen }" role="status">
                    <StatusDot :state="project.lastSeen ? 'up' : 'pending'" />
                    <span class="ui-esetup__text">
                        {{
                            project.lastSeen ? $t("errorReceived", { time: ago(project.lastSeen) }) : $t("errorWaiting")
                        }}
                    </span>
                    <AppButton v-if="project.lastSeen" size="sm" variant="primary" :to="`/errors?project=${project.id}`">
                        {{ $t("View issues") }}
                    </AppButton>
                </div>

                <section class="ui-esetup__agent">
                    <div>
                        <h2>{{ $t("Set up with your coding agent") }}</h2>
                        <p>{{ $t("errorAgentHelp") }}</p>
                    </div>
                    <AppButton variant="primary" @click="copyPrompt">
                        <template #icon><font-awesome-icon :icon="copied ? 'check' : 'copy'" /></template>
                        {{ copied ? $t("Copied") : $t("Copy prompt") }}
                    </AppButton>
                    <details>
                        <summary>{{ $t("Show the prompt") }}</summary>
                        <CodeBlock :code="prompt" :title="$t('Prompt')" tall />
                    </details>
                </section>

                <h2 class="ui-esetup__heading">{{ $t("Or set it up yourself") }}</h2>

                <ol class="ui-esetup__steps">
                    <li>
                        <h3>{{ $t("Install the SDK") }}</h3>
                        <CodeBlock :code="setup.install" :title="$t('Terminal')" />
                    </li>
                    <li>
                        <h3>{{ $t("Add the code") }}</h3>
                        <CodeBlock v-for="file in setup.files" :key="file.name" :code="file.code" :title="file.name" />
                        <p>{{ $t("errorDsnNote") }}</p>
                        <CodeBlock :code="values.dsn" title="DSN" />
                    </li>
                    <li v-if="platform.maps">
                        <h3>{{ $t("Upload source maps") }}</h3>
                        <p>{{ $t("errorUploadHelp") }}</p>
                        <CodeBlock :code="uploadSettings" title=".env" />
                        <router-link :to="`/errors/projects/${project.id}/settings#upload`">
                            {{ $t("Create upload token") }}
                        </router-link>
                    </li>
                    <li>
                        <h3>{{ $t("Send a test error") }}</h3>
                        <p>{{ $t("errorVerifyHelp") }}</p>
                        <CodeBlock :code="setup.verify" :title="$t('Test')" />
                    </li>
                </ol>
            </template>
        </div>
    </transition>
</template>

<script>
import CodeBlock from "../components/errors/CodeBlock.vue";
import errors from "../mixins/errors";
import { agentPrompt, platformOf, setupFor } from "../util-error-platforms";

export default {
    components: { CodeBlock },
    mixins: [errors],
    data() {
        return {
            project: null,
            copied: false,
        };
    },
    computed: {
        platform() {
            return platformOf(this.project.platform);
        },
        values() {
            return this.projectSetup(this.project);
        },
        setup() {
            return setupFor(this.project.platform, this.values);
        },
        prompt() {
            return agentPrompt(this.project.platform, this.values);
        },
        uploadSettings() {
            return [
                `SENTRY_URL=${this.values.baseUrl}`,
                "SENTRY_ORG=status-board",
                `SENTRY_PROJECT=${this.values.slug}`,
                "SENTRY_AUTH_TOKEN=<upload token>",
            ].join("\n");
        },
    },
    mounted() {
        this.$root.emitter.on("errorsChanged", this.load);
        this.load();
    },
    beforeUnmount() {
        clearTimeout(this.timer);
        this.$root.emitter.off("errorsChanged", this.load);
    },
    methods: {
        load() {
            this.callErrors("getErrorProject", Number(this.$route.params.projectId))
                .then((res) => (this.project = res.project))
                .catch(() => this.$router.push("/errors/projects"));
        },
        copyPrompt() {
            this.copyText(this.prompt).then(() => {
                this.copied = true;
                this.timer = setTimeout(() => (this.copied = false), 2000);
            });
        },
    },
};
</script>

<style scoped>
.ui-esetup {
    max-width: 62rem;
}

.ui-esetup h2 {
    margin: 0 0 0.25rem;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-esetup p {
    margin: 0 0 var(--space-3);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-esetup__status {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
    padding: 0.75rem 1rem;
    border: 1px solid color-mix(in srgb, var(--color-pending) 40%, transparent);
    border-radius: var(--radius-control);
    font-size: var(--text-size-body-sm);
}

.ui-esetup__text {
    flex: 1;
}

.ui-esetup__status--done {
    border-color: color-mix(in srgb, var(--color-up) 45%, transparent);
}

.ui-esetup__agent {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-bottom: var(--space-6, 2rem);
    padding: 1.25rem;
    border: 1px solid color-mix(in srgb, var(--color-accent-500) 45%, transparent);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-esetup__agent > div {
    flex: 1 1 18rem;
}

.ui-esetup__agent p {
    margin: 0;
}

.ui-esetup__agent details {
    flex-basis: 100%;
    font-size: var(--text-size-body-sm);
}

.ui-esetup__agent summary {
    margin-bottom: var(--space-2);
    cursor: pointer;
    color: var(--text-secondary);
}

.ui-esetup__heading {
    margin-bottom: var(--space-4) !important;
}

.ui-esetup__steps {
    margin: 0;
    padding-left: 1.5rem;
    list-style: decimal;
    list-style-position: outside;
}

.ui-esetup__steps li {
    margin-bottom: var(--space-4);
}

.ui-esetup__steps li::marker {
    color: var(--text-tertiary);
    font-weight: 600;
}

.ui-esetup__steps h3 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-size-body-sm);
    font-weight: 600;
}
</style>
