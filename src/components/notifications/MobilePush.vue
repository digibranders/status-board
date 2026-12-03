<template>
    <div class="mb-3">
        <p class="form-text">{{ $t("mobilePushChannelHelp") }}</p>

        <div v-if="status !== null" class="ui-mobilepush__status">
            <StatusDot :state="status.configured ? 'up' : 'pending'" />
            <span>{{ status.configured ? $t("mobilePushReady") : $t("mobilePushNotConfigured") }}</span>
        </div>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    data() {
        return {
            status: null,
        };
    },
    mounted() {
        this.$root.getSocket().emit("getMobilePushStatus", (res) => {
            if (res.ok) {
                this.status = { configured: Boolean(res.status.configured || res.apns?.configured) };
            }
        });
    },
};
</script>

<style scoped>
.ui-mobilepush__status {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2, 0.5rem);
    font-size: 0.875rem;
    color: var(--text-secondary);
}

.ui-mobilepush__status :deep(.ui-dot) {
    margin-top: 0.4em;
    flex-shrink: 0;
}
</style>
