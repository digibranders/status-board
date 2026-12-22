<template>
    <div class="ui-security">
        <div v-if="settingsLoaded && !settings.disableAuth" class="ui-security__account">
            <AppButton id="logout-btn" variant="secondary" @click="$root.logout">
                {{ $t("logoutCurrentUser", { username: $root.username }) }}
            </AppButton>
        </div>

        <div v-if="settingsLoaded" class="ui-security__section ui-security__section--bordered">
            <!-- Change Password -->
            <template v-if="!settings.disableAuth">
                <h5 class="ui-security__subheading">{{ $t("Change Password") }}</h5>
                <form class="ui-security__form" @submit.prevent="savePassword">
                    <div class="ui-security__field">
                        <AppInput
                            id="current-password"
                            v-model="password.currentPassword"
                            type="password"
                            :label="$t('Current Password')"
                            autocomplete="current-password"
                            required
                        />
                    </div>

                    <div class="ui-security__field">
                        <AppInput
                            id="new-password"
                            v-model="password.newPassword"
                            type="password"
                            :label="$t('New Password')"
                            autocomplete="new-password"
                            required
                        />
                    </div>

                    <div class="ui-security__field">
                        <AppInput
                            id="repeat-new-password"
                            v-model="password.repeatNewPassword"
                            type="password"
                            :label="$t('Repeat New Password')"
                            autocomplete="new-password"
                            required
                            :error="invalidPassword ? $t('passwordNotMatchMsg') : ''"
                        />
                    </div>

                    <div>
                        <AppButton variant="primary" type="submit">
                            {{ $t("Update Password") }}
                        </AppButton>
                    </div>
                </form>
            </template>

            <div v-if="!settings.disableAuth" class="ui-security__section ui-security__section--bordered">
                <h5 class="ui-security__subheading">
                    {{ $t("Two Factor Authentication") }}
                </h5>
                <div class="ui-security__field">
                    <AppButton variant="primary" type="button" @click="$refs.TwoFADialog.show()">
                        {{ $t("2FA Settings") }}
                    </AppButton>
                </div>
            </div>

            <div v-if="$root.isAdmin" class="ui-security__section ui-security__section--bordered">
                <!-- Advanced -->
                <h5 class="ui-security__subheading">{{ $t("Advanced") }}</h5>

                <div class="ui-security__field">
                    <AppButton
                        v-if="settings.disableAuth"
                        id="enableAuth-btn"
                        variant="secondary"
                        @click="enableAuth"
                    >
                        {{ $t("Enable Auth") }}
                    </AppButton>
                    <AppButton
                        v-if="!settings.disableAuth"
                        id="disableAuth-btn"
                        variant="danger"
                        @click="confirmDisableAuth"
                    >
                        {{ $t("Disable Auth") }}
                    </AppButton>
                </div>
            </div>
        </div>

        <TwoFADialog ref="TwoFADialog" />

        <Confirm
            ref="confirmDisableAuth"
            btn-style="btn-danger"
            :yes-text="$t('I understand, please disable')"
            :no-text="$t('Leave')"
            @yes="disableAuth"
        >
            <i18n-t tag="p" keypath="disableauth.message1">
                <template #disableAuth>
                    <strong>{{ $t("disable authentication") }}</strong>
                </template>
            </i18n-t>
            <i18n-t tag="p" keypath="disableauth.message2">
                <template #intendThirdPartyAuth>
                    <strong>{{ $t("where you intend to implement third-party authentication") }}</strong>
                </template>
            </i18n-t>
            <p>{{ $t("Please use this option carefully!") }}</p>

            <div class="ui-security__field">
                <AppInput
                    id="current-password2"
                    v-model="password.currentPassword"
                    type="password"
                    :label="$t('Current Password')"
                    required
                />
            </div>
        </Confirm>
    </div>
</template>

<script>
import Confirm from "../../components/Confirm.vue";
import TwoFADialog from "../../components/TwoFADialog.vue";
import { authClient } from "../../auth-client";

export default {
    components: {
        Confirm,
        TwoFADialog,
    },
    inject: [ "settingsPage" ],

    data() {
        return {
            invalidPassword: false,
            password: {
                currentPassword: "",
                newPassword: "",
                repeatNewPassword: "",
            },
        };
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

    watch: {
        "password.repeatNewPassword"() {
            this.invalidPassword = false;
        },
    },

    methods: {
        /**
         * Check new passwords match before saving them
         * @returns {Promise<void>}
         */
        async savePassword() {
            if (this.password.newPassword !== this.password.repeatNewPassword) {
                this.invalidPassword = true;
            } else {
                const { error } = await authClient.changePassword({
                    currentPassword: this.password.currentPassword,
                    newPassword: this.password.newPassword,
                });

                if (error) {
                    this.$root.toastRes({ ok: false, msg: error.message });
                } else {
                    this.$root.toastRes({ ok: true, msg: this.$t("successAuthChangePassword") });
                    this.password.currentPassword = "";
                    this.password.newPassword = "";
                    this.password.repeatNewPassword = "";
                }
            }
        },

        /**
         * Disable authentication for web app access
         * @returns {void}
         */
        disableAuth() {
            this.settings.disableAuth = true;

            // Need current password to disable auth
            // Set it to empty if done
            this.saveSettings(() => {
                this.password.currentPassword = "";
                this.$root.username = null;
            }, this.password.currentPassword);
        },

        /**
         * Enable authentication for web app access
         * @returns {void}
         */
        enableAuth() {
            this.settings.disableAuth = false;
            this.saveSettings();
            location.reload();
        },

        /**
         * Show confirmation dialog for disable auth
         * @returns {void}
         */
        confirmDisableAuth() {
            this.$refs.confirmDisableAuth.show();
        },
    },
};
</script>

<style scoped>
.ui-security__section {
    margin: 1.5rem 0;
}

.ui-security__section--bordered {
    padding-top: 1.5rem;
    border-top: 1px solid var(--border-subtle);
}

.ui-security__subheading {
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
    margin: 0 0 1rem;
}

.ui-security__account {
    margin-bottom: 1.5rem;
}

.ui-security__form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    max-width: 26rem;
}

.ui-security__field {
    margin-bottom: 1rem;
    max-width: 26rem;
}
</style>
