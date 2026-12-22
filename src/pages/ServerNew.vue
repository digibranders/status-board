<template>
    <transition name="slide-fade" appear>
        <div class="ui-snew">
            <PageHeader
                :title="created ? created.name : runner ? $t('Add runner') : $t('Add server')"
                :subtitle="created ? $t('serverAddedSubtitle', { name: created.name }) : runner ? $t('runnerNewSubtitle') : $t('serverNewSubtitle')"
            >
                <template #breadcrumb>
                    <router-link :to="runner ? '/runners' : '/servers'">
                        {{ runner ? $t("Runners") : $t("Servers") }}
                    </router-link>
                    <span>/</span>
                    <span>{{ runner ? $t("Add runner") : $t("Add server") }}</span>
                </template>
            </PageHeader>

            <form v-if="!created" class="ui-snew__panel ui-snew__form" novalidate @submit.prevent="create">
                <AppInput
                    v-model="name"
                    type="text"
                    :label="runner ? $t('Runner machine name') : $t('Server name')"
                    :placeholder="$t('serverNamePlaceholder')"
                    :error="nameError"
                    required
                    autocomplete="off"
                    @update:model-value="nameError = ''"
                />
                <div class="ui-snew__actions">
                    <AppButton class="ui-snew__btn" variant="secondary" :to="listPath">
                        {{ runner ? $t("Back to machines") : $t("Back to servers") }}
                    </AppButton>
                    <AppButton class="ui-snew__btn" variant="primary" type="submit" :loading="saving">
                        {{ runner ? $t("Create runner") : $t("Create server") }}
                    </AppButton>
                </div>
            </form>

            <template v-else>
                <div
                    class="ui-snew__status"
                    :class="{ 'ui-snew__status--done': reported }"
                    role="status"
                    aria-live="polite"
                >
                    <font-awesome-icon
                        v-if="reported"
                        icon="check-circle"
                        class="ui-snew__status-icon"
                        aria-hidden="true"
                    />
                    <span v-else class="ui-snew__pulse" aria-hidden="true" />
                    <span class="ui-snew__status-text">
                        {{
                            reported
                                ? $t("serverFirstReportReceived", { time: ago(reportedAt) })
                                : $t("Waiting for the first report")
                        }}
                    </span>
                    <AppButton
                        v-if="reported"
                        class="ui-snew__btn"
                        size="sm"
                        variant="primary"
                        :to="`${listPath}/${created.id}`"
                    >
                        {{ runner ? $t("Open runner machine") : $t("Open server") }}
                    </AppButton>
                </div>

                <section class="ui-snew__panel ui-snew__install">
                    <h2>{{ runner ? $t("Install the agent on your runner machine") : $t("Install the agent on your server") }}</h2>

                    <ol class="ui-snew__steps">
                        <li>{{ $t("Copy the command") }}</li>
                        <li>{{ $t("Run it on the server as a user who can use sudo") }}</li>
                        <li>{{ $t("Wait for the first report") }}</li>
                    </ol>

                    <div class="ui-snew__block">
                        <div class="ui-snew__block-head">
                            <span class="ui-snew__label">{{ $t("Agent token") }}</span>
                            <AppButton
                                class="ui-snew__copy-btn"
                                size="sm"
                                variant="secondary"
                                @click="copyToken"
                            >
                                <template #icon>
                                    <font-awesome-icon :icon="tokenCopied ? 'check' : 'copy'" />
                                </template>
                                {{ tokenCopied ? $t("Copied") : $t("Copy token") }}
                            </AppButton>
                        </div>
                        <pre class="ui-snew__mono"><code>{{ token }}</code></pre>
                        <p class="ui-snew__token-warn">
                            <font-awesome-icon
                                icon="exclamation-triangle"
                                class="ui-snew__token-warn-icon"
                                aria-hidden="true"
                            />
                            <span>{{ $t("serverTokenOnceWarning") }}</span>
                        </p>
                    </div>

                    <div class="ui-snew__docker">
                        <AppSwitch v-model="docker">
                            {{ $t("This server runs Docker") }}
                        </AppSwitch>
                        <div v-if="docker" class="ui-snew__warning" role="note">
                            <font-awesome-icon
                                icon="exclamation-triangle"
                                class="ui-snew__warning-icon"
                                aria-hidden="true"
                            />
                            <span>{{ $t("serverDockerWarning") }}</span>
                        </div>
                    </div>

                    <div class="ui-snew__command">
                        <CodeBlock :code="command" :title="$t('Install command')" />
                    </div>
                </section>

                <GithubConnection v-if="runner && reported" class="ui-snew__github" :server-id="created.id" />

                <div class="ui-snew__footer">
                    <p v-if="!runner || !reported" class="ui-snew__note">{{ $t("serverLeaveNote") }}</p>
                    <AppButton
                        v-if="runner && reported"
                        class="ui-snew__btn"
                        variant="primary"
                        :to="`/runners/machines/${created.id}`"
                    >
                        {{ $t("Done") }}
                    </AppButton>
                    <AppButton v-else class="ui-snew__btn" variant="secondary" :to="listPath">
                        {{ runner ? $t("Back to machines") : $t("Back to servers") }}
                    </AppButton>
                </div>
            </template>
        </div>
    </transition>
