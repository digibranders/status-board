<template>
    <div class="ui-revproxy">
        <h4 class="ui-revproxy__heading">Cloudflare Tunnel</h4>

        <div class="ui-revproxy__section">
            <div>
                cloudflared:
                <span v-if="installed === true" class="ui-revproxy__status-up">{{ $t("Installed") }}</span>
                <span v-else-if="installed === false" class="ui-revproxy__status-down">{{ $t("Not installed") }}</span>
            </div>

            <div>
                {{ $t("Status") }}:
                <span v-if="running" class="ui-revproxy__status-up">{{ $t("Running") }}</span>
                <span v-else-if="!running" class="ui-revproxy__status-down">{{ $t("Not running") }}</span>
            </div>

            <div v-if="errorMessage" class="ui-revproxy__error">
                {{ $t("Message:") }}
                <textarea v-model="errorMessage" class="ui-revproxy__textarea" readonly></textarea>
            </div>

            <i18n-t v-if="installed === false" tag="p" keypath="wayToGetCloudflaredURL">
                <a
                    href="https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/install-and-setup/installation/"
                    target="_blank"
                >
                    {{ $t("cloudflareWebsite") }}
                </a>
            </i18n-t>
        </div>

        <!-- If installed show token input -->
        <div v-if="installed" class="ui-revproxy__section">
            <div class="ui-revproxy__field">
                <label class="ui-revproxy__label" for="cloudflareTunnelToken">Cloudflare Tunnel {{ $t("Token") }}</label>
                <HiddenInput
                    id="cloudflareTunnelToken"
                    v-model="cloudflareTunnelToken"
                    autocomplete="new-password"
                    :readonly="running"
                />
                <div class="ui-revproxy__help">
                    <div v-if="cloudflareTunnelToken" class="ui-revproxy__remove-token-wrap">
                        <span v-if="!running" class="ui-revproxy__remove-token" @click="removeToken">{{ $t("Remove Token") }}</span>
                    </div>

                    {{ $t("Don't know how to get the token? Please read the guide:") }}
                    <br />
                    <a
                        href="https://github.com/digibranders/status-board/blob/master/docs/reverse-proxy-cloudflare-tunnel.md"
                        target="_blank"
                    >
                        https://github.com/digibranders/status-board/blob/master/docs/reverse-proxy-cloudflare-tunnel.md
                    </a>
                </div>
            </div>

            <div>
                <AppButton v-if="!running" variant="primary" type="submit" @click="start">
                    {{ $t("Start") }} cloudflared
                </AppButton>

                <AppButton v-if="running" variant="danger" type="submit" @click="$refs.confirmStop.show()">
                    {{ $t("Stop") }} cloudflared
                </AppButton>

                <Confirm
                    ref="confirmStop"
                    btn-style="btn-danger"
                    :yes-text="$t('Stop') + ' cloudflared'"
                    :no-text="$t('Cancel')"
                    @yes="stop"
                >
                    {{
                        $t(
                            "The current connection may be lost if you are currently connecting via Cloudflare Tunnel. Are you sure want to stop it? Type your current password to confirm it."
                        )
                    }}

                    <p class="ui-revproxy__confirm-note">{{ $t("disableCloudflaredNoAuthMsg") }}</p>

                    <div v-if="!settings.disableAuth" class="ui-revproxy__field ui-revproxy__field--confirm">
                        <AppInput
                            id="current-password2"
                            v-model="currentPassword"
                            type="password"
                            :label="$t('Current Password')"
                            required
                        />
                    </div>
                </Confirm>
            </div>
        </div>

        <h4 class="ui-revproxy__heading">{{ $t("Other Software") }}</h4>
        <div>
            {{ $t("For example: nginx, Apache and Traefik.") }}
            <br />
            {{ $t("Please read") }}
            <a href="https://github.com/digibranders/status-board/blob/master/docs/reverse-proxy.md" target="_blank">
                https://github.com/digibranders/status-board/blob/master/docs/reverse-proxy.md
            </a>
            .
        </div>

        <h4 class="ui-revproxy__heading">{{ $t("HTTP Headers") }}</h4>
        <div class="ui-revproxy__section">
            <label class="ui-revproxy__label">
                {{ $t("Trust Proxy") }}
            </label>
            <div class="ui-revproxy__radio-group">
                <label class="ui-revproxy__radio">
                    <input
                        v-model="settings.trustProxy"
                        type="radio"
                        name="trustProxyYes"
                        :value="true"
                        required
                    />
                    {{ $t("Yes") }}
                </label>
                <label class="ui-revproxy__radio">
                    <input
                        v-model="settings.trustProxy"
                        type="radio"
                        name="flexRadioDefault"
                        :value="false"
                        required
                    />
                    {{ $t("No") }}
                </label>
            </div>

            <div class="ui-revproxy__help">
                {{ $t("trustProxyDescription") }}
            </div>
        </div>

        <div>
            <AppButton variant="primary" type="submit" @click="saveSettings()">
                {{ $t("Save") }}
            </AppButton>
        </div>
    </div>
