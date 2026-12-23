<template>
    <section v-if="$root.canOpen('/runners/new')" class="ui-ghc" :aria-labelledby="headingId">
        <h2 :id="headingId" class="ui-ghc__title">{{ $t("GitHub connection") }}</h2>

        <template v-if="loading">
            <Skeleton height="3rem" />
            <Skeleton height="8rem" />
        </template>

        <div v-else-if="loadError" class="ui-ghc__error" role="alert">
            <span class="ui-ghc__error-text">
                <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                {{ loadError }}
            </span>
            <AppButton size="sm" variant="secondary" @click="load()">
                {{ $t("Try again") }}
            </AppButton>
        </div>

        <form v-else-if="!saved || editing" class="ui-ghc__form" novalidate @submit.prevent="save">
            <p v-if="!saved" class="ui-ghc__note">{{ $t("githubSetupIntro") }}</p>
            <AppInput
                v-model="nameInput"
                :label="$t('Runner name')"
                :help="$t('githubRunnerNameHelp')"
                required
                autocomplete="off"
                @update:model-value="formError = ''"
            />
            <AppInput
                v-model="labelsInput"
                :label="$t('Labels')"
                :help="$t('githubLabelsHelp')"
                autocomplete="off"
                @update:model-value="formError = ''"
            />
            <p v-if="formError" class="ui-ghc__form-error" role="alert">
                <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                {{ formError }}
            </p>
            <div class="ui-ghc__actions">
                <AppButton variant="primary" type="submit" :loading="saving">
                    {{ saved ? $t("Save") : $t("Save runner") }}
                </AppButton>
                <AppButton v-if="saved" variant="secondary" :disabled="saving" @click="cancelEdit">
                    {{ $t("Cancel") }}
                </AppButton>
            </div>
        </form>

        <template v-else>
            <div class="ui-ghc__status" :class="{ 'ui-ghc__status--done': verified }" role="status" aria-live="polite">
                <font-awesome-icon
                    :icon="verified ? 'check-circle' : 'clock'"
                    class="ui-ghc__status-icon"
                    aria-hidden="true"
                />
                <span>{{ verified ? $t("Connected") : $t("Waiting for GitHub") }}</span>
            </div>

            <div class="ui-ghc__saved">
                <dl class="ui-ghc__meta">
                    <div>
                        <dt>{{ $t("Runner name") }}</dt>
                        <dd class="ui-ghc__mono">{{ savedName }}</dd>
                    </div>
                    <div>
                        <dt>{{ $t("Labels") }}</dt>
                        <dd class="ui-ghc__mono">{{ savedLabels || "-" }}</dd>
                    </div>
                </dl>
                <AppButton size="sm" variant="secondary" @click="startEdit">
                    <template #icon><font-awesome-icon icon="edit" /></template>
                    {{ $t("Edit") }}
                </AppButton>
            </div>

            <div v-if="setupOpen" :id="setupId" class="ui-ghc__setup">
                <CodeBlock :code="url" :title="$t('Payload URL')" />
                <CodeBlock v-if="secret" :code="secret" :title="$t('Secret')" />
                <p v-else class="ui-ghc__note">{{ $t("githubSecretUnreadable") }}</p>

                <ol class="ui-ghc__steps">
                    <li>{{ $t("githubStepOrg") }}</li>
                    <li>{{ $t("githubStepAdd") }}</li>
                    <li>{{ $t("githubStepEvents") }}</li>
                </ol>
                <p class="ui-ghc__note">{{ $t("No org access? Add the same URL and secret as a webhook on each repo.") }}</p>
            </div>

            <div class="ui-ghc__actions">
                <AppButton
                    v-if="verified"
                    variant="secondary"
                    :aria-expanded="setupOpen ? 'true' : 'false'"
                    :aria-controls="setupId"
                    @click="showSetup = !showSetup"
                >
                    {{ setupOpen ? $t("Hide setup") : $t("Show setup") }}
                </AppButton>
                <AppButton variant="secondary" :loading="rotating" @click="$refs.rotateConfirm.show()">
                    <template #icon><font-awesome-icon icon="undo" /></template>
                    {{ $t("Rotate secret") }}
                </AppButton>
            </div>
        </template>

        <Confirm
            ref="rotateConfirm"
            btn-style="btn-danger"
            :title="$t('Rotate the webhook secret?')"
            :yes-text="$t('Rotate secret')"
            :no-text="$t('Cancel')"
            @yes="rotate"
        >
            {{ $t("githubRotateConfirm") }}
        </Confirm>
    </section>
