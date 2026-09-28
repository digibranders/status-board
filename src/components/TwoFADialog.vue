<template>
    <AppDialog v-model="isOpen" size="sm">
        <template #title>
            {{ $t("Setup 2FA") }}
            <AppBadge v-if="twoFAStatus == true" variant="up">{{ $t("Active") }}</AppBadge>
            <AppBadge v-if="twoFAStatus == false" variant="neutral">{{ $t("Inactive") }}</AppBadge>
        </template>

        <div class="ui-2fa__body">
            <div v-if="uri && twoFAStatus == false" class="ui-2fa__qr">
                <vue-qrcode
                    :key="uri"
                    :value="uri"
                    type="image/png"
                    :quality="1"
                    :color="{ light: '#ffffffff' }"
                />
                <AppButton v-show="!showURI" variant="secondary" size="sm" type="button" @click="showURI = true">
                    {{ $t("Show URI") }}
                </AppButton>
            </div>
            <p v-if="showURI && twoFAStatus == false" class="ui-2fa__uri">{{ uri }}</p>

            <AppInput
                v-if="!(uri && twoFAStatus == false)"
                v-model="currentPassword"
                type="password"
                :label="$t('Current Password')"
                autocomplete="current-password"
                required
            />

            <AppButton
                v-if="uri == null && twoFAStatus == false"
                variant="primary"
                type="button"
                @click="prepare2FA()"
            >
                {{ $t("Enable 2FA") }}
            </AppButton>

            <AppButton
                v-if="twoFAStatus == true"
                variant="danger"
                type="button"
                :disabled="processing"
                @click="confirmDisableTwoFA()"
            >
                {{ $t("Disable 2FA") }}
            </AppButton>

            <AppInput
                v-if="uri && twoFAStatus == false"
                v-model="token"
                type="text"
                maxlength="6"
                :label="$t('twoFAVerifyLabel')"
                autocomplete="one-time-code"
                required
            />
        </div>

        <template v-if="uri && twoFAStatus == false" #footer>
            <AppButton
                type="submit"
                variant="primary"
                :disabled="processing"
                :loading="processing"
                @click="confirmEnableTwoFA()"
            >
                {{ $t("Save") }}
            </AppButton>
        </template>
    </AppDialog>

    <Confirm ref="confirmEnableTwoFA" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="enable2FA">
        {{ $t("confirmEnableTwoFAMsg") }}
    </Confirm>

    <Confirm
        ref="confirmDisableTwoFA"
        btn-style="btn-danger"
        :yes-text="$t('Yes')"
        :no-text="$t('No')"
        @yes="disable2FA"
    >
        {{ $t("confirmDisableTwoFAMsg") }}
    </Confirm>
</template>

<script lang="ts">
import Confirm from "./Confirm.vue";
import VueQrcode from "vue-qrcode";
import { authClient } from "../auth-client";

export default {
    components: {
        Confirm,
        VueQrcode,
    },
    props: {},
    data() {
        return {
            isOpen: false,
            currentPassword: "",
            processing: false,
            uri: null,
            twoFAStatus: null as boolean | null,
            token: null,
            showURI: false,
        };
    },
    mounted() {
        this.getStatus();
    },
    methods: {
        /**
         * Show the dialog
         * @returns {void}
         */
        show() {
            this.isOpen = true;
        },

        /**
         * Show dialog to confirm enabling 2FA
         * @returns {void}
         */
        confirmEnableTwoFA() {
            this.$refs.confirmEnableTwoFA.show();
        },

        /**
         * Show dialog to confirm disabling 2FA
         * @returns {void}
         */
        confirmDisableTwoFA() {
            this.$refs.confirmDisableTwoFA.show();
        },

        /**
         * Prepare 2FA configuration
         * @returns {void}
         */
        async prepare2FA() {
            this.processing = true;

            const { data, error } = await authClient.twoFactor.enable({
                password: this.currentPassword!,
                issuer: "Status Board",
            });

            this.processing = false;

            if (!data || error) {
                this.$root.toastError(error.message);
                return;
            }

            this.currentPassword = "";
            this.uri = data.totpURI;
        },

        /**
         * Enable 2FA for this user
         * @returns {void}
         */
        async enable2FA() {
            this.processing = true;

            const { error } = await authClient.twoFactor.verifyTotp({
                code: this.token!,
            });

            this.processing = false;

            if (error) {
                this.$root.toastError(error.message);
                return;
            }

            this.$root.toastSuccess(this.$t("2faEnabled"));
            this.twoFAStatus = true;
            this.uri = null;
            this.token = null;
            this.isOpen = false;
        },

        /**
         * Disable 2FA for this user
         * @returns {void}
         */
        async disable2FA(): Promise<void> {
            this.processing = true;

            const { error } = await authClient.twoFactor.disable({
                password: this.currentPassword!,
            });

            this.processing = false;

            if (error) {
                this.$root.toastError(error.message);
                return;
            }

            this.$root.toastSuccess(this.$t("2faDisabled"));
            this.twoFAStatus = false;
            this.currentPassword = "";
            this.isOpen = false;
        },

        /**
         * Get current status of 2FA
         * @returns {void}
         */
        async getStatus() {
            const { data, error } = await authClient.getSession();
            if (error) {
                this.$root.toastError(error.message);
                return;
            }

            this.twoFAStatus = data!.user.twoFactorEnabled ?? false;
        },
    },
};
</script>

<style scoped>
.ui-2fa__body {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.ui-2fa__qr {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.625rem;
    width: 210px;
    margin: 0 auto;
    text-align: center;
}

.ui-2fa__uri {
    font-size: 0.8125rem;
    color: var(--text-secondary);
    word-break: break-all;
}
</style>
