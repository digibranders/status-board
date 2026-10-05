<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.webhookURL"
            type="url"
            pattern="https?://.+"
            :label="$t('SIGNL4 Webhook URL')"
            required
        />
        <i18n-t tag="div" keypath="signl4Docs" class="ui-notif__help">
            <a href="https://docs.signl4.com/integrations/status-board/status-board.html" target="_blank">SIGNL4 Docs</a>
        </i18n-t>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