</template>

<script>
import CodeBlock from "../components/errors/CodeBlock.vue";
import GithubConnection from "../components/runners/GithubConnection.vue";
import servers from "../mixins/servers";
import { installCommand } from "../util-servers";

export default {
    components: { CodeBlock, GithubConnection },
    mixins: [ servers ],
    props: {
        /** True at /runners/new, where the machine is added as a GitHub Actions runner */
        runner: {
            type: Boolean,
            default: false,
        },
    },
    data() {
        return {
            name: "",
            nameError: "",
            saving: false,
            created: null,
            token: "",
            tokenCopied: false,
            docker: false,
            reported: false,
            reportedAt: null,
            checking: false,
        };
    },
    computed: {
        /**
         * Where the list of machines or servers lives.
         * @returns {string} List route
         */
        listPath() {
            return this.runner ? "/runners/machines" : "/servers";
        },
        /**
         * Base URL where the server agent downloads its installer.
         * @returns {string} Primary base URL or current window origin
         */
        baseUrl() {
            return this.$root.info.primaryBaseURL || window.location.origin;
        },
        /**
         * One-line shell command tailored to the current token and Docker flag.
         * @returns {string} Install command string
         */
        command() {
            return installCommand({
                baseUrl: this.baseUrl,
                token: this.token,
                docker: this.docker,
            });
        },
    },
    mounted() {
        this.$root.emitter.on("serversChanged", this.onServersChanged);
    },
    beforeUnmount() {
        clearTimeout(this.copyTimer);
        this.$root.emitter.off("serversChanged", this.onServersChanged);
    },
    methods: {
        /**
         * Validate the server name and create the server record.
         * @returns {void}
         */
        create() {
            const trimmed = this.name.trim();
            if (!trimmed) {
                this.nameError = this.$t("serverNameRequired");
                return;
            }
            if (trimmed.length > 100) {
                this.nameError = this.$t("serverNameTooLong");
                return;
            }

            this.nameError = "";
            this.saving = true;
            this.callServers("addServer", this.runner ? { name: trimmed, runner: true } : { name: trimmed })
                .then((res) => {
                    this.created = res.server;
                    this.token = res.token;
                })
                .catch(() => {})
                .finally(() => {
                    this.saving = false;
                });
        },
        /**
         * Copy the one-time agent token to the clipboard.
         * @returns {void}
         */
        copyToken() {
            this.copyText(this.token)
                .then(() => {
                    this.tokenCopied = true;
                    clearTimeout(this.copyTimer);
                    this.copyTimer = setTimeout(() => {
                        this.tokenCopied = false;
                    }, 2000);
                })
                .catch(() => {});
        },
        /**
         * Handle serversChanged socket push events and confirm the first report.
         * @param {number|string} serverId Server identifier from the push payload
         * @returns {void}
         */
        onServersChanged(serverId) {
            if (!this.created || this.reported || this.checking || serverId == null) {
                return;
            }
            if (String(serverId) !== String(this.created.id)) {
                return;
            }
            this.checking = true;
            this.callServers("getServer", this.created.id)
                .then((res) => {
                    const server = res.server;
                    if (server && server.lastSeen != null && server.status !== "unknown") {
                        this.reported = true;
                        this.reportedAt = server.lastSeen;
                    }
                })
                .catch(() => {})
                .finally(() => {
                    this.checking = false;
                });
        },
    },
};
</script>