</template>

<script>
import CodeBlock from "../errors/CodeBlock.vue";
import Confirm from "../Confirm.vue";
import servers from "../../mixins/servers";
import { webhookUrl } from "../../util-runners";

const POLL_MS = 10000;
let nextId = 0;

export default {
    name: "GithubConnection",
    components: { CodeBlock, Confirm },
    mixins: [ servers ],
    props: {
        serverId: {
            type: Number,
            required: true,
        },
    },
    data() {
        return {
            headingId: `ui-ghc-heading-${nextId++}`,
            setupId: `ui-ghc-setup-${nextId}`,
            showSetup: false,
            loading: true,
            loadError: "",
            saved: false,
            editing: false,
            savedName: "",
            savedLabels: "",
            saving: false,
            rotating: false,
            formError: "",
            nameInput: "",
            labelsInput: "",
            secret: null,
            verified: false,
            pollTimer: null,
            reqId: 0,
        };
    },
    computed: {
        /**
         * Address GitHub should send events to, built like the agent install command.
         * @returns {string} Webhook URL
         */
        url() {
            return webhookUrl(this.$root.info.primaryBaseURL || window.location.origin, this.serverId);
        },

        /**
         * Once GitHub has connected, the URL, secret and steps stay out of sight until asked for.
         * @returns {boolean} Whether the setup details show
         */
        setupOpen() {
            return !this.verified || this.showSetup;
        },

        /**
         * True while the page should keep asking whether GitHub has connected.
         * @returns {boolean} Whether polling is needed
         */
        waiting() {
            return this.saved && !this.verified;
        },
    },
    watch: {
        serverId() {
            this.reset();
            this.load();
        },
        waiting(value) {
            this.stopPolling();
            if (value) {
                this.pollTimer = setInterval(() => this.refresh(), POLL_MS);
            }
        },
    },
    mounted() {
        this.$root.emitter.on("ciRunsChanged", this.onRunsChanged);
        this.load();
    },
    beforeUnmount() {
        this.$root.emitter.off("ciRunsChanged", this.onRunsChanged);
        this.stopPolling();
        this.reqId++;
    },
    methods: {
        /**
         * Stop the status timer.
         * @returns {void}
         */
        stopPolling() {
            clearInterval(this.pollTimer);
            this.pollTimer = null;
        },

        /**
         * Forget everything shown for the previous machine, including the secret.
         * @returns {void}
         */
        reset() {
            this.stopPolling();
            this.reqId++;
            this.saved = false;
            this.editing = false;
            this.secret = null;
            this.verified = false;
            this.showSetup = false;
            this.nameInput = "";
            this.labelsInput = "";
            this.formError = "";
            this.loadError = "";
        },

        /**
         * Apply the answer of getRunnerSetup.
         * @param {{runnerName: string, labels: string[], detectedName: ?string, verified: boolean, webhookSecret: ?string}} res Setup
         * @returns {void}
         */
        apply(res) {
            this.secret = res.webhookSecret || null;
            this.verified = Boolean(res.verified);
            this.saved = Boolean(res.webhookSecret) || res.runnerName !== "";
            this.nameInput = res.runnerName || res.detectedName || "";
            this.labelsInput = (res.labels || []).join(", ");
            this.savedName = res.runnerName || "";
            this.savedLabels = this.labelsInput;
        },

        /**
         * Reopen the form with the saved name and labels.
         * @returns {void}
         */
        startEdit() {
            this.nameInput = this.savedName;
            this.labelsInput = this.savedLabels;
            this.formError = "";
            this.editing = true;
        },

        /**
         * Leave the form and show the saved values again.
         * @returns {void}
         */
        cancelEdit() {
            this.editing = false;
            this.formError = "";
        },

        /**
         * Load the setup. People who cannot add runners never ask for it, so the secret is never sent to them.
         * @returns {Promise<void>} Resolves when the request settles
         */
        load() {
            if (!this.$root.canOpen("/runners/new")) {
                this.loading = false;
                return Promise.resolve();
            }
            const reqId = ++this.reqId;
            this.loading = true;
            this.loadError = "";
            return this.callServersQuiet("getRunnerSetup", this.serverId)
                .then((res) => {
                    if (reqId === this.reqId) {
                        this.apply(res);
                    }
                })
                .catch((err) => {
                    if (reqId === this.reqId) {
                        this.loadError = err?.message || this.$t("Failed to load the GitHub connection");
                    }
                })
                .finally(() => {
                    if (reqId === this.reqId) {
                        this.loading = false;
                    }
                });
        },

        /**
         * Ask again whether GitHub has connected. A failed or refused answer keeps what is on screen.
         * @returns {void}
         */
        refresh() {
            const reqId = this.reqId;
            this.callServersQuiet("getRunnerStatus", this.serverId)
                .then((res) => {
                    if (reqId === this.reqId) {
                        this.verified = Boolean(res.verified);
                    }
                })
                .catch(() => {
                    // A failed check keeps what is on screen
                });
        },

        /**
         * Refresh the status when runs change on this machine.
         * @param {number|string} serverId Machine the change is about
         * @returns {void}
         */
        onRunsChanged(serverId) {
            if (this.saved && (serverId == null || Number(serverId) === this.serverId)) {
                this.refresh();
            }
        },

        /**
         * Save the runner name and labels, then show the webhook details.
         * @returns {void}
         */
        save() {
            const runnerName = this.nameInput.trim();
            if (!runnerName) {
                this.formError = this.$t("Enter the runner name");
                return;
            }
            this.saving = true;
            // Taken after the bump so this call keeps its own reply and drops any status refresh sent before it
            const reqId = ++this.reqId;
            this.callServersQuiet("saveRunner", this.serverId, { runnerName, labels: this.labelsInput })
                .then((res) => {
                    if (reqId !== this.reqId) {
                        return;
                    }
                    this.nameInput = runnerName;
                    this.labelsInput = this.labelsInput
                        .split(",")
                        .map((label) => label.trim())
                        .filter(Boolean)
                        .join(", ");
                    this.savedName = runnerName;
                    this.savedLabels = this.labelsInput;
                    if (!this.saved) {
                        // First save: nothing has reached GitHub yet. A later save keeps the secret and the status.
                        this.secret = res.webhookSecret;
                        this.verified = false;
                    }
                    this.saved = true;
                    this.editing = false;
                })
                .catch((err) => {
                    if (reqId === this.reqId) {
                        this.formError = err.message;
                    }
                })
                .finally(() => {
                    this.saving = false;
                });
        },

        /**
         * Replace the webhook secret. The old one stops working at once.
         * @returns {void}
         */
        rotate() {
            this.rotating = true;
            const reqId = ++this.reqId;
            this.callServers("rotateRunnerSecret", this.serverId)
                .then((res) => {
                    if (reqId !== this.reqId) {
                        return;
                    }
                    this.secret = res.webhookSecret;
                    this.verified = false;
                })
                .catch(() => {})
                .finally(() => {
                    this.rotating = false;
                });
        },
    },
};
</script>

