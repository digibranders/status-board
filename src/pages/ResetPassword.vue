<template>
    <AuthSplitLayout headline="Locked out? No problem." subheadline="We email a one-time link to the account owner.">
        <div class="ui-reset__card">
            <div class="ui-reset__header">
                <h2>{{ token ? "Choose a new password" : "Reset your password" }}</h2>
                <p v-if="!token">Enter your username and we will email a reset link.</p>
            </div>

            <p v-if="done" class="ui-reset__notice" role="status">{{ doneMsg }}</p>

            <form v-else-if="token" class="ui-reset__form" @submit.prevent="submitNew">
                <AppInput v-model="password" type="password" label="New password" autocomplete="new-password" required />
                <AppInput v-model="repeatPassword" type="password" label="Repeat password" autocomplete="new-password" required />
                <AppButton variant="primary" type="submit" :loading="processing" :disabled="processing">Save password</AppButton>
            </form>

            <p v-else-if="enabled === false" class="ui-reset__notice">
                Email reset is not set up on this server. Run <code>npm run reset-password</code> on the host instead.
            </p>

            <form v-else-if="enabled" class="ui-reset__form" @submit.prevent="submitRequest">
                <AppInput v-model="username" type="text" label="Username" autocomplete="username" required />
                <AppButton variant="primary" type="submit" :loading="processing" :disabled="processing">Send reset link</AppButton>
            </form>

            <p v-if="error" class="ui-reset__error" role="alert">{{ error }}</p>

            <router-link class="ui-reset__back" to="/dashboard">Back to login</router-link>
        </div>
    </AuthSplitLayout>
</template>

<script>
import AuthSplitLayout from "../components/AuthSplitLayout.vue";
import { isPasswordResetEnabled, requestPasswordReset, resetPassword } from "../auth-client";

export default {
    components: { AuthSplitLayout },
    data() {
        return {
            enabled: null,
            processing: false,
            username: "",
            password: "",
            repeatPassword: "",
            done: false,
            doneMsg: "",
            error: "",
        };
    },
    computed: {
        token() {
            return this.$route.query.token;
        },
    },
    async mounted() {
        this.enabled = await isPasswordResetEnabled();
    },
    methods: {
        async submitRequest() {
            await this.run(async () => {
                await requestPasswordReset(this.username);
                this.doneMsg = "If that account exists, a reset link is on its way. The link is valid for 1 hour.";
            });
        },
        async submitNew() {
            if (this.password !== this.repeatPassword) {
                this.error = "Passwords do not match";
                return;
            }
            await this.run(async () => {
                await resetPassword(this.password, this.token);
                this.doneMsg = "Password updated. You can log in now.";
            });
        },
        async run(fn) {
            this.processing = true;
            this.error = "";
            try {
                await fn();
                this.done = true;
            } catch (e) {
                this.error = e.message;
            } finally {
                this.processing = false;
            }
        },
    },
};
</script>

<style scoped>
.ui-reset__card {
    width: 100%;
}

.ui-reset__header {
    margin-bottom: 1.75rem;
}

.ui-reset__header h2 {
    font-size: 1.375rem;
    font-weight: 600;
    color: var(--text-primary);
    margin: 0 0 0.375rem;
}

.ui-reset__header p,
.ui-reset__notice {
    font-size: 0.875rem;
    color: var(--text-secondary);
    margin: 0;
}

.ui-reset__form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.ui-reset__error {
    margin-top: 1rem;
    font-size: 0.8125rem;
    color: var(--color-down);
}

.ui-reset__back {
    display: inline-block;
    margin-top: 1.25rem;
    font-size: 0.8125rem;
    color: var(--text-secondary);
}
</style>
