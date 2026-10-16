<template>
    <AuthSplitLayout headline="Monitor everything that matters." subheadline="One dashboard for every site, API, and service you run.">
        <div class="ui-login__card">
            <div class="ui-login__header">
                <h2>{{ $t("Login") }}</h2>
                <p>Welcome back. Enter your details to continue.</p>
            </div>
            <form aria-label="Login Form" class="ui-login__form" @submit.prevent="submit">
                <AppInput
                    v-if="!tokenRequired"
                    v-model="username"
                    type="text"
                    :label="$t('Username')"
                    placeholder="Username"
                    autocomplete="username"
                    required
                />

                <HiddenInput
                    v-if="!tokenRequired"
                    v-model="password"
                    :placeholder="$t('Password')"
                    autocomplete="current-password"
                    :required="true"
                />

                <AppInput
                    v-if="tokenRequired"
                    ref="otpInput"
                    v-model="token"
                    type="text"
                    maxlength="6"
                    :label="$t('Token')"
                    placeholder="123456"
                    autocomplete="one-time-code"
                    required
                />

                <div class="ui-login__remember">
                    <AppCheckbox v-model="$root.remember">
                        {{ $t("Remember me") }}
                    </AppCheckbox>
                </div>

                <AppButton class="ui-login__submit" variant="primary" type="submit" :disabled="processing" :loading="processing">
                    {{ $t("Login") }}
                </AppButton>

                <div v-if="res && !res.ok" class="ui-login__error" role="alert">
                    {{ $t(res.msg) }}
                </div>

                <router-link v-if="resetEnabled && !tokenRequired" class="ui-login__forgot" to="/reset-password">
                    Forgot password?
                </router-link>
            </form>
        </div>
    </AuthSplitLayout>
</template>

<script>
import { isPasswordResetEnabled, login, verifyTotp } from "../auth-client";
import HiddenInput from "./HiddenInput.vue";
import AuthSplitLayout from "./AuthSplitLayout.vue";

export default {
    components: {
        HiddenInput,
        AuthSplitLayout,
    },
    data() {
        return {
            processing: false,
            username: "",
            password: "",
            token: "",
            res: null,
            tokenRequired: false,
            resetEnabled: false,
        };
    },

    watch: {
        tokenRequired(newVal) {
            if (newVal) {
                this.$nextTick(() => {
                    this.$refs.otpInput?.focus();
                });
            }
        },
    },

    async mounted() {
        document.title += " - Login";
        this.resetEnabled = await isPasswordResetEnabled();
    },

    unmounted() {
        document.title = document.title.replace(" - Login", "");
    },

    methods: {
        /**
         * Submit the user details and attempt to log in
         * @returns {void}
         */
        async submit() {
            this.processing = true;

            try {
                if (this.tokenRequired) {
                    await verifyTotp(this.token);
                    return;
                }

                const result = await login(this.username, this.password, this.$root.remember);
                if (result === "twoFactorRequired") {
                    this.tokenRequired = true;
                }
            } catch (e) {
                this.res = { ok: false, msg: e.message };
            } finally {
                this.processing = false;
            }
        },
    },
};
</script>

<style scoped>
.ui-login__card {
    width: 100%;
}

.ui-login__header {
    margin-bottom: 1.75rem;
}

.ui-login__header h2 {
    font-size: 1.375rem;
    font-weight: 600;
    color: var(--text-primary);
    margin: 0 0 0.375rem;
}

.ui-login__header p {
    font-size: 0.875rem;
    color: var(--text-secondary);
    margin: 0;
}

.ui-login__form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    text-align: left;
}

.ui-login__remember {
    display: flex;
    justify-content: center;
}

.ui-login__submit {
    width: 100%;
}

.ui-login__forgot {
    font-size: 0.8125rem;
    color: var(--text-secondary);
    text-align: center;
}

.ui-login__error {
    font-size: 0.8125rem;
    color: var(--color-down);
    text-align: center;
}
</style>