<style scoped>
.ui-ghc {
    display: grid;
    gap: var(--space-3);
    min-width: 0;
    padding: var(--space-4);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-ghc__title {
    margin: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-ghc__form {
    display: grid;
    gap: var(--space-3);
}

.ui-ghc__note {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-ghc__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
}

.ui-ghc__setup {
    display: grid;
    gap: var(--space-3);
    min-width: 0;
}

.ui-ghc__error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    font-size: var(--text-size-body-sm);
}

.ui-ghc__error-text,
.ui-ghc__form-error {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--color-down);
}

.ui-ghc__status {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: 1px solid color-mix(in srgb, var(--color-pending) 40%, transparent);
    border-radius: var(--radius-control);
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
}

.ui-ghc__status--done {
    border-color: color-mix(in srgb, var(--color-up) 45%, transparent);
}

.ui-ghc__status-icon {
    flex-shrink: 0;
    color: var(--color-pending);
}

.ui-ghc__status--done .ui-ghc__status-icon {
    color: var(--color-up);
}

.ui-ghc__saved {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-ghc__meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-5);
    margin: 0;
}

.ui-ghc__meta dt {
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-ghc__meta dd {
    margin: 0;
    color: var(--text-primary);
}

.ui-ghc__mono {
    font-family: var(--font-mono);
    font-size: var(--text-size-body-sm);
    overflow-wrap: anywhere;
}

.ui-ghc__steps {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding-left: 1.25rem;
    list-style: decimal;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-ghc__steps li::marker {
    color: var(--text-tertiary);
    font-weight: 600;
}

.ui-ghc :deep(.ui-code) {
    margin-bottom: 0;
}

.ui-ghc :deep(pre) {
    overflow-x: auto;
    font-variant-numeric: tabular-nums;
}
</style>
