<template>
    <AppDialog v-model="isOpen" size="md">
        <template #title>
            {{ $t("Setup Proxy") }}
        </template>

        <form @submit.prevent="submit">
            <div class="ui-proxy__field">
                <AppSelect
                    id="proxy-protocol"
                    v-model="proxy.protocol"
                    :label="$t('Proxy Protocol')"
                    :options="[
                        { value: 'https', label: 'HTTPS' },
                        { value: 'http', label: 'HTTP' },
                        { value: 'socks', label: 'SOCKS' },
                        { value: 'socks5', label: 'SOCKS v5' },
                        { value: 'socks5h', label: 'SOCKS v5 (+DNS)' },
                        { value: 'socks4', label: 'SOCKS v4' },
                    ]"
                />
            </div>

            <div class="ui-proxy__field">
                <label class="ui-proxy__label">{{ $t("Proxy Server") }}</label>
                <div class="ui-proxy__host-row">
                    <AppInput
                        id="proxy-host"
                        v-model="proxy.host"
                        type="text"
                        required
                        :placeholder="$t('Server Address')"
                    />
                    <AppInput
                        id="proxy-port"
                        v-model="proxy.port"
                        type="number"
                        class="ui-proxy__port"
                        required
                        min="1"
                        max="65535"
                        :placeholder="$t('Port')"
                    />
                </div>
            </div>

            <div class="ui-proxy__field">
                <AppSwitch v-model="proxy.auth">
                    {{ $t("Proxy server has authentication") }}
                </AppSwitch>
            </div>

            <div v-if="proxy.auth" class="ui-proxy__field">
                <AppInput id="proxy-username" v-model="proxy.username" type="text" :label="$t('User')" required />
            </div>

            <div v-if="proxy.auth" class="ui-proxy__field">
                <AppInput
                    id="proxy-password"
                    v-model="proxy.password"
                    type="password"
                    :label="$t('Password')"
                    required
                />
            </div>

            <div class="ui-proxy__field ui-proxy__field--spaced">
                <hr class="ui-proxy__divider" />

                <AppSwitch v-model="proxy.active">
                    {{ $t("enabled") }}
                </AppSwitch>
                <p class="ui-proxy__help">
                    {{ $t("enableProxyDescription") }}
                </p>

                <AppSwitch v-model="proxy.default">
                    {{ $t("setAsDefault") }}
                </AppSwitch>
                <p class="ui-proxy__help">
                    {{ $t("setAsDefaultProxyDescription") }}
                </p>

                <AppSwitch v-model="proxy.applyExisting">
                    {{ $t("Apply on all existing monitors") }}
                </AppSwitch>
            </div>
        </form>

        <template #footer>
            <AppButton v-if="id" variant="danger" :disabled="processing" @click="deleteConfirm">
                {{ $t("Delete") }}
            </AppButton>
            <AppButton variant="primary" :loading="processing" :disabled="processing" @click="submit">
                {{ $t("Save") }}
            </AppButton>
        </template>
    </AppDialog>

    <Confirm ref="confirmDelete" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="deleteProxy">
        {{ $t("deleteProxyMsg") }}
    </Confirm>
</template>

<script lang="ts">
import Confirm from "./Confirm.vue";

export default {
    components: {
        Confirm,
    },
    props: {},
    emits: ["added"],
    data() {
        return {
            isOpen: false,
            processing: false,
            id: null,
            proxy: {
                protocol: null,
                host: null,
                port: null,
                auth: false,
                username: null,
                password: null,
                active: false,
                default: false,
                applyExisting: false,
            },
        };
    },
    beforeUnmount() {
        this.cleanupModal();
    },
    methods: {
        /**
         * Show dialog to confirm deletion
         * @returns {void}
         */
        deleteConfirm() {
            this.isOpen = false;
            this.$refs.confirmDelete.show();
        },

        /**
         * Show settings for specified proxy
         * @param {number} proxyID ID of proxy to show
         * @returns {void}
         */
        show(proxyID) {
            if (proxyID) {
                this.id = proxyID;

                for (let proxy of this.$root.proxyList) {
                    if (proxy.id === proxyID) {
                        this.proxy = proxy;
                        break;
                    }
                }
            } else {
                this.id = null;
                this.proxy = {
                    protocol: "https",
                    host: null,
                    port: null,
                    auth: false,
                    username: null,
                    password: null,
                    active: true,
                    default: false,
                    applyExisting: false,
                };
            }

            this.isOpen = true;
        },

        /**
         * Show dialog to clone a proxy
         * @param {number} proxyID ID of proxy to clone
         * @returns {void}
         */
        showClone(proxyID) {
            if (proxyID) {
                for (let proxy of this.$root.proxyList) {
                    if (proxy.id === proxyID) {
                        // Create a clone of the proxy data
                        this.proxy = {
                            protocol: proxy.protocol,
                            host: proxy.host,
                            port: proxy.port,
                            auth: proxy.auth,
                            username: proxy.username,
                            password: proxy.password,
                            active: proxy.active,
                            default: false, // Cloned proxy should not be default
                            applyExisting: false,
                        };
                        break;
                    }
                }
            }

            // Set id to null to indicate this is a new proxy (clone)
            this.id = null;

            this.isOpen = true;
        },

        /**
         * Submit form data for saving
         * @returns {void}
         */
        submit() {
            this.processing = true;
            this.$root.getSocket().emit("addProxy", this.proxy, this.id, (res) => {
                this.$root.toastRes(res);
                this.processing = false;

                if (res.ok) {
                    this.isOpen = false;

                    // Emit added event, doesn't emit edit.
                    if (!this.id) {
                        this.$emit("added", res.id);
                    }
                }
            });
        },

        /**
         * Delete this proxy
         * @returns {void}
         */
        deleteProxy() {
            this.processing = true;
            this.$root.getSocket().emit("deleteProxy", this.id, (res) => {
                this.$root.toastRes(res);
                this.processing = false;

                if (res.ok) {
                    this.isOpen = false;
                }
            });
        },

        /**
         * Clean up modal and restore scroll behavior
         * @returns {void}
         */
        cleanupModal() {
            this.isOpen = false;
        },
    },
};
</script>

<style scoped>
.ui-proxy__field {
    margin-bottom: 1rem;
}

.ui-proxy__field--spaced {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    margin-top: 1.5rem;
}

.ui-proxy__label {
    display: block;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    margin-bottom: 0.375rem;
}

.ui-proxy__host-row {
    display: flex;
    gap: 0.5rem;
}

.ui-proxy__port {
    width: 6.5rem;
    flex-shrink: 0;
}

.ui-proxy__divider {
    border: none;
    border-top: 1px solid var(--border-subtle);
    margin: 0 0 1.25rem;
}

.ui-proxy__help {
    font-size: 0.75rem;
    color: var(--text-tertiary);
    margin: 0.25rem 0 1rem;
}
</style>
