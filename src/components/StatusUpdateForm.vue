<template>
    <form class="ui-update-form" @submit.prevent="$emit('post', { state, body })">
        <AppSelect v-model="state" :label="$t('State')" :options="options" />
        <AppTextarea v-model="body" :label="$t('Update')" :help="$t('markdownSupported')" :rows="3" maxlength="10000" />
        <div class="ui-update-form__actions">
            <AppButton variant="primary" size="sm" type="submit" :loading="saving" :disabled="!body.trim()">
                {{ $t("Post update") }}
            </AppButton>
            <AppButton variant="secondary" size="sm" @click="$emit('cancel')">{{ $t("Cancel") }}</AppButton>
        </div>
    </form>
</template>

<script>
const STATES = ["investigating", "identified", "monitoring", "resolved"];

export default {
    props: {
        /** State of the incident now */
        current: {
            type: String,
            default: "",
        },
        saving: {
            type: Boolean,
            default: false,
        },
    },
    emits: ["post", "cancel"],
    data() {
        const next = STATES[Math.min(STATES.indexOf(this.current) + 1, STATES.length - 1)];
        return { state: next, body: this.$t(`updateTemplate_${next}`) };
    },
    computed: {
        options() {
            return STATES.map((value) => ({ value, label: this.$t(`updateState_${value}`) }));
        },
    },
    watch: {
        // The template follows the state until someone writes their own text
        state(state, previous) {
            if (!this.body.trim() || this.body === this.$t(`updateTemplate_${previous}`)) {
                this.body = this.$t(`updateTemplate_${state}`);
            }
        },
    },
};
</script>

<style scoped>
.ui-update-form {
    display: grid;
    gap: var(--space-3);
    margin-top: var(--space-4);
}

.ui-update-form__actions {
    display: flex;
    gap: var(--space-2);
}
</style>