<style scoped>
.ui-snew {
    max-width: 52rem;
    min-width: 0;
}

.ui-snew :deep(.ui-page-header) {
    margin-bottom: var(--space-3);
}

.ui-snew :deep(.ui-page-header__crumbs) {
    margin-bottom: var(--space-1);
}

.ui-snew__panel {
    display: grid;
    gap: var(--space-3);
    min-width: 0;
    padding: var(--space-4);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-snew__panel h2 {
    margin: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-snew__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-3);
}

.ui-snew__status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border: 1px solid color-mix(in srgb, var(--color-pending) 40%, transparent);
    border-radius: var(--radius-control);
    background-color: var(--surface-raised);
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
}

.ui-snew__status--done {
    border-color: color-mix(in srgb, var(--color-up) 45%, transparent);
}

.ui-snew__status-icon {
    flex-shrink: 0;
    color: var(--color-up);
}

.ui-snew__pulse {
    flex-shrink: 0;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: var(--radius-pill);
    background-color: var(--color-pending);
    animation: ui-snew-pulse 2.2s ease-in-out infinite;
}

@keyframes ui-snew-pulse {
    0%, 100% {
        opacity: 1;
    }

    50% {
        opacity: 0.35;
    }
}

.ui-snew__status-text {
    flex: 1 1 12rem;
    min-width: 0;
}

.ui-snew__steps {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding-left: 1.25rem;
    list-style: decimal;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-snew__steps li::marker {
    color: var(--text-tertiary);
    font-weight: 600;
}

.ui-snew__block {
    display: grid;
    gap: var(--space-2);
    min-width: 0;
}

.ui-snew__block-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-snew__label {
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-snew__mono {
    max-width: 100%;
    margin: 0;
    padding: var(--space-3);
    overflow-x: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-control);
    background-color: var(--surface-base);
    font-family: var(--font-mono);
    font-size: var(--text-size-body-sm);
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
    white-space: pre;
}

.ui-snew__token-warn {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-size-caption);
    color: var(--color-pending);
}

.ui-snew__token-warn-icon {
    flex-shrink: 0;
    margin-top: 0.125rem;
}

.ui-snew__docker {
    display: grid;
    gap: var(--space-3);
    min-width: 0;
}

.ui-snew__warning {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1px solid color-mix(in srgb, var(--color-pending) 40%, transparent);
    border-radius: var(--radius-control);
    background-color: color-mix(in srgb, var(--color-pending) 10%, transparent);
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
}

.ui-snew__warning-icon {
    flex-shrink: 0;
    margin-top: 0.1875rem;
    color: var(--color-pending);
}

.ui-snew__command {
    min-width: 0;
    max-width: 100%;
}

.ui-snew__command :deep(.ui-code) {
    margin-bottom: 0;
}

.ui-snew__command :deep(pre) {
    overflow-x: auto;
    font-variant-numeric: tabular-nums;
}

.ui-snew__github {
    margin-top: var(--space-3);
}

.ui-snew__footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-top: var(--space-4);
}

.ui-snew__note {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

@media (max-width: 640px) {
    .ui-snew__panel {
        padding: var(--space-4);
    }

    .ui-snew__actions,
    .ui-snew__footer {
        flex-direction: column;
        align-items: stretch;
    }

    .ui-snew__btn,
    .ui-snew__copy-btn {
        width: 100%;
    }
}

@media (prefers-reduced-motion: reduce) {
    .ui-snew__pulse {
        animation: none;
    }
}
</style>
