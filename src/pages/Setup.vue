<template>
    <AuthSplitLayout
        v-if="ready"
        headline="Your monitoring, your rules."
        subheadline="Self-hosted, unlimited monitors, no per-seat pricing. Let's get your admin account set up."
    >
        <AppCard class="ui-setup__card">
            <form class="ui-setup__form" @submit.prevent="submit">
                <p class="ui-setup__intro">
                    {{ $t("Create your admin account") }}
                </p>

                <AppSelect
                    v-model="$root.language"
                    :label="$t('Language')"
                    :options="$i18n.availableLocales.map((lang) => ({ value: lang, label: $i18n.messages[lang].languageName }))"
                />

                <AppInput
                    v-model="username"
                    type="text"
                    :label="$t('Username')"
                    :placeholder="$t('Username')"
                    :help="$t('usernameRules')"
                    pattern="[A-Za-z0-9_.]{3,30}"
                    :title="$t('usernameRules')"
                    autocomplete="username"
                    required
                    data-cy="username-input"
                />

                <AppInput
                    v-model="password"
                    type="password"
                    :label="$t('Password')"
                    :placeholder="$t('Password')"
                    required
                    data-cy="password-input"
                />

                <AppInput
                    v-model="repeatPassword"
                    type="password"
                    :label="$t('Repeat Password')"
                    :placeholder="$t('Repeat Password')"
                    required
                    data-cy="password-repeat-input"
                />

                <AppButton
                    type="submit"
                    variant="primary"
                    class="ui-setup__submit"
                    :loading="processing"
                    :disabled="processing"
                    data-cy="submit-setup-form"
                >
                    {{ $t("Create") }}
                </AppButton>
            </form>
        </AppCard>
    </AuthSplitLayout>
</template>

<script>
import { checkFetch } from "../util";
import { baseURL, login } from "../auth-client";
import AuthSplitLayout from "../components/AuthSplitLayout.vue";

export default {
    components: {
        AuthSplitLayout,
    },
    data() {
        return {
            ready: false,
            processing: false,
            username: "",
            password: "",
            repeatPassword: "",
        };
    },
    watch: {},
    async mounted() {
        this.$root.getSocket().emit("needSetup", (needSetup) => {
            console.log(needSetup);
            if (!needSetup) {
                this.$router.push("/");
            } else {
                this.ready = true;
            }
        });

        // Check if /setup-database-info is available, if so, redirect to it
        const res = await fetch(baseURL + "/setup-database-info");
        const data = await res.json();
        if (res.ok && data.needSetup) {
            this.$router.push("/setup-database");
        }
    },
    methods: {
        /**
         * Submit form data for processing
         * @returns {void}
         */
        async submit() {
            this.processing = true;

            if (this.password !== this.repeatPassword) {
                this.$root.toastError("PasswordsDoNotMatch");
                this.processing = false;
                return;
            }

            try {
                const response = await fetch(baseURL + "/api/setup", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        username: this.username,
                        password: this.password,
                    }),
                });

                await checkFetch(response);

                // Login
                await login(this.username, this.password);

                // Redirect to home page
                this.$router.push("/");
            } catch (error) {
                this.$root.toastRes({
                    ok: false,
                    msg: error.message,
                    msgi18n: false,
                });
            } finally {
                this.processing = false;
            }
        },
    },
};
</script>

<style scoped>
.ui-setup__card {
    width: 100%;
}

.ui-setup__form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    text-align: left;
}

.ui-setup__intro {
    color: var(--text-primary);
    font-size: 1.125rem;
    font-weight: 600;
    margin: 0 0 0.25rem;
}

.ui-setup__submit {
    width: 100%;
}
</style>
