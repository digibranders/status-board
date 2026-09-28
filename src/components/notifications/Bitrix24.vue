<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.bitrix24WebhookURL"
            type="password"
            :label="$t('Bitrix24 Webhook URL')"
            required
            autocomplete="new-password"
        />
        <i18n-t tag="div" keypath="wayToGetBitrix24Webhook" class="ui-notif__help">
            <a href="https://helpdesk.bitrix24.com/open/12357038/" target="_blank">
                https://helpdesk.bitrix24.com/open/12357038/
            </a>
        </i18n-t>
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.bitrix24UserID"
            type="text"
            :label="$t('User ID')"
            required
            :help="$t('bitrix24SupportUserID')"
        />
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