</template>

<script>
import HiddenInput from "../../components/HiddenInput.vue";
import Confirm from "../Confirm.vue";

const prefix = "cloudflared_";

export default {
    components: {
        HiddenInput,
        Confirm,
    },
    inject: [ "settingsPage" ],
    data() {
        // See /src/mixins/socket.js
        return this.$root.cloudflared;
    },
    computed: {
        settings() {
            return this.settingsPage.settings;
        },
        saveSettings() {
            return this.settingsPage.saveSettings;
        },
        settingsLoaded() {
            return this.settingsPage.settingsLoaded;
        },
    },
    watch: {},
    created() {
        this.$root.getSocket().emit(prefix + "join");
    },
    unmounted() {
        this.$root.getSocket().emit(prefix + "leave");
    },
    methods: {
        /**
         * Start the Cloudflare tunnel
         * @returns {void}
         */
        start() {
            this.$root.getSocket().emit(prefix + "start", this.cloudflareTunnelToken);
        },
        /**
         * Stop the Cloudflare tunnel
         * @returns {void}
         */
        stop() {
            this.$root.getSocket().emit(prefix + "stop", this.currentPassword, (res) => {
                this.$root.toastRes(res);
            });
        },
        /**
         * Remove the token for the Cloudflare tunnel
         * @returns {void}
         */
        removeToken() {
            this.$root.getSocket().emit(prefix + "removeToken");
            this.cloudflareTunnelToken = "";
        },
    },
};
</script>

<style scoped>
.ui-revproxy__heading {
    font-size: 1.0625rem;
    font-weight: 600;
    color: var(--text-primary);
    margin: 1.5rem 0 0.75rem;
}

.ui-revproxy__section {
    margin: 0.75rem 0;
}

.ui-revproxy__status-up {
    color: var(--color-up);
}

.ui-revproxy__status-down {
    color: var(--color-down);
}

.ui-revproxy__error {
    margin-top: 0.75rem;
}

.ui-revproxy__textarea {
    width: 100%;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    color: var(--text-primary);
    font-family: var(--font-sans);
    font-size: 0.875rem;
    padding: 0.5rem 0.75rem;
    margin-top: 0.375rem;
}

.ui-revproxy__field {
    margin-bottom: 1rem;
    max-width: 32rem;
}

.ui-revproxy__field--confirm {
    max-width: none;
}

.ui-revproxy__label {
    display: block;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    margin-bottom: 0.375rem;
}

.ui-revproxy__help {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
    margin-top: 0.5rem;
}

.ui-revproxy__remove-token-wrap {
    margin-bottom: 0.75rem;
}

.ui-revproxy__remove-token {
    text-decoration: underline;
    cursor: pointer;
    color: var(--color-accent-400);
}

.ui-revproxy__confirm-note {
    margin-top: 0.5rem;
}

.ui-revproxy__radio-group {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-top: 0.5rem;
}

.ui-revproxy__radio {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    font-size: 0.875rem;
    color: var(--text-primary);
    cursor: pointer;
}

.ui-revproxy__radio input[type="radio"] {
    width: 1.0625rem;
    height: 1.0625rem;
    accent-color: var(--color-accent-500);
    cursor: pointer;
}
</style>
