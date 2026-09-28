<template>
    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.webhookUrl" :label="$t('Webhook URL')" :required="true" />
        <i18n-t tag="div" keypath="wayToGetZohoCliqURL" class="ui-notif__help">
            <a href="https://www.zoho.com/cliq/help/platform/webhook-tokens.html" target="_blank">{{ $t("here") }}</a>
        </i18n-t>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
};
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
