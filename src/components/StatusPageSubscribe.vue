<template>
    <form class="ui-subscribe" @submit.prevent="subscribe">
        <p v-if="done" role="status">{{ $t("subscribeCheckInbox") }}</p>
        <template v-else>
            <AppInput
                v-model="email"
                type="email"
                autocomplete="email"
                :label="$t('subscribeLabel')"
                maxlength="254"
                required
            />
            <AppButton variant="secondary" type="submit" :loading="busy" :disabled="!email">
                {{ $t("Subscribe") }}
            </AppButton>
            <p v-if="error" class="ui-subscribe__error" role="alert">{{ error }}</p>
        </template>
    </form>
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
        return { email: "", error: "", busy: false, done: false };
    },
    methods: {
        async subscribe() {
            this.busy = true;
            this.error = "";
            try {
                await axios.post(`/api/status-page/${encodeURIComponent(this.slug)}/subscribe`, { email: this.email });
                this.done = true;
            } catch (error) {
                this.error = error.response?.data?.msg ?? this.$t("pageRequestFailed");
            } finally {
                this.busy = false;
            }
        },
    },
};
</script>

<style scoped>
.ui-subscribe {
    display: grid;
    grid-template-columns: minmax(0, 20rem) auto;
    align-items: end;
    justify-content: start;
    gap: var(--space-2);
    margin-bottom: var(--space-5);
}

.ui-subscribe p {
    grid-column: 1 / -1;
    margin: 0;
}

.ui-subscribe .ui-subscribe__error {
    color: var(--color-down);
    font-size: 0.75rem;
}

@media (max-width: 550px) {
    .ui-subscribe {
        grid-template-columns: minmax(0, 1fr);
        justify-content: stretch;
    }
}
</style>
