<template>
    <main class="ui-unlock">
        <form @submit.prevent="unlock">
            <h1>{{ $t("pageLockedTitle") }}</h1>
            <AppInput
                v-model="password"
                type="password"
                autocomplete="current-password"
                :label="$t('Password')"
                :error="error"
                required
            />
            <AppButton variant="primary" type="submit" :loading="busy" :disabled="!password">
                {{ $t("pageLockedOpen") }}
            </AppButton>
        </form>
    </main>
</template>

<script>
import axios from "axios";

export default {
    props: {
        slug: {
            type: String,
            required: true,
        },
    },
    data() {
        return { password: "", error: "", busy: false };
    },
    methods: {
        async unlock() {
            this.busy = true;
            this.error = "";
            try {
                await axios.post(`/api/status-page/${encodeURIComponent(this.slug)}/unlock`, { password: this.password });
                location.reload();
            } catch (error) {
                this.error = error.response?.data?.msg ?? this.$t("pageRequestFailed");
                this.busy = false;
            }
        },
    },
};
</script>

<style scoped>
.ui-unlock {
    display: grid;
    place-items: center;
    min-height: 100dvh;
    padding: var(--space-4);
}

.ui-unlock form {
    display: grid;
    gap: var(--space-4);
    width: min(100%, 22rem);
}

.ui-unlock h1 {
    margin: 0;
    font-size: var(--text-size-page);
    font-weight: 600;
}
</style>
